/** Validates export query parameters and delivers CSV or PDF responses with download headers. */

import { ValidationError } from '../../domain/errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function parseAccountIds(query) {
  const ids = new Set();

  if (query.accountId !== undefined && query.accountId !== '') {
    ids.add(validateOptionalUuid(query.accountId, 'accountId'));
  }

  if (query.accountIds !== undefined && query.accountIds !== '') {
    const parts = Array.isArray(query.accountIds)
      ? query.accountIds
      : String(query.accountIds).split(',');
    for (const part of parts) {
      const val = String(part).trim();
      if (!val) continue;
      ids.add(validateOptionalUuid(val, 'accountIds'));
    }
  }

  return Array.from(ids);
}

export class ExportController {
  /**
   * @param {{ exportService: object }} deps
   */
  constructor({ exportService }) {
    this.exportService = exportService;
  }

  /**
   * GET /api/v1/export/csv
   */
  async exportCsv(req, res) {
    const q = req.validatedQuery || req.query || {};
    const accountId = validateOptionalUuid(q.accountId, 'accountId');
    const categoryId = validateOptionalUuid(q.categoryId, 'categoryId');

    const rawAccountIds = [];
    if (q.accountIds !== undefined && q.accountIds !== '') {
      const parts = Array.isArray(q.accountIds)
        ? q.accountIds
        : String(q.accountIds).split(',');
      for (const part of parts) {
        const val = String(part).trim();
        if (val) {
          rawAccountIds.push(validateOptionalUuid(val, 'accountIds'));
        }
      }
    }

    const csvBuffer = await this.exportService.exportCsv(req.user.userId, {
      startDate: q.startDate || undefined,
      endDate: q.endDate || undefined,
      accountId,
      accountIds: rawAccountIds.length > 0 ? rawAccountIds : undefined,
      categoryId,
      type: q.type || undefined,
      search: q.search !== undefined ? q.search : undefined,
      sortBy: q.sortBy || undefined,
      sortDir: q.sortDir || undefined
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="netleft-records.csv"');
    return res.status(200).send(csvBuffer);
  }

  /**
   * GET /api/v1/export/pdf
   */
  async exportPdf(req, res) {
    const q = req.validatedQuery || req.query || {};
    const period = q.period || 'monthly';
    const accountIds = parseAccountIds(q);

    let year;
    let month;
    if (
      period === 'monthly' &&
      typeof q.month === 'string' &&
      /^\d{4}-\d{2}$/.test(q.month.trim()) &&
      !q.year
    ) {
      const [yStr, mStr] = q.month.trim().split('-');
      year = Number(yStr);
      month = Number(mStr);
    } else {
      year = Number(q.year);
      month = q.month !== undefined ? Number(q.month) : undefined;
    }

    const pdfBuffer = await this.exportService.exportPdf(req.user.userId, {
      period,
      year,
      month,
      accountIds,
      currency: req.user?.currency || ''
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="netleft-report.pdf"');
    return res.status(200).send(pdfBuffer);
  }
}

export default ExportController;
