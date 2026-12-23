/** Unit tests minor-unit parsing, exact arithmetic, formatting and signed 64-bit boundaries. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Money, ValidationError } from '../../../src/domain/index.js';

describe('Money value object', () => {
  it('exposes exact signed 64-bit bounds and zero()', () => {
    assert.equal(Money.MIN_MINOR_UNITS, -9223372036854775808n);
    assert.equal(Money.MAX_MINOR_UNITS, 9223372036854775807n);

    const zero = Money.zero();
    assert.equal(zero.minorUnits, 0n);
    assert.equal(zero.isZero(), true);
    assert.equal(zero.isPositive(), false);
    assert.equal(zero.isNegative(), false);
    assert.equal(zero.toMinorUnitsString(), '0');
    assert.equal(zero.toDecimalString(), '0.00');
  });

  it('constructs from BigInt minor units within 64-bit signed range', () => {
    const min = Money.fromMinorUnits(Money.MIN_MINOR_UNITS);
    const max = Money.fromMinorUnits(Money.MAX_MINOR_UNITS);

    assert.equal(min.toMinorUnitsString(), '-9223372036854775808');
    assert.equal(max.toMinorUnitsString(), '9223372036854775807');
    assert.equal(Object.isFrozen(max), true);
  });

  it('rejects non-BigInt and out-of-bounds minor units', () => {
    for (const invalid of [0, 100, '100', null, undefined, 12.34]) {
      assert.throws(() => Money.fromMinorUnits(invalid), ValidationError);
    }
    assert.throws(() => Money.fromMinorUnits(Money.MAX_MINOR_UNITS + 1n), ValidationError);
    assert.throws(() => Money.fromMinorUnits(Money.MIN_MINOR_UNITS - 1n), ValidationError);
  });

  it('parses valid minor-unit strings and rejects invalid ones', () => {
    const cases = [
      ['0', 0n],
      ['12550', 12550n],
      ['+42', 42n],
      ['  -500  ', -500n],
      ['9223372036854775807', Money.MAX_MINOR_UNITS],
      ['-9223372036854775808', Money.MIN_MINOR_UNITS]
    ];
    for (const [input, expected] of cases) {
      assert.equal(Money.fromMinorUnitsString(input).minorUnits, expected);
    }

    for (const bad of [
      125,
      null,
      '',
      '   ',
      '12.50',
      '12abc',
      '9223372036854775808',
      '-9223372036854775809'
    ]) {
      assert.throws(() => Money.fromMinorUnitsString(bad), ValidationError);
    }
  });

  it('parses major-unit decimal strings with up to 2 decimals and rejects invalid formats', () => {
    const validCases = [
      ['0', '0', '0.00'],
      ['125', '12500', '125.00'],
      ['125.5', '12550', '125.50'],
      ['125.50', '12550', '125.50'],
      ['+10.05', '1005', '10.05'],
      ['-0.05', '-5', '-0.05'],
      ['  -10.3  ', '-1030', '-10.30'],
      ['-0.00', '0', '0.00'],
      ['92233720368547758.07', '9223372036854775807', '92233720368547758.07'],
      ['-92233720368547758.08', '-9223372036854775808', '-92233720368547758.08']
    ];
    for (const [input, minorStr, decimalStr] of validCases) {
      const m = Money.fromDecimalString(input);
      assert.equal(m.toMinorUnitsString(), minorStr);
      assert.equal(m.toDecimalString(), decimalStr);
    }

    for (const bad of [
      12.34,
      null,
      '',
      '   ',
      '.50',
      '10.',
      '10.123',
      '1,000.00',
      'abc',
      '92233720368547758.08',
      '-92233720368547758.09'
    ]) {
      assert.throws(() => Money.fromDecimalString(bad), ValidationError);
    }
  });

  it('supports exact arithmetic, negation, sign predicates, comparison, and JSON serialization', () => {
    const a = Money.fromMinorUnitsString('12550');
    const b = Money.fromDecimalString('24.50');

    const sum = a.add(b);
    assert.equal(sum.toMinorUnitsString(), '15000');
    assert.equal(sum.isPositive(), true);
    assert.equal(sum.isZero(), false);
    assert.equal(sum.isNegative(), false);

    const diff = b.subtract(a);
    assert.equal(diff.toMinorUnitsString(), '-10100');
    assert.equal(diff.toDecimalString(), '-101.00');
    assert.equal(diff.isNegative(), true);

    const neg = a.negate();
    assert.equal(neg.toMinorUnitsString(), '-12550');

    assert.equal(a.equals(Money.fromMinorUnits(12550n)), true);
    assert.equal(a.equals(b), false);
    assert.equal(a.equals('12550'), false);

    assert.equal(a.compare(b), 1);
    assert.equal(b.compare(a), -1);
    assert.equal(a.compare(Money.fromMinorUnits(12550n)), 0);

    assert.equal(JSON.stringify({ amount: a }), '{"amount":"12550"}');
  });

  it('throws ValidationError on arithmetic overflow or invalid operands', () => {
    const max = Money.fromMinorUnits(Money.MAX_MINOR_UNITS);
    const min = Money.fromMinorUnits(Money.MIN_MINOR_UNITS);
    const one = Money.fromMinorUnits(1n);

    assert.throws(() => max.add(one), ValidationError);
    assert.throws(() => min.subtract(one), ValidationError);
    assert.throws(() => min.negate(), ValidationError);
    assert.throws(() => one.add(10n), ValidationError);
    assert.throws(() => one.subtract(10n), ValidationError);
    assert.throws(() => one.compare(10n), ValidationError);
  });
});
