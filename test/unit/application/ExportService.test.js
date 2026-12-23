/** Unit tests export validation and coordination with report and export dependencies. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ExportService } from '../../../src/application/ExportService.js';
import { ValidationError } from '../../../src/domain/index.js';

describe('ExportService', () => {
  it('exports filtered CSV and monthly/yearly PDFs while validating filter and period parameters', async () => {
    let lastFilter = null;
    let lastPdfPayload = null;

    const service = new ExportService({
      recordRepository: {
        async findByFilter(userId, filter) {
          lastFilter = { userId, filter };
          return { items: [{ date: '2026-12-10', type: 'EXPENSE', amount: '500' }] };
        }
      },
      reportService: {
        async getMonthlyReport(userId, year, month, accountIds) {
          return {
            userId,
            year,
            month,
            accountIds,
            hasData: true,
            totalIncome: '0',
            totalExpenses: '500',
            netAmount: '-500',
            expensesByCategory: []
          };
        },
        async getYearlyReport(userId, year, accountIds) {
          return {
            userId,
            year,
            accountIds,
            hasData: false,
            totalIncome: '0',
            totalExpenses: '0',
            netAmount: '0',
            expensesByCategory: []
          };
        }
      },
      csvExporter: {
        toCsvBuffer(items) {
          return Buffer.from(`rows:${items.length}`, 'utf8');
        }
      },
      pdfExporter: {
        async toPdfBuffer(payload) {
          lastPdfPayload = payload;
          return Buffer.from('%PDF-mock', 'ascii');
        }
      }
    });

    await assert.rejects(
      () => service.exportCsv('u1', { startDate: '2026-12-15', endDate: '2026-12-01' }),
      ValidationError
    );
    await assert.rejects(() => service.exportCsv('u1', { type: 'BAD' }), ValidationError);

    const csv = await service.exportCsv('u1', {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      accountIds: ['acc-1'],
      search: 'coffee',
      sortBy: 'amount',
      sortDir: 'asc'
    });
    assert.equal(csv.toString('utf8'), 'rows:1');
    assert.equal(lastFilter.filter.pageSize, null);
    assert.equal(lastFilter.filter.sortBy, 'amount');
    assert.equal(lastFilter.filter.sortDir, 'asc');

    const pdfMonthly = await service.exportPdf('u1', {
      period: 'monthly',
      year: 2026,
      month: 12,
      currency: 'USD'
    });
    assert.equal(pdfMonthly.toString('ascii'), '%PDF-mock');
    assert.equal(lastPdfPayload.currency, 'USD');

    await service.exportPdf('u1', {
      period: 'yearly',
      year: 2026,
      accountIds: ['acc-1']
    });

    await assert.rejects(
      () => service.exportPdf('u1', { period: 'weekly', year: 2026 }),
      ValidationError
    );
  });
});
