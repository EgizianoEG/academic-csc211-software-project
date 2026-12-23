/** Validates record filters and mutation inputs, delegates to RecordService and returns API responses. */

import { ValidationError, NotFoundError } from '../../domain/errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseAccountIdsList(query) {
  const raw = [];
  if (query.accountIds !== undefined && query.accountIds !== '') {
    const parts = Array.isArray(query.accountIds)
      ? query.accountIds
      : String(query.accountIds).split(',');
    for (const part of parts) {
      const trimmed = String(part).trim();
      if (trimmed) raw.push(trimmed);
    }
  }
  return raw;
}

function validateOptionalUuid(value, field) {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const str = String(value).trim();
  if (!UUID_REGEX.test(str)) {
    throw new ValidationError(`Invalid ${field}.`, {
      details: [{ field, message: `Invalid ${field} format.` }]
    });
  }
  return str;
}

export class RecordController {
  /**
   * @param {{ recordService: object }} deps
   */
  constructor({ recordService }) {
    this.recordService = recordService;
  }

  /**
   * GET /api/v1/records
   */
  async list(req, res) {
    const q = req.validatedQuery || req.query || {};
    const accountId = validateOptionalUuid(q.accountId, 'accountId');
    const categoryId = validateOptionalUuid(q.categoryId, 'categoryId');
    const accountIds = parseAccountIdsList(q).map((id) => validateOptionalUuid(id, 'accountIds'));

    const result = await this.recordService.list(req.user.userId, {
      startDate: q.startDate || undefined,
      endDate: q.endDate || undefined,
      accountId,
      accountIds: accountIds.length > 0 ? accountIds : undefined,
      categoryId,
      type: q.type || undefined,
      search: q.search !== undefined ? q.search : undefined,
      sortBy: q.sortBy || undefined,
      sortDir: q.sortDir || undefined,
      page: q.page !== undefined ? q.page : undefined,
      pageSize: q.pageSize !== undefined ? q.pageSize : undefined
    });

    return res.status(200).json(result);
  }

  /**
   * GET /api/v1/records/:recordId
   */
  async getById(req, res) {
    const { recordId } = req.params;
    if (typeof recordId !== 'string' || !UUID_REGEX.test(recordId)) {
      throw new NotFoundError('Record not found.');
    }

    const record = await this.recordService.getById(req.user.userId, recordId);
    return res.status(200).json({ record });
  }

  /**
   * POST /api/v1/records
   */
  async create(req, res) {
    const body = req.validatedBody || req.body || {};
    const accountId = validateOptionalUuid(body.accountId, 'accountId');
    if (!accountId) {
      throw new ValidationError('Account is required.', {
        details: [{ field: 'accountId', message: 'Account is required.' }]
      });
    }
    const destinationAccountId = validateOptionalUuid(
      body.destinationAccountId,
      'destinationAccountId'
    );
    const categoryId = validateOptionalUuid(body.categoryId, 'categoryId');

    const result = await this.recordService.create(req.user.userId, {
      type: body.type,
      date: body.date,
      amount: body.amount,
      accountId,
      destinationAccountId: destinationAccountId || null,
      categoryId: categoryId || null,
      note: body.note ?? ''
    });

    return res.status(201).json(result);
  }

  /**
   * PUT /api/v1/records/:recordId
   */
  async update(req, res) {
    const { recordId } = req.params;
    if (typeof recordId !== 'string' || !UUID_REGEX.test(recordId)) {
      throw new NotFoundError('Record not found.');
    }

    const body = req.validatedBody || req.body || {};
    const changes = {};
    if (body.type !== undefined) changes.type = body.type;
    if (body.date !== undefined) changes.date = body.date;
    if (body.amount !== undefined) changes.amount = body.amount;
    if (body.note !== undefined) changes.note = body.note;
    if (body.accountId !== undefined) {
      const accountId = validateOptionalUuid(body.accountId, 'accountId');
      if (!accountId) {
        throw new ValidationError('Account is required.', {
          details: [{ field: 'accountId', message: 'Account is required.' }]
        });
      }
      changes.accountId = accountId;
    }
    if (body.destinationAccountId !== undefined) {
      changes.destinationAccountId =
        validateOptionalUuid(body.destinationAccountId, 'destinationAccountId') || null;
    }
    if (body.categoryId !== undefined) {
      changes.categoryId = validateOptionalUuid(body.categoryId, 'categoryId') || null;
    }

    const result = await this.recordService.update(req.user.userId, recordId, changes);
    return res.status(200).json(result);
  }

  /**
   * DELETE /api/v1/records/:recordId
   */
  async remove(req, res) {
    const { recordId } = req.params;
    if (typeof recordId !== 'string' || !UUID_REGEX.test(recordId)) {
      throw new NotFoundError('Record not found.');
    }

    const body = req.validatedBody || req.body || {};
    if (body.confirm !== true) {
      throw new ValidationError('Record deletion requires explicit confirmation.', {
        details: [{ field: 'confirm', message: 'Please confirm deletion.' }]
      });
    }

    await this.recordService.delete(req.user.userId, recordId);
    return res.status(200).json({ message: 'Record deleted.' });
  }
}

export default RecordController;
