/** Represents monetary amounts as signed 64-bit minor units using BigInt, with validated parsing, arithmetic and formatting. */

import { ValidationError } from './errors.js';

const MIN_MINOR_UNITS = -9223372036854775808n;
const MAX_MINOR_UNITS = 9223372036854775807n;

/**
 * Immutable exact monetary value object backed by signed 64-bit BigInt minor units.
 */
export class Money {
  static MIN_MINOR_UNITS = MIN_MINOR_UNITS;
  static MAX_MINOR_UNITS = MAX_MINOR_UNITS;

  /**
   * @param {bigint} minorUnits
   */
  constructor(minorUnits) {
    if (typeof minorUnits !== 'bigint') {
      throw new ValidationError('Monetary amount must be an integer minor-unit value.', {
        details: [{ field: 'amount', message: 'Monetary amount must be a BigInt.' }]
      });
    }
    if (minorUnits < MIN_MINOR_UNITS || minorUnits > MAX_MINOR_UNITS) {
      throw new ValidationError('Monetary amount exceeds signed 64-bit bounds.', {
        details: [{ field: 'amount', message: 'Monetary amount exceeds signed 64-bit bounds.' }]
      });
    }
    this.minorUnits = minorUnits;
    Object.freeze(this);
  }

  /**
   * @returns {Money}
   */
  static zero() {
    return new Money(0n);
  }

  /**
   * @param {bigint} minorUnitsBigInt
   * @returns {Money}
   */
  static fromMinorUnits(minorUnitsBigInt) {
    return new Money(minorUnitsBigInt);
  }

  /**
   * Parse an integer minor-unit decimal string (e.g. "12550", "-500", "0").
   * Primary parser for JSON API payloads and PostgreSQL BIGINT strings.
   * @param {string} value
   * @returns {Money}
   */
  static fromMinorUnitsString(value) {
    if (typeof value !== 'string') {
      throw new ValidationError('Monetary amount must be a minor-unit string.', {
        details: [{ field: 'amount', message: 'Monetary amount must be a minor-unit string.' }]
      });
    }
    const trimmed = value.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) {
      throw new ValidationError('Invalid minor-unit monetary string.', {
        details: [{ field: 'amount', message: 'Monetary amount must be an integer minor-unit string.' }]
      });
    }
    return Money.fromMinorUnits(BigInt(trimmed));
  }

  /**
   * Parse a human-readable major-unit decimal string with up to 2 decimal places.
   * @param {string} value
   * @returns {Money}
   */
  static fromDecimalString(value) {
    if (typeof value !== 'string') {
      throw new ValidationError('Monetary amount must be a decimal string.', {
        details: [{ field: 'amount', message: 'Amount must be a decimal string.' }]
      });
    }
    const trimmed = value.trim();
    const match = /^([+-])?(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
    if (!match) {
      throw new ValidationError('Invalid monetary amount format.', {
        details: [
          {
            field: 'amount',
            message: 'Amount must be a valid decimal number with at most 2 decimal places.'
          }
        ]
      });
    }

    const sign = match[1] === '-' ? -1n : 1n;
    const whole = BigInt(match[2]);
    const frac = BigInt((match[3] || '').padEnd(2, '0'));
    const minorUnits = sign * (whole * 100n + frac);
    return Money.fromMinorUnits(minorUnits);
  }

  /**
   * @param {Money} other
   * @returns {Money}
   */
  add(other) {
    if (!(other instanceof Money)) {
      throw new ValidationError('Operand must be a Money instance.');
    }
    return Money.fromMinorUnits(this.minorUnits + other.minorUnits);
  }

  /**
   * @param {Money} other
   * @returns {Money}
   */
  subtract(other) {
    if (!(other instanceof Money)) {
      throw new ValidationError('Operand must be a Money instance.');
    }
    return Money.fromMinorUnits(this.minorUnits - other.minorUnits);
  }

  /**
   * @returns {Money}
   */
  negate() {
    return Money.fromMinorUnits(-this.minorUnits);
  }

  /**
   * @returns {boolean}
   */
  isPositive() {
    return this.minorUnits > 0n;
  }

  /**
   * @returns {boolean}
   */
  isZero() {
    return this.minorUnits === 0n;
  }

  /**
   * @returns {boolean}
   */
  isNegative() {
    return this.minorUnits < 0n;
  }

  /**
   * @param {Money} other
   * @returns {boolean}
   */
  equals(other) {
    return other instanceof Money && this.minorUnits === other.minorUnits;
  }

  /**
   * @param {Money} other
   * @returns {-1 | 0 | 1}
   */
  compare(other) {
    if (!(other instanceof Money)) {
      throw new ValidationError('Operand must be a Money instance.');
    }
    if (this.minorUnits < other.minorUnits) return -1;
    if (this.minorUnits > other.minorUnits) return 1;
    return 0;
  }

  /**
   * @returns {string}
   */
  toMinorUnitsString() {
    return this.minorUnits.toString(10);
  }

  /**
   * Format minor units as major-unit string with 2 decimal places (e.g. "125.50", "-0.05").
   * @returns {string}
   */
  toDecimalString() {
    const isNeg = this.minorUnits < 0n;
    const abs = isNeg ? -this.minorUnits : this.minorUnits;
    const whole = abs / 100n;
    const cents = (abs % 100n).toString(10).padStart(2, '0');
    return `${isNeg ? '-' : ''}${whole.toString(10)}.${cents}`;
  }

  /**
   * Ensure JSON.stringify emits minor-unit string rather than throwing on BigInt.
   * @returns {string}
   */
  toJSON() {
    return this.toMinorUnitsString();
  }
}

export default Money;
