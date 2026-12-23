/** Defines the financial account entity and its balance calculation, including transfers and future-dated records. */

import { ValidationError } from './errors.js';
import { AccountType, RecordType } from './enums.js';
import { Money } from './Money.js';

const VALID_ACCOUNT_TYPES = new Set(Object.values(AccountType));

function validateAccountName(name) {
  if (typeof name !== 'string') {
    throw new ValidationError('Account name must be a string.', {
      details: [{ field: 'name', message: 'Account name is required.' }]
    });
  }
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 50) {
    throw new ValidationError('Account name must be between 1 and 50 characters.', {
      details: [{ field: 'name', message: 'Account name must be between 1 and 50 characters.' }]
    });
  }
  return trimmed;
}

function validateAccountType(type) {
  if (!VALID_ACCOUNT_TYPES.has(type)) {
    throw new ValidationError('Invalid account type.', {
      details: [
        {
          field: 'type',
          message: 'Account type must be one of CASH, BANK, CARD, or SAVINGS.'
        }
      ]
    });
  }
  return type;
}

export class Account {
  /**
   * @param {{ accountId: string, userId: string, name: string, type: string, openingBalance?: Money, archived?: boolean, createdAt?: Date }} props
   */
  constructor({
    accountId,
    userId,
    name,
    type,
    openingBalance = Money.zero(),
    archived = false,
    createdAt = new Date()
  }) {
    if (!accountId || typeof accountId !== 'string') {
      throw new ValidationError('Valid accountId is required.');
    }
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }
    if (!(openingBalance instanceof Money)) {
      throw new ValidationError('Opening balance must be a Money instance.', {
        details: [{ field: 'openingBalance', message: 'Opening balance must be a valid monetary value.' }]
      });
    }

    this.accountId = accountId;
    this.userId = userId;
    this.name = validateAccountName(name);
    this.type = validateAccountType(type);
    this.openingBalance = openingBalance;
    this.archived = Boolean(archived);
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
  }

  /**
   * @param {string} name
   */
  rename(name) {
    this.name = validateAccountName(name);
  }

  /**
   * @param {string} type
   */
  changeType(type) {
    this.type = validateAccountType(type);
  }

  archive() {
    this.archived = true;
  }

  unarchive() {
    this.archived = false;
  }

  /**
   * Calculate exact balance from openingBalance and non-upcoming records (record.date <= todayYmd).
   * Accumulates in arbitrary-precision BigInt and checks signed 64-bit bounds once on the final total.
   * @param {Array<import('./Record.js').Record>} records
   * @param {string} todayYmd
   * @returns {Money}
   */
  calculateBalance(records, todayYmd) {
    if (typeof todayYmd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) {
      throw new ValidationError('Valid todayYmd (YYYY-MM-DD) is required.');
    }

    let sum = this.openingBalance.minorUnits;
    for (const record of records) {
      if (record.date > todayYmd) {
        continue;
      }
      if (record.type === RecordType.INCOME && record.accountId === this.accountId) {
        sum += record.amount.minorUnits;
      } else if (record.type === RecordType.EXPENSE && record.accountId === this.accountId) {
        sum -= record.amount.minorUnits;
      } else if (record.type === RecordType.TRANSFER) {
        if (record.accountId === this.accountId) {
          sum -= record.amount.minorUnits;
        }
        if (record.destinationAccountId === this.accountId) {
          sum += record.amount.minorUnits;
        }
      }
    }

    return Money.fromMinorUnits(sum);
  }

  /**
   * @returns {{ accountId: string, name: string, type: string, openingBalance: string, archived: boolean }}
   */
  toJSON() {
    return {
      accountId: this.accountId,
      name: this.name,
      type: this.type,
      openingBalance: this.openingBalance.toMinorUnitsString(),
      archived: this.archived
    };
  }
}

export default Account;
