import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSaleTotals,
  canPerformAction,
  checkDuplicateImeis,
  evaluateProfitStatus,
  validateImeiFormat,
} from './stock-logic';

test('calculateSaleTotals handles mixed payment + debt from spec Section 8.3', () => {
  const result = calculateSaleTotals({
    items: [
      {
        variantId: 1,
        quantity: 1,
        unitPriceUzs: 10000000,
        unitCostUzs: 8500000,
      },
    ],
    discountUzs: 0,
    payments: [
      { amount: 3000000, currency: 'UZS', method: 'cash' },
      { amount: 2000000, currency: 'UZS', method: 'card' },
    ],
    exchangeRate: 12850,
    customerId: 42,
  });

  assert.equal(result.totalAmountUzs, '10000000.00');
  assert.equal(result.paidAmountUzs, '5000000.00');
  assert.equal(result.dueAmountUzs, '5000000.00');
  assert.equal(result.profitUzs, '1500000.00');
  assert.equal(result.convertedPayments.length, 2);
});

test('calculateSaleTotals enforces customer selection when debt remains', () => {
  assert.throws(
    () =>
      calculateSaleTotals({
        items: [{ variantId: 1, quantity: 1, unitPriceUzs: 5000000, unitCostUzs: 4000000 }],
        payments: [{ amount: 2000000, currency: 'UZS', method: 'cash' }],
        exchangeRate: 12850,
        customerId: null,
      }),
    /mijoz tanlanishi shart/,
  );
});

test('calculateSaleTotals supports USD payments converted at historical rate', () => {
  const result = calculateSaleTotals({
    items: [{ variantId: 2, quantity: 2, unitPriceUzs: 650000, unitCostUzs: 400000 }],
    payments: [{ amount: 100, currency: 'USD', method: 'cash' }],
    exchangeRate: 13000,
    customerId: null,
  });

  assert.equal(result.totalAmountUzs, '1300000.00');
  assert.equal(result.paidAmountUzs, '1300000.00');
  assert.equal(result.dueAmountUzs, '0.00');
  assert.equal(result.profitUzs, '500000.00');
});

test('IMEI format and duplicate validation catches invalid and repeated IMEIs', () => {
  assert.equal(validateImeiFormat('356789101234561'), true);
  assert.equal(validateImeiFormat('12345'), false);
  assert.equal(validateImeiFormat('35678910123456A'), false);

  const dup = checkDuplicateImeis(['356789101234561', '356789101234561']);
  assert.equal(dup.valid, false);
  assert.deepEqual(dup.duplicates, ['356789101234561']);
});

test('RBAC prevents cashier from changing team/settings or purchases', () => {
  assert.equal(canPerformAction('cashier', 'create_sale'), true);
  assert.equal(canPerformAction('cashier', 'manage_settings'), false);
  assert.equal(canPerformAction('cashier', 'manage_team'), false);
  assert.equal(canPerformAction('warehouse', 'manage_purchases'), true);
  assert.equal(canPerformAction('warehouse', 'create_sale'), false);
  assert.equal(canPerformAction('owner', 'manage_settings'), true);
});

test('evaluateProfitStatus detects profit, break-even, below-cost loss, and low margin', () => {
  const profit = evaluateProfitStatus(2500000, 2000000);
  assert.equal(profit.status, 'profit');
  assert.equal(profit.profitUzs, '500000.00');
  assert.equal(profit.marginPct, 20);
  assert.equal(profit.isBelowCost, false);
  assert.equal(profit.isLowMargin, false);

  const breakEven = evaluateProfitStatus(2000000, 2000000);
  assert.equal(breakEven.status, 'break_even');
  assert.equal(breakEven.profitUzs, '0.00');
  assert.equal(breakEven.isBelowCost, false);

  const loss = evaluateProfitStatus(1800000, 2000000);
  assert.equal(loss.status, 'loss');
  assert.equal(loss.profitUzs, '-200000.00');
  assert.equal(loss.isBelowCost, true);

  const lowMargin = evaluateProfitStatus(2020000, 2000000);
  assert.equal(lowMargin.status, 'profit');
  assert.equal(lowMargin.isLowMargin, true);
});
