/** Coordinates account management, derived balances, archival rules and deletion safeguards. */

import crypto from 'node:crypto';
import { Account } from '../domain/Account.js';
import { Money } from '../domain/Money.js';
import {
  ValidationError,
  NotFoundError,
  ConflictError
} from '../domain/errors.js';
import { getCurrentAppDate } from '../config/env.js';

const MAX_ACCOUNTS_PER_USER = 8;

export class AccountService {
  /**
   * @param {{ accountRepository: object, recordRepository: object, userRepository: object, transactionManager: object, config?: object }} deps
   */
  constructor({
    accountRepository,
    recordRepository,
    userRepository,
    transactionManager,
    config = {}
  }) {
    this.accountRepository = accountRepository;
    this.recordRepository = recordRepository;
    this.userRepository = userRepository;
    this.transactionManager = transactionManager;
    this.config = config;
  }

  /**
   * Serialize an Account entity together with its derived balance.
   * @param {Account} account
   * @param {Money} currentBalance
   * @returns {{ accountId: string, name: string, type: string, openingBalance: string, balance: string, currentBalance: string, archived: boolean }}
   */
  toAccountDto(account, currentBalance) {
    const base = account.toJSON();
    const balanceStr = currentBalance.toMinorUnitsString();
    return {
      ...base,
      balance: balanceStr,
      currentBalance: balanceStr
    };
  }

  /**
   * List accounts with derived balances and total net worth across all accounts.
   * @param {string} userId
   * @param {{ includeArchived?: boolean }} [options={}]
   * @returns {Promise<{ accounts: Array<object>, totalNetWorth: string }>}
   */
  async list(userId, { includeArchived = true } = {}) {
    const allAccounts = await this.accountRepository.findAllByUser(userId, true);
    const records = await this.recordRepository.findAllForBalance(userId);
    const todayYmd = getCurrentAppDate(this.config.appTimezone);

    let netWorthMinorUnits = 0n;
    const balanceById = new Map();

    for (const account of allAccounts) {
      const currentBalance = account.calculateBalance(records, todayYmd);
      balanceById.set(account.accountId, currentBalance);
      netWorthMinorUnits += currentBalance.minorUnits;
    }

    const totalNetWorth = Money.fromMinorUnits(netWorthMinorUnits).toMinorUnitsString();
    const visibleAccounts = includeArchived
      ? allAccounts
      : allAccounts.filter((acc) => !acc.archived);

    return {
      accounts: visibleAccounts.map((acc) =>
        this.toAccountDto(acc, balanceById.get(acc.accountId))
      ),
      totalNetWorth
    };
  }

  /**
   * Alias matching UML class diagram naming.
   * @param {string} userId
   * @param {{ includeArchived?: boolean }} [options={}]
   * @returns {Promise<{ accounts: Array<object>, totalNetWorth: string }>}
   */
  async listWithBalances(userId, options = {}) {
    return this.list(userId, options);
  }

  /**
   * Create a new account, enforcing the 8-account limit under a user row lock.
   * @param {string} userId
   * @param {{ name: string, type: string, openingBalance?: string }} input
   * @returns {Promise<object>}
   */
  async create(userId, { name, type, openingBalance = '0' }) {
    const rawOpening =
      openingBalance === undefined || openingBalance === null || openingBalance === ''
        ? '0'
        : String(openingBalance);

    let openingMoney;
    try {
      openingMoney = Money.fromMinorUnitsString(rawOpening);
    } catch (err) {
      if (err instanceof ValidationError) {
        throw new ValidationError(err.message, {
          details: [
            {
              field: 'openingBalance',
              message: 'Opening balance must be a valid signed 64-bit minor-unit integer string.'
            }
          ]
        });
      }
      throw err;
    }

    const account = new Account({
      accountId: crypto.randomUUID(),
      userId,
      name,
      type,
      openingBalance: openingMoney,
      archived: false
    });

    return this.transactionManager.withTransaction(async (tx) => {
      const userExists = await this.userRepository.lockUserRow(userId, tx);
      if (!userExists) {
        throw new NotFoundError('User not found.');
      }

      const currentCount = await this.accountRepository.countByUser(userId, tx);
      if (currentCount >= MAX_ACCOUNTS_PER_USER) {
        throw new ConflictError(
          'You have reached the maximum limit of 8 accounts. Archive or delete an existing account first.',
          { code: 'ACCOUNT_LIMIT_REACHED' }
        );
      }

      const nameExists = await this.accountRepository.existsByName(
        userId,
        account.name,
        null,
        tx
      );
      if (nameExists) {
        throw new ConflictError('An account with this name already exists.', {
          details: [{ field: 'name', message: 'An account with this name already exists.' }]
        });
      }

      const created = await this.accountRepository.create(account, tx);
      return this.toAccountDto(created, created.openingBalance);
    });
  }

