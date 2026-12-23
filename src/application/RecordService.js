/** Manages financial records, validating ownership and account balances within transactions and returning budget alerts. */

import crypto from 'node:crypto';
import { Record } from '../domain/Record.js';
import { Money } from '../domain/Money.js';
import { RecordType } from '../domain/enums.js';
import { ValidationError, NotFoundError, ConflictError } from '../domain/errors.js';
import { getCurrentAppDate, getCurrentYearMonth } from '../config/env.js';

const VALID_RECORD_TYPES = new Set(Object.values(RecordType));

function parseAmount(rawAmount) {
  if (rawAmount instanceof Money) {
    return rawAmount;
  }
  return Money.fromMinorUnitsString(String(rawAmount ?? ''));
}

function serializeRecord(record, todayYmd, extras = {}) {
  const base = record.toJSON();
  return {
    ...base,
    isUpcoming: record.isUpcoming(todayYmd),
    accountName: extras.accountName ?? record.accountName ?? null,
    destinationAccountName:
      extras.destinationAccountName ?? record.destinationAccountName ?? null,
    categoryName: extras.categoryName ?? record.categoryName ?? null
  };
}

function isValidYmd(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export class RecordService {
  /**
   * @param {{ recordRepository: object, accountRepository: object, categoryRepository: object, budgetService: object, transactionManager: object, config?: object }} deps
   */
  constructor({
    recordRepository,
    accountRepository,
    categoryRepository,
    budgetService,
    transactionManager,
    config = {}
  }) {
    this.recordRepository = recordRepository;
    this.accountRepository = accountRepository;
    this.categoryRepository = categoryRepository;
    this.budgetService = budgetService;
    this.transactionManager = transactionManager;
    this.config = config || { appTimezone: 'UTC' };
  }

  /**
   * List records with multi-criteria AND filters, sorting, and pagination.
   * @param {string} userId
   * @param {object} [filter={}]
   * @returns {Promise<{ items: Array<object>, totalCount: number, page: number, pageSize: number, totalPages: number }>}
   */
  async list(userId, filter = {}) {
    const errors = [];
    const normalized = {};

    if (filter.startDate) {
      if (!isValidYmd(filter.startDate)) {
        errors.push({ field: 'startDate', message: 'startDate must be a valid YYYY-MM-DD date.' });
      } else {
        normalized.startDate = filter.startDate;
      }
    }
    if (filter.endDate) {
      if (!isValidYmd(filter.endDate)) {
        errors.push({ field: 'endDate', message: 'endDate must be a valid YYYY-MM-DD date.' });
      } else {
        normalized.endDate = filter.endDate;
      }
    }
    if (normalized.startDate && normalized.endDate && normalized.startDate > normalized.endDate) {
      errors.push({ field: 'endDate', message: 'endDate must be on or after startDate.' });
    }
    if (filter.accountId) {
      normalized.accountId = String(filter.accountId);
    }
    if (Array.isArray(filter.accountIds) && filter.accountIds.length > 0) {
      normalized.accountIds = filter.accountIds.map(String);
    }
    if (filter.categoryId) {
      normalized.categoryId = String(filter.categoryId);
    }
    if (filter.type) {
      if (!VALID_RECORD_TYPES.has(filter.type)) {
        errors.push({ field: 'type', message: 'type must be INCOME, EXPENSE, or TRANSFER.' });
      } else {
        normalized.type = filter.type;
      }
    }
    if (filter.search !== undefined && filter.search !== null && String(filter.search).trim() !== '') {
      normalized.search = String(filter.search).trim();
    }

    const sortBy = filter.sortBy || 'date';
    if (sortBy !== 'date' && sortBy !== 'amount') {
      errors.push({ field: 'sortBy', message: 'sortBy must be date or amount.' });
    }
    normalized.sortBy = sortBy;

    const sortDir = String(filter.sortDir || 'desc').toLowerCase();
    if (sortDir !== 'asc' && sortDir !== 'desc') {
      errors.push({ field: 'sortDir', message: 'sortDir must be asc or desc.' });
    }
    normalized.sortDir = sortDir;

    const rawPage = filter.page !== undefined ? Number(filter.page) : 1;
    const rawPageSize = filter.pageSize !== undefined ? Number(filter.pageSize) : 20;
    if (!Number.isInteger(rawPage) || rawPage < 1) {
      errors.push({ field: 'page', message: 'page must be a positive integer.' });
    }
    if (!Number.isInteger(rawPageSize) || rawPageSize < 1 || rawPageSize > 100) {
      errors.push({ field: 'pageSize', message: 'pageSize must be between 1 and 100.' });
    }

    if (errors.length > 0) {
      throw new ValidationError('Invalid record filter parameters.', { details: errors });
    }

    normalized.page = rawPage;
    normalized.pageSize = rawPageSize;

    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const { items, totalCount } = await this.recordRepository.findByFilter(userId, normalized);
    const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / normalized.pageSize);

    return {
      items: items.map((record) => serializeRecord(record, todayYmd)),
      totalCount,
      page: normalized.page,
      pageSize: normalized.pageSize,
      totalPages
    };
  }

  /**
   * Fetch a single record owned by userId.
   * @param {string} userId
   * @param {string} recordId
   * @returns {Promise<object>}
   */
  async getById(userId, recordId) {
    const record = await this.recordRepository.findById(userId, recordId);
    if (!record) {
      throw new NotFoundError('Record not found.');
    }
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    return serializeRecord(record, todayYmd);
  }

  /**
   * Create a new financial record inside an atomic transaction and evaluate budget alerts.
   * @param {string} userId
   * @param {object} recordData
   * @returns {Promise<{ record: object, budgetAlert: object|null }>}
   */
  async create(userId, recordData) {
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const currentYearMonth = getCurrentYearMonth(this.config.appTimezone);
    const type = recordData?.type;
    const isTransfer = type === RecordType.TRANSFER;

    const amount = parseAmount(recordData?.amount);
    const record = new Record({
      recordId: crypto.randomUUID(),
      userId,
      accountId: recordData?.accountId,
      destinationAccountId: isTransfer ? recordData?.destinationAccountId || null : null,
      categoryId: isTransfer ? null : recordData?.categoryId || null,
      type,
      date: recordData?.date,
      amount,
      note: recordData?.note ?? ''
    });

    return this.transactionManager.withTransaction(async (tx) => {
      const accountIds = [record.accountId, record.destinationAccountId].filter(Boolean);
      // Lock affected accounts before validating balances so concurrent writes coordinate.
      const lockedAccounts = await this.accountRepository.findByIdsForUpdate(userId, accountIds, tx);
      const accountMap = new Map(lockedAccounts.map((acc) => [acc.accountId, acc]));

      const sourceAccount = accountMap.get(record.accountId);
      if (!sourceAccount) {
        throw new NotFoundError('Account not found.');
      }
      let destAccount = null;
      if (record.destinationAccountId) {
        destAccount = accountMap.get(record.destinationAccountId);
        if (!destAccount) {
          throw new NotFoundError('Destination account not found.');
        }
      }

      if (sourceAccount.archived || (destAccount && destAccount.archived)) {
        throw new ConflictError('Cannot add a record to an archived account.', {
          code: 'ACCOUNT_ARCHIVED'
        });
      }

      let category = null;
      if (!record.isTransfer()) {
        category =
          typeof this.categoryRepository.findByIdForUpdate === 'function'
            ? await this.categoryRepository.findByIdForUpdate(userId, record.categoryId, tx)
            : await this.categoryRepository.findById(userId, record.categoryId, tx);
        if (!category) {
          throw new NotFoundError('Category not found.');
        }
        if (category.type !== record.type) {
          throw new ValidationError('Category type must match record type.', {
            details: [{ field: 'categoryId', message: 'Category type does not match record type.' }]
          });
        }
      }

      // Enforce signed 64-bit balance invariant across settled and future-dated records
      const existingRecords = await this.recordRepository.findByAccountIds(userId, accountIds, tx);
      const projectedRecords = [...existingRecords, record];
      for (const acc of lockedAccounts) {
        acc.calculateBalance(projectedRecords, todayYmd);
        acc.calculateBalance(projectedRecords, '9999-12-31');
      }

      const isCurrentMonthActualExpense =
        record.type === RecordType.EXPENSE &&
        !record.isUpcoming(todayYmd) &&
        record.date.startsWith(currentYearMonth);

      let previousStatus = null;
      if (isCurrentMonthActualExpense) {
        previousStatus = await this.budgetService.getCategoryStatus(userId, record.categoryId, tx);
      }

      let created;
      try {
        created = await this.recordRepository.create(record, tx);
      } catch (err) {
        if (err && err.code === '23503') {
          throw new NotFoundError('Category not found.');
        }
        throw err;
      }

      let budgetAlert = null;
      if (isCurrentMonthActualExpense) {
        budgetAlert = await this.budgetService.checkStatusChange(
          userId,
          record.categoryId,
          previousStatus,
          tx
        );
      }

      return {
        record: serializeRecord(created, todayYmd, {
          accountName: sourceAccount.name,
          destinationAccountName: destAccount ? destAccount.name : null,
          categoryName: category ? category.name : null
        }),
        budgetAlert
      };
    });
  }

  /**
   * Update an existing financial record atomically, verifying balances and budget alerts.
   * @param {string} userId
   * @param {string} recordId
   * @param {object} changes
   * @returns {Promise<{ record: object, budgetAlert: object|null }>}
   */
  async update(userId, recordId, changes) {
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const currentYearMonth = getCurrentYearMonth(this.config.appTimezone);

    return this.transactionManager.withTransaction(async (tx) => {
      const existing = await this.recordRepository.findById(userId, recordId, tx);
      if (!existing) {
        throw new NotFoundError('Record not found.');
      }

      const nextType = changes?.type !== undefined ? changes.type : existing.type;
      const isTransfer = nextType === RecordType.TRANSFER;
      const nextAmount =
        changes?.amount !== undefined ? parseAmount(changes.amount) : existing.amount;

      const updated = new Record({
        recordId: existing.recordId,
        userId,
        accountId: changes?.accountId !== undefined ? changes.accountId : existing.accountId,
        destinationAccountId: isTransfer
          ? changes?.destinationAccountId !== undefined
            ? changes.destinationAccountId
            : existing.destinationAccountId
          : null,
        categoryId: isTransfer
          ? null
          : changes?.categoryId !== undefined
            ? changes.categoryId
            : existing.categoryId,
        type: nextType,
        date: changes?.date !== undefined ? changes.date : existing.date,
        amount: nextAmount,
        note: changes?.note !== undefined ? changes.note : existing.note,
        createdAt: existing.createdAt,
        updatedAt: new Date()
      });

      // An edit can move money between accounts; validate both the previous and new account set.
      const allAccountIds = [
        existing.accountId,
        existing.destinationAccountId,
        updated.accountId,
        updated.destinationAccountId
      ].filter(Boolean);

      const lockedAccounts = await this.accountRepository.findByIdsForUpdate(
        userId,
        allAccountIds,
        tx
      );
      const accountMap = new Map(lockedAccounts.map((acc) => [acc.accountId, acc]));

      const targetSource = accountMap.get(updated.accountId);
      if (!targetSource) {
        throw new NotFoundError('Account not found.');
      }
      let targetDest = null;
      if (updated.destinationAccountId) {
        targetDest = accountMap.get(updated.destinationAccountId);
        if (!targetDest) {
          throw new NotFoundError('Destination account not found.');
        }
      }

      if (targetSource.archived || (targetDest && targetDest.archived)) {
        throw new ConflictError('Cannot assign a record to an archived account.', {
          code: 'ACCOUNT_ARCHIVED'
        });
      }

      let category = null;
      if (!updated.isTransfer()) {
        category =
          typeof this.categoryRepository.findByIdForUpdate === 'function'
            ? await this.categoryRepository.findByIdForUpdate(userId, updated.categoryId, tx)
            : await this.categoryRepository.findById(userId, updated.categoryId, tx);
        if (!category) {
          throw new NotFoundError('Category not found.');
        }
        if (category.type !== updated.type) {
          throw new ValidationError('Category type must match record type.', {
            details: [{ field: 'categoryId', message: 'Category type does not match record type.' }]
          });
        }
      }

      const existingRecords = await this.recordRepository.findByAccountIds(
        userId,
        allAccountIds,
        tx
      );
      // Replace the old record in the projected ledger to avoid counting the edit twice.
      const projectedRecords = existingRecords.map((r) =>
        r.recordId === updated.recordId ? updated : r
      );
      for (const acc of lockedAccounts) {
        acc.calculateBalance(projectedRecords, todayYmd);
        acc.calculateBalance(projectedRecords, '9999-12-31');
      }

      // Budget alerts are evaluated for settled expenses in the current application month.
      const isTargetCurrentMonthExpense =
        updated.type === RecordType.EXPENSE &&
        !updated.isUpcoming(todayYmd) &&
        updated.date.startsWith(currentYearMonth);

      let previousStatus = null;
      if (isTargetCurrentMonthExpense) {
        previousStatus = await this.budgetService.getCategoryStatus(userId, updated.categoryId, tx);
      }

      let saved;
      try {
        saved = await this.recordRepository.save(updated, tx);
      } catch (err) {
        if (err && err.code === '23503') {
          throw new NotFoundError('Category not found.');
        }
        throw err;
      }
      if (!saved) {
        throw new NotFoundError('Record not found.');
      }

      let budgetAlert = null;
      if (isTargetCurrentMonthExpense) {
        budgetAlert = await this.budgetService.checkStatusChange(
          userId,
          updated.categoryId,
          previousStatus,
          tx
        );
      }

      return {
        record: serializeRecord(saved, todayYmd, {
          accountName: targetSource.name,
          destinationAccountName: targetDest ? targetDest.name : null,
          categoryName: category ? category.name : null
        }),
        budgetAlert
      };
    });
  }

  /**
   * Delete a record atomically and validate affected account balances.
   * @param {string} userId
   * @param {string} recordId
   * @returns {Promise<void>}
   */
  async delete(userId, recordId) {
    const todayYmd = getCurrentAppDate(this.config.appTimezone);

    return this.transactionManager.withTransaction(async (tx) => {
      const existing = await this.recordRepository.findById(userId, recordId, tx);
      if (!existing) {
        throw new NotFoundError('Record not found.');
      }

      const accountIds = [existing.accountId, existing.destinationAccountId].filter(Boolean);
      const lockedAccounts = await this.accountRepository.findByIdsForUpdate(userId, accountIds, tx);

      const existingRecords = await this.recordRepository.findByAccountIds(userId, accountIds, tx);
      const remainingRecords = existingRecords.filter((r) => r.recordId !== recordId);
      for (const acc of lockedAccounts) {
        acc.calculateBalance(remainingRecords, todayYmd);
        acc.calculateBalance(remainingRecords, '9999-12-31');
      }

      const deleted = await this.recordRepository.delete(userId, recordId, tx);
      if (!deleted) {
        throw new NotFoundError('Record not found.');
      }
    });
  }
}

export default RecordService;
