/** Defines income, expense and transfer records, validating their amount, date and required account/category relationships. */

import { ValidationError } from './errors.js';
import { RecordType } from './enums.js';
import { Money } from './Money.js';

const VALID_RECORD_TYPES = new Set(Object.values(RecordType));

/**
 * Validate YYYY-MM-DD calendar date (including leap-year day limits).
 * @param {string} value
 * @returns {boolean}
 */
function isValidCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export class Record {
  /**
   * @param {{ recordId: string, userId: string, accountId: string, destinationAccountId?: (string|null), categoryId?: (string|null), type: string, date: string, amount: Money, note?: string, createdAt?: Date, updatedAt?: Date }} props
   */
  constructor({
    recordId,
    userId,
    accountId,
    destinationAccountId = null,
    categoryId = null,
    type,
    date,
    amount,
    note = '',
    createdAt = new Date(),
    updatedAt = new Date()
  }) {
    this.recordId = recordId;
    this.userId = userId;
    this.accountId = accountId;
    this.destinationAccountId = destinationAccountId || null;
    this.categoryId = categoryId || null;
    this.type = type;
    this.date = date;
    this.amount = amount;
    this.note = note === undefined || note === null ? '' : note;
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
    this.updatedAt = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);

    this.validate();
  }

  validate() {
    const details = [];

    if (!this.recordId || typeof this.recordId !== 'string') {
      details.push({ field: 'recordId', message: 'Valid recordId is required.' });
    }
    if (!this.userId || typeof this.userId !== 'string') {
      details.push({ field: 'userId', message: 'Valid userId is required.' });
    }
    if (!this.accountId || typeof this.accountId !== 'string') {
      details.push({ field: 'accountId', message: 'Account is required.' });
    }
    if (!VALID_RECORD_TYPES.has(this.type)) {
      details.push({ field: 'type', message: 'Record type must be INCOME, EXPENSE, or TRANSFER.' });
    }
    if (!isValidCalendarDate(this.date)) {
      details.push({ field: 'date', message: 'Date must be a valid YYYY-MM-DD calendar date.' });
    }
    if (!(this.amount instanceof Money) || !this.amount.isPositive()) {
      details.push({ field: 'amount', message: 'Amount must be greater than 0.' });
    }
    if (typeof this.note !== 'string' || this.note.length > 255) {
      details.push({ field: 'note', message: 'Note must be 255 characters or fewer.' });
    }

    if (this.type === RecordType.TRANSFER) {
      if (!this.destinationAccountId || typeof this.destinationAccountId !== 'string') {
        details.push({
          field: 'destinationAccountId',
          message: 'Destination account is required for transfers.'
        });
      } else if (this.destinationAccountId === this.accountId) {
        details.push({
          field: 'destinationAccountId',
          message: 'Source and destination accounts must be different.'
        });
      }
      if (this.categoryId !== null) {
        details.push({
          field: 'categoryId',
          message: 'Transfers must not have a category.'
        });
      }
    } else if (this.type === RecordType.INCOME || this.type === RecordType.EXPENSE) {
      if (!this.categoryId || typeof this.categoryId !== 'string') {
        details.push({
          field: 'categoryId',
          message: 'Category is required for income and expense records.'
        });
      }
      if (this.destinationAccountId !== null) {
        details.push({
          field: 'destinationAccountId',
          message: 'Destination account is only allowed on transfers.'
        });
      }
    }

    if (details.length > 0) {
      throw new ValidationError('Invalid financial record.', { details });
    }
  }

  /**
   * @param {string} todayYmd
   * @returns {boolean}
   */
  isUpcoming(todayYmd) {
    return this.date > todayYmd;
  }

  /**
   * @returns {boolean}
   */
  isTransfer() {
    return this.type === RecordType.TRANSFER;
  }

  /**
   * @returns {{ recordId: string, accountId: string, destinationAccountId: (string|null), categoryId: (string|null), type: string, date: string, amount: string, note: string }}
   */
  toJSON() {
    return {
      recordId: this.recordId,
      accountId: this.accountId,
      destinationAccountId: this.destinationAccountId,
      categoryId: this.categoryId,
      type: this.type,
      date: this.date,
      amount: this.amount.toMinorUnitsString(),
      note: this.note
    };
  }
}

export default Record;
