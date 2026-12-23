/** Unit tests PDF generation for populated and empty financial reports. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PdfExporter } from '../../../src/infra/services/PdfExporter.js';

describe('PdfExporter', () => {
  it('generates a valid PDF buffer for a populated monthly report', async () => {
    const exporter = new PdfExporter();
    const buf = await exporter.toPdfBuffer({
      year: 2026,
      month: 12,
      currency: 'USD',
      hasData: true,
      totalIncome: '500000',
      totalExpenses: '125050',
      netAmount: '374950',
      expensesByCategory: [
        { categoryName: 'Housing', totalAmount: '100000', percentOfTotal: 80.0 },
        { categoryName: 'Food', totalAmount: '25050', percentOfTotal: 20.0 }
      ]
    });

    assert.equal(Buffer.isBuffer(buf), true);
    assert.ok(buf.length > 500);
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  });

  it('generates a valid PDF buffer for empty-state and yearly reports', async () => {
    const exporter = new PdfExporter();
    const buf = await exporter.toPdfBuffer({
      year: 2026,
      currency: 'EUR',
      hasData: false,
      totalIncome: '0',
      totalExpenses: '0',
      netAmount: '0',
      expensesByCategory: []
    });

    assert.equal(Buffer.isBuffer(buf), true);
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  });
});
