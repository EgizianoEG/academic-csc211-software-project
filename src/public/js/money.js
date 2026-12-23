/** Browser-side exact minor-unit parsing and display helpers, with controlled numeric conversion for chart rendering. */

export const MIN_MINOR_UNITS = -9223372036854775808n;
export const MAX_MINOR_UNITS = 9223372036854775807n;

export const CURRENCY_OPTIONS = [
  { code: 'USD', label: 'USD - US Dollar' },
  { code: 'EUR', label: 'EUR - Euro' },
  { code: 'GBP', label: 'GBP - British Pound' },
  { code: 'EGP', label: 'EGP - Egyptian Pound' },
  { code: 'SAR', label: 'SAR - Saudi Riyal' },
  { code: 'AED', label: 'AED - UAE Dirham' },
  { code: 'CAD', label: 'CAD - Canadian Dollar' },
  { code: 'AUD', label: 'AUD - Australian Dollar' },
  { code: 'CHF', label: 'CHF - Swiss Franc' },
  { code: 'JPY', label: 'JPY - Japanese Yen' }
];

const CURRENCY_PREFIX = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  AUD: 'A$'
};

/**
 * Parse a JSON API minor-unit integer decimal string into a BigInt.
 * @param {string|bigint} value
 * @returns {bigint}
 */
export function parseMinorUnits(value) {
  if (typeof value === 'bigint') {
    if (value < MIN_MINOR_UNITS || value > MAX_MINOR_UNITS) {
      throw new Error('Amount exceeds 64-bit integer bounds.');
    }
    return value;
  }
  if (typeof value !== 'string' || !/^[+-]?\d+$/.test(value.trim())) {
    throw new Error('Invalid minor-unit monetary string.');
  }
  const parsed = BigInt(value.trim());
  if (parsed < MIN_MINOR_UNITS || parsed > MAX_MINOR_UNITS) {
    throw new Error('Amount exceeds 64-bit integer bounds.');
  }
  return parsed;
}

/**
 * Convert user major-unit input (e.g. "125.50") to a minor-unit decimal string ("12550")
 * using pure string and BigInt arithmetic.
 * @param {string} rawInput
 * @param {{ allowNegative?: boolean, allowZero?: boolean, label?: string }} [options]
 * @returns {string}
 */
export function parseMajorToMinorString(rawInput, options = {}) {
  const { allowNegative = false, allowZero = false, label = 'Amount' } = options;
  const trimmed = String(rawInput ?? '').trim();

  if (!trimmed) {
    throw new Error(`${label} is required.`);
  }
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error(`${label} must be a valid number with at most 2 decimal places (for example, 125.50).`);
  }

  let sign = 1n;
  let unsigned = trimmed;
  if (unsigned.startsWith('-')) {
    sign = -1n;
    unsigned = unsigned.slice(1);
  } else if (unsigned.startsWith('+')) {
    unsigned = unsigned.slice(1);
  }

  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const absMinor = BigInt(wholePart) * 100n + BigInt(paddedFrac);
  const minor = absMinor === 0n ? 0n : sign * absMinor;

  if (minor < MIN_MINOR_UNITS || minor > MAX_MINOR_UNITS) {
    throw new Error(`${label} exceeds the supported 64-bit limit.`);
  }
  if (!allowNegative && minor < 0n) {
    throw new Error(`${label} cannot be negative.`);
  }
  if (!allowZero && minor === 0n) {
    throw new Error(`${label} must be greater than 0.00.`);
  }

  return minor.toString(10);
}

/**
 * Convert a minor-unit integer string (e.g. "12550") to an editable decimal string ("125.50").
 * @param {string|bigint} minorValue
 * @returns {string}
 */
export function minorStringToMajorInput(minorValue) {
  const minor = parseMinorUnits(minorValue ?? '0');
  const isNeg = minor < 0n;
  const abs = isNeg ? -minor : minor;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString(10).padStart(2, '0');
  return `${isNeg ? '-' : ''}${whole.toString(10)}.${frac}`;
}

/**
 * Format a minor-unit integer string with currency symbol/code and thousands separators.
 * @param {string|bigint} minorValue
 * @param {string} [currency='USD']
 * @param {{ signed?: boolean }} [options]
 * @returns {string}
 */
export function formatCurrency(minorValue, currency = 'USD', options = {}) {
  const minor = parseMinorUnits(minorValue ?? '0');
  const isNeg = minor < 0n;
  const abs = isNeg ? -minor : minor;
  const whole = (abs / 100n).toString(10).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = (abs % 100n).toString(10).padStart(2, '0');

  const code = String(currency || 'USD').toUpperCase();
  const prefix = CURRENCY_PREFIX[code] || `${code} `;
  let signStr = '';
  if (isNeg) {
    signStr = '-';
  } else if (options.signed && minor > 0n) {
    signStr = '+';
  }
  return `${signStr}${prefix}${whole}.${frac}`;
}

/**
 * Convert a minor-unit string to major-unit JS Number strictly for Chart.js dataset values.
 * @param {string|bigint} minorValue
 * @returns {number}
 */
export function minorToChartNumber(minorValue) {
  const minor = parseMinorUnits(minorValue ?? '0');
  return Number(minor) / 100;
}

/**
 * Add two minor-unit decimal strings exactly using BigInt.
 * @param {string} a
 * @param {string} b
 * @returns {string}
 */
export function addMinorStrings(a, b) {
  const sum = parseMinorUnits(a ?? '0') + parseMinorUnits(b ?? '0');
  return parseMinorUnits(sum).toString(10);
}

/**
 * Compare two minor-unit decimal strings (-1, 0, 1).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareMinorStrings(a, b) {
  const ba = parseMinorUnits(a ?? '0');
  const bb = parseMinorUnits(b ?? '0');
  if (ba < bb) return -1;
  if (ba > bb) return 1;
  return 0;
}
