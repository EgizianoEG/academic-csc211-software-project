/** Unit tests CSV formatting, escaping and formula neutralization. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CsvExporter } from '../../../src/infra/services/CsvExporter.js';
import { Money, RecordType } from '../../../src/domain/index.js';

describe('CsvExporter', () => {
  it('exports UTF-8 CSV with exact header, major-unit decimals, transfer formatting, RFC4180 quoting, and formula neutralization', () => {
    const exporter = new CsvExporter();
    const buf = exporter.toCsvBuffer([
      {
        date: '2026-12-10',
        type: RecordType.EXPENSE,
        accountName: 'Main "Bank"',
        categoryName: 'Food',
        amount: Money.fromMinorUnits(12550n),
        note: '=SUM(A1:A2), coffee'
      },
      {
        date: '2026-12-11',
        type: RecordType.TRANSFER,
        accountName: 'Bank',
        destinationAccountName: 'Savings',
        categoryName: 'Ignored',
        amount: '50000',
        note: '+transfer'
      },
      {
        date: '2026-12-12',
        type: RecordType.INCOME,
        accountName: 'Cash',
        categoryName: 'Salary',
        amount: '100',
        note: '@bonus\tand -extra'
      }
    ]);

    assert.equal(Buffer.isBuffer(buf), true);
    const text = buf.toString('utf8');
    const lines = text.trimEnd().split('\r\n');

    assert.equal(lines[0], 'date,type,account,category,amount,note');
    assert.equal(
      lines[1],
      '"2026-12-10","EXPENSE","Main ""Bank""","Food","125.50","\'=SUM(A1:A2), coffee"'
    );
    assert.equal(lines[2], '"2026-12-11","TRANSFER","Bank -> Savings","","500.00","\'+transfer"');
    assert.equal(lines[3], '"2026-12-12","INCOME","Cash","Salary","1.00","\'@bonus\tand -extra"');
  });

  it('handles empty rows by emitting header only', () => {
    const exporter = new CsvExporter();
    const text = exporter.toCsvBuffer([]).toString('utf8');
    assert.equal(text, 'date,type,account,category,amount,note\r\n');
  });
});
