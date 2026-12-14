import test from 'node:test';
import assert from 'node:assert/strict';
import { convertCurrency, formatUsd, formatUzs, isRateStale } from './currency';

test('convertCurrency converts UZS to USD with 2 decimals using spec example', () => {
  const res = convertCurrency(1300000, 'UZS', 13000);
  assert.equal(res.amountUzs, '1300000.00');
  assert.equal(res.amountUsd, '100.00');
  assert.equal(res.exchangeRate, '13000.00');
});

test('convertCurrency converts USD to UZS rounded to whole som', () => {
  const res = convertCurrency(250, 'USD', 13000);
  assert.equal(res.amountUsd, '250.00');
  assert.equal(res.amountUzs, '3250000.00');

  // Rounding half-up on fractional UZS
  const odd = convertCurrency(1.00, 'USD', 12850.5);
  assert.equal(odd.amountUzs, '12851.00');
});

test('convertCurrency rejects invalid or zero exchange rate', () => {
  assert.throws(() => convertCurrency(100, 'USD', 0));
  assert.throws(() => convertCurrency(100, 'USD', -12000));
});

test('isRateStale detects rates older than maxAgeHours', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const fresh = new Date('2026-12-11T08:00:00Z');
  const stale = new Date('2026-12-10T01:00:00Z');
  assert.equal(isRateStale(fresh, now, 24), false);
  assert.equal(isRateStale(stale, now, 24), true);
});

test('formatters output clean UZS and USD strings', () => {
  assert.equal(formatUsd(250), '$250.00');
  assert.ok(formatUzs(1300000).includes("so'm"));
});
