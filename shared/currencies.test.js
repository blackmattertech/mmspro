import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENCIES,
  formatCurrencyAmount,
  formatCurrencyLabel,
  normalizeCurrencyCode,
  resolveVendorCurrency,
} from './currencies.js'

test('a blank currency is Indian Rupee', () => {
  assert.equal(normalizeCurrencyCode(''), 'INR')
  assert.equal(normalizeCurrencyCode(null), 'INR')
  assert.equal(formatCurrencyLabel(''), 'Indian Rupee (₹)')
})

test('known codes keep their name and symbol', () => {
  assert.equal(normalizeCurrencyCode('usd'), 'USD')
  assert.equal(formatCurrencyLabel('EUR'), 'Euro (€)')
  assert.equal(formatCurrencyLabel('CNY'), 'Chinese Yuan (¥)')
  assert.equal(formatCurrencyLabel('ZAR'), 'South African Rand (R)')
})

test('major currencies are unique and searchable by code', () => {
  const codes = CURRENCIES.map((row) => row.code)
  assert.equal(new Set(codes).size, codes.length)
  for (const code of ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CNY', 'AED', 'SGD', 'BRL']) {
    assert.equal(normalizeCurrencyCode(code), code)
    assert.ok(CURRENCIES.find((row) => row.code === code).symbol)
  }
})

test('report amounts use the currency name and leave a blank amount blank', () => {
  assert.equal(formatCurrencyAmount(200, 'INR'), '200 Indian Rupee')
  assert.equal(formatCurrencyAmount(10, 'USD'), '10 US Dollar')
  assert.equal(formatCurrencyAmount('', 'INR'), '')
  assert.equal(formatCurrencyAmount(null, ''), '')
})

test('vendor currency follows the company, and the old USD default does not override INR', () => {
  assert.equal(resolveVendorCurrency('', ''), 'INR')
  assert.equal(resolveVendorCurrency('USD', ''), 'INR')
  assert.equal(resolveVendorCurrency('USD', 'INR'), 'INR')
  assert.equal(resolveVendorCurrency('USD', 'USD'), 'USD')
  assert.equal(resolveVendorCurrency('', 'EUR'), 'EUR')
  assert.equal(resolveVendorCurrency('GBP', 'INR'), 'GBP')
})
