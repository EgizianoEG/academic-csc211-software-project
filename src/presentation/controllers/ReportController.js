/** Validates report periods and account filters and delegates dashboard and report requests to ReportService. */

import { ValidationError } from '../../domain/errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseAccountIds(query) {
  const ids = new Set();

  if (query.accountId !== undefined && query.accountId !== '') {
    const val = String(query.accountId).trim();
    if (!UUID_REGEX.test(val)) {
      throw new ValidationError('Invalid accountId.', {
        details: [{ field: 'accountId', message: 'Invalid accountId format.' }]
      });
    }
    ids.add(val);
  }

  if (query.accountIds !== undefined && query.accountIds !== '') {
    const parts = Array.isArray(query.accountIds)
      ? query.accountIds
      : String(query.accountIds).split(',');
    for (const part of parts) {
      const val = String(part).trim();
      if (!val) continue;
      if (!UUID_REGEX.test(val)) {
        throw new ValidationError('Invalid accountIds.', {
          details: [{ field: 'accountIds', message: 'Invalid account ID format.' }]
        });
      }
      ids.add(val);
    }
  }

  return Array.from(ids);
}

export class ReportController {
  /**
   * @param {{ reportService: object }} deps
   */
  constructor({ reportService }) {
    this.reportService = reportService;
  }

  /**
   * GET /api/v1/reports/dashboard
   */
  async dashboard(req, res) {
    const summary = await this.reportService.getDashboard(req.user.userId);
    return res.status(200).json(summary);
  }

  /**
   * GET /api/v1/reports/monthly
   * Supports ?year=2026&month=12&accountIds=... AND ?month=2026-12&accountId=...
   */
  async monthly(req, res) {
    const q = req.validatedQuery || req.query || {};
    const accountIds = parseAccountIds(q);

    let year;
    let month;
    if (typeof q.month === 'string' && /^\d{4}-\d{2}$/.test(q.month.trim()) && !q.year) {
      const [yStr, mStr] = q.month.trim().split('-');
      year = Number(yStr);
      month = Number(mStr);
    } else {
      year = Number(q.year);
      month = Number(q.month);
    }

    const report = await this.reportService.getMonthlyReport(
      req.user.userId,
      year,
      month,
      accountIds
    );
    return res.status(200).json(report);
  }

  /**
   * GET /api/v1/reports/yearly
   */
  async yearly(req, res) {
    const q = req.validatedQuery || req.query || {};
    const accountIds = parseAccountIds(q);
    const year = Number(q.year);

    const report = await this.reportService.getYearlyReport(req.user.userId, year, accountIds);
    return res.status(200).json(report);
  }
}

export default ReportController;
