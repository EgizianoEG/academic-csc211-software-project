/** Defines shared domain enum values and currency validation used throughout the finance application. */

export const AccountType = Object.freeze({
  CASH: 'CASH',
  BANK: 'BANK',
  CARD: 'CARD',
  SAVINGS: 'SAVINGS'
});

export const RecordType = Object.freeze({
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE',
  TRANSFER: 'TRANSFER'
});

export const CategoryType = Object.freeze({
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE'
});

export const BudgetStatus = Object.freeze({
  OK: 'OK',
  WARNING: 'WARNING',
  OVERSPENT: 'OVERSPENT'
});

export const DEFAULT_EXPENSE_CATEGORIES = Object.freeze([
  'Food',
  'Transport',
  'Housing',
  'Utilities',
  'Health',
  'Entertainment',
  'Shopping',
  'Education',
  'Personal Care',
  'Other'
]);

export const DEFAULT_INCOME_CATEGORIES = Object.freeze([
  'Salary',
  'Gifts',
  'Other'
]);

export const SUPPORTED_CURRENCIES = Object.freeze([
  'USD',
  'EUR',
  'GBP',
  'EGP',
  'SAR',
  'AED',
  'CAD',
  'AUD',
  'JPY',
  'CHF'
]);

/**
 * Validate whether a currency code is a 3-letter uppercase ISO 4217 code.
 * @param {string} code
 * @returns {boolean}
 */
export function isValidCurrency(code) {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code.trim());
}
