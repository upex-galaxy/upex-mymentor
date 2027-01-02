import { describe, expect, test } from 'bun:test'
import {
  MAX_RATE_LIMIT,
  parseMaxHourlyRate,
  resolveMaxHourlyRate,
  serializeMaxHourlyRate,
} from './max-rate'

describe('parseMaxHourlyRate', () => {
  test('treats missing and blank values as no limit', () => {
    expect(parseMaxHourlyRate(undefined)).toEqual({ status: 'none' })
    expect(parseMaxHourlyRate(null)).toEqual({ status: 'none' })
    expect(parseMaxHourlyRate('')).toEqual({ status: 'none' })
    expect(parseMaxHourlyRate('   ')).toEqual({ status: 'none' })
  })

  test('accepts whole amounts, decimals and zero', () => {
    expect(parseMaxHourlyRate('35')).toEqual({ status: 'valid', value: 35 })
    expect(parseMaxHourlyRate(' 35 ')).toEqual({ status: 'valid', value: 35 })
    expect(parseMaxHourlyRate('35.5')).toEqual({ status: 'valid', value: 35.5 })
    expect(parseMaxHourlyRate('.5')).toEqual({ status: 'valid', value: 0.5 })
    expect(parseMaxHourlyRate('0')).toEqual({ status: 'valid', value: 0 })
    expect(parseMaxHourlyRate('0.00')).toEqual({ status: 'valid', value: 0 })
  })

  test('rejects negative and non-numeric values', () => {
    for (const raw of ['-1', '-0.5', '-0', 'abc', '12abc', '1e3', '1,5', '1.', '.', '+5', 'NaN', 'Infinity', '0x10', '3 5']) {
      expect(parseMaxHourlyRate(raw)).toEqual({ status: 'invalid' })
    }
  })

  test('enforces the upper bound inclusively', () => {
    expect(parseMaxHourlyRate(String(MAX_RATE_LIMIT))).toEqual({ status: 'valid', value: MAX_RATE_LIMIT })
    expect(parseMaxHourlyRate(String(MAX_RATE_LIMIT + 1))).toEqual({ status: 'invalid' })
    expect(parseMaxHourlyRate('9'.repeat(400))).toEqual({ status: 'invalid' })
  })

  test('uses the first value when the parameter is repeated', () => {
    expect(parseMaxHourlyRate(['20', '99'])).toEqual({ status: 'valid', value: 20 })
    expect(parseMaxHourlyRate(['abc', '20'])).toEqual({ status: 'invalid' })
    expect(parseMaxHourlyRate([])).toEqual({ status: 'none' })
  })
})

describe('resolveMaxHourlyRate', () => {
  test('returns the amount only when it is valid', () => {
    expect(resolveMaxHourlyRate('35')).toBe(35)
    expect(resolveMaxHourlyRate('0')).toBe(0)
    expect(resolveMaxHourlyRate('-5')).toBeUndefined()
    expect(resolveMaxHourlyRate('abc')).toBeUndefined()
    expect(resolveMaxHourlyRate('')).toBeUndefined()
    expect(resolveMaxHourlyRate(undefined)).toBeUndefined()
  })
})

describe('serializeMaxHourlyRate', () => {
  test('produces the canonical URL value', () => {
    expect(serializeMaxHourlyRate(undefined)).toBe('')
    expect(serializeMaxHourlyRate(0)).toBe('0')
    expect(serializeMaxHourlyRate(35.5)).toBe('35.5')
  })
})
