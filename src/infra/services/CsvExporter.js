/** Serializes record exports as CSV with formatted amounts, escaping and spreadsheet formula protection. */

import { Money } from '../../domain/Money.js';
import { RecordType } from '../../domain/enums.js';

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula-injection triggers on text fields.
 * @param {string} value
 * @returns {string}
 */
function neutralizeFormula(value) {
  const str = String(value ?? '');
  return FORMULA_TRIGGER_REGEX.test(str) ? `'${str}` : str;
}

/**
 * Quote a field per RFC 4180.
 * @param {string} value
 * @returns {string}
 */
function quoteCsvField(value) {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function formatAmountMajor(amount) {
  if (amount instanceof Money) {
    return amount.toDecimalString();
  }
  return Money.fromMinorUnitsString(String(amount)).toDecimalString();
}

export class CsvExporter {
  /**
   * Serialize financial records to a UTF-8 CSV Buffer.
   * @param {Array<object>} rows
   * @returns {Buffer}
   */
  toCsvBuffer(rows) {
    const lines = ['date,type,account,category,amount,note'];

    for (const row of rows || []) {
      const date = String(row.date || '');
      const type = String(row.type || '');
      const isTransfer = type === RecordType.TRANSFER;

      const sourceName = row.accountName || row.account || '';
      const destName = row.destinationAccountName || row.destinationAccount || '';
      const rawAccount = isTransfer
        ? destName
          ? `${sourceName} -> ${destName}`
          : sourceName
        : sourceName;

      const rawCategory = isTransfer ? '' : row.categoryName || row.category || '';
      const amount = formatAmountMajor(row.amount);
      const rawNote = row.note || '';

      const fields = [
        quoteCsvField(date),
        quoteCsvField(type),
        quoteCsvField(neutralizeFormula(rawAccount)),
        quoteCsvField(neutralizeFormula(rawCategory)),
        quoteCsvField(amount),
        quoteCsvField(neutralizeFormula(rawNote))
      ];

      lines.push(fields.join(','));
    }

    return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8');
  }
}

export default CsvExporter;