  /**
   * Update an account's name and/or type.
   * @param {string} userId
   * @param {string} accountId
   * @param {{ name?: string, type?: string }} changes
   * @returns {Promise<object>}
   */
  async update(userId, accountId, { name, type }) {
    if (name === undefined && type === undefined) {
      throw new ValidationError('Provide a name or type to update.');
    }

    return this.transactionManager.withTransaction(async (tx) => {
      const account = await this.accountRepository.findById(userId, accountId, tx);
      if (!account) {
        throw new NotFoundError('Account not found.');
      }

      if (name !== undefined) {
        account.rename(name);
        const nameExists = await this.accountRepository.existsByName(
          userId,
          account.name,
          accountId,
          tx
        );
        if (nameExists) {
          throw new ConflictError('An account with this name already exists.', {
            details: [{ field: 'name', message: 'An account with this name already exists.' }]
          });
        }
      }

      if (type !== undefined) {
        account.changeType(type);
      }

      const saved = await this.accountRepository.save(account, tx);
      if (!saved) {
        throw new NotFoundError('Account not found.');
      }

      const records = await this.recordRepository.findByAccountIds(userId, [accountId], tx);
      const todayYmd = getCurrentAppDate(this.config.appTimezone);
      const currentBalance = saved.calculateBalance(records, todayYmd);

      return this.toAccountDto(saved, currentBalance);
    });
  }

  /**
   * Archive or unarchive an account.
   * @param {string} userId
   * @param {string} accountId
   * @param {boolean} archived
   * @returns {Promise<object>}
   */
  async setArchived(userId, accountId, archived) {
    if (typeof archived !== 'boolean') {
      throw new ValidationError('Archived flag must be a boolean.', {
        details: [{ field: 'archived', message: 'Archived must be true or false.' }]
      });
    }

    const account = await this.accountRepository.findById(userId, accountId);
    if (!account) {
      throw new NotFoundError('Account not found.');
    }

    if (archived) {
      account.archive();
    } else {
      account.unarchive();
    }

    const saved = await this.accountRepository.save(account);
    if (!saved) {
      throw new NotFoundError('Account not found.');
    }

    const records = await this.recordRepository.findByAccountIds(userId, [accountId]);
    const todayYmd = getCurrentAppDate(this.config.appTimezone);
    const currentBalance = saved.calculateBalance(records, todayYmd);

    return this.toAccountDto(saved, currentBalance);
  }

  /**
   * @param {string} userId
   * @param {string} accountId
   * @returns {Promise<object>}
   */
  async archive(userId, accountId) {
    return this.setArchived(userId, accountId, true);
  }

  /**
   * @param {string} userId
   * @param {string} accountId
   * @returns {Promise<object>}
   */
  async unarchive(userId, accountId) {
    return this.setArchived(userId, accountId, false);
  }

  /**
   * Delete an account and its non-transfer records if no transfers reference it.
   * @param {string} userId
   * @param {string} accountId
   * @returns {Promise<{ deleted: boolean }>}
   */
  async delete(userId, accountId) {
    return this.transactionManager.withTransaction(async (tx) => {
      const account = await this.accountRepository.findById(userId, accountId, tx);
      if (!account) {
        throw new NotFoundError('Account not found.');
      }

      const hasTransfers = await this.recordRepository.hasTransfersForAccount(
        userId,
        accountId,
        tx
      );
      if (hasTransfers) {
        throw new ConflictError(
          'Accounts with linked transfers cannot be deleted. Archive this account instead.',
          { code: 'ACCOUNT_HAS_TRANSFERS' }
        );
      }

      await this.accountRepository.delete(userId, accountId, tx);
      return { deleted: true };
    });
  }
}
