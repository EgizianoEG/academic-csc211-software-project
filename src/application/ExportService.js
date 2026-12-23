/** Validates export requests and coordinates filtered CSV records and PDF reports. */

import { RecordType } from '../domain/enums.js';
import { ValidationError } from '../domain/errors.js';

const VALID_RECORD_TYPES = new Set(Object.values(RecordType));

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

export class ExportService {
  /**
   * @param {{ recordRepository: object, reportService: object, csvExporter: object, pdfExporter: object }} deps
   */
  constructor({ recordRepository, reportService, csvExporter, pdfExporter }) {
    this.recordRepository = recordRepository;
    this.reportService = reportService;
    this.csvExporter = csvExporter;
    this.pdfExporter = pdfExporter;
  }

  /**
   * Export all records matching filter criteria as a UTF-8 CSV Buffer.
   * @param {string} userId
   * @param {object} [filter={}]
   * @returns {Promise<Buffer>}
   */
  async exportCsv(userId, filter = {}) {
    const errors = [];
    const normalized = { pageSize: null };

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

    normalized.sortBy = filter.sortBy === 'amount' ? 'amount' : 'date';
    normalized.sortDir = String(filter.sortDir || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';

    if (errors.length > 0) {
      throw new ValidationError('Invalid CSV export filter parameters.', { details: errors });
    }

    const { items } = await this.recordRepository.findByFilter(userId, normalized);
    return this.csvExporter.toCsvBuffer(items);
  }

  /**
   * Export monthly or yearly report totals and category breakdown as a PDF Buffer.
   * @param {string} userId
   * @param {{ period: 'monthly'|'yearly', year: number, month?: number, accountIds?: string[], currency?: string }} reportOptions
   * @returns {Promise<Buffer>}
   */
  async exportPdf(userId, reportOptions = {}) {
    const period = reportOptions.period || 'monthly';
    const accountIds = Array.isArray(reportOptions.accountIds) ? reportOptions.accountIds : [];

    let reportData;
    if (period === 'monthly') {
      reportData = await this.reportService.getMonthlyReport(
        userId,
        reportOptions.year,
        reportOptions.month,
        accountIds
      );
    } else if (period === 'yearly') {
      reportData = await this.reportService.getYearlyReport(
        userId,
        reportOptions.year,
        accountIds
      );
    } else {
      throw new ValidationError('Report period must be monthly or yearly.', {
        details: [{ field: 'period', message: 'Period must be monthly or yearly.' }]
      });
    }

    const payload = {
      ...reportData,
      currency: reportOptions.currency || reportData.currency || ''
    };

    return this.pdfExporter.toPdfBuffer(payload);
  }
}

export default ExportService;
