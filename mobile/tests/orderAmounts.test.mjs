import test from 'node:test'
import assert from 'node:assert/strict'
import { percentOfAmount, percentOfScaledQuantity } from '../src/orderAmounts.ts'

test('USDC percentages use exact floor arithmetic at six decimals', () => {
  assert.equal(percentOfAmount('12.345678', 6, 25), '3.086419')
  assert.equal(percentOfAmount('12.345678', 6, 50), '6.172839')
  assert.equal(percentOfAmount('12.345678', 6, 75), '9.259258')
  assert.equal(percentOfAmount('12.345678', 6, 100), '12.345678')
  assert.equal(percentOfAmount('0.000005', 6, 25), '0.000001')
  assert.equal(percentOfAmount('0.000003', 6, 25), '')
  assert.equal(percentOfAmount('1.0000001', 6, 100), '')
  assert.equal(percentOfAmount('1', 6, 30), '')
  assert.equal(percentOfAmount('0', 6, 100), '')
  assert.equal(percentOfAmount('-1', 6, 100), '')
})

test('scaled xStock percentages floor raw atoms then scaled UI, never overspending', () => {
  assert.equal(percentOfScaledQuantity('100000000', 1, 8, 25), '0.25')
  assert.equal(percentOfScaledQuantity('100000000', 1, 8, 50), '0.5')
  assert.equal(percentOfScaledQuantity('100000000', 1, 8, 75), '0.75')
  assert.equal(percentOfScaledQuantity('100000000', 1, 8, 100), '1')
  assert.equal(percentOfScaledQuantity('33333333', 1.5, 8, 100), '0.49999999')
  assert.equal(percentOfScaledQuantity('33333333', 1.5, 8, 25), '0.12499999')
  assert.equal(percentOfScaledQuantity('1', 1.5, 8, 100), '0.00000001')
  assert.equal(percentOfScaledQuantity('100000000', 1.23456789, 8, 100), '1.23456788')
  assert.equal(percentOfScaledQuantity('abc', 1, 8, 100), '')
  assert.equal(percentOfScaledQuantity('100', 0, 8, 100), '')
  assert.equal(percentOfScaledQuantity('100', 1, 8, 33), '')
})
