import { describe, it, expect } from 'vitest'
import { groupOptions, describeModifier, makeGroupKey, NONE } from '../../src/modifiers.js'
import { readBrand, mergeBrand, DEFAULT_BRAND_NAME } from '../../shared/brand.js'
import { normalizePhone } from '../../api/_lib/phone.js'
import { checkUid } from '../../api/admin/rename-user.js'

describe('drink options', () => {
  it('offers "No ..." first for optional groups', () => {
    const options = groupOptions({ label: 'Syrup', choices: ['Vanilla'], allowNone: true })
    expect(options).toEqual([{ value: NONE, label: 'No Syrup' }, { value: 'Vanilla', label: 'Vanilla' }])
    expect(groupOptions({ label: 'Milk', choices: ['Oat'], allowNone: false })).toHaveLength(1)
  })

  it('hides "none" in order summaries', () => {
    expect(describeModifier(NONE)).toBe('')
    expect(describeModifier('Oat Milk')).toBe('Oat Milk')
  })

  it('makes group keys that never clash', () => {
    expect(makeGroupKey('Whipped Cream!', [])).toBe('whipped-cream')
    expect(makeGroupKey('Milk', ['milk', 'milk-2'])).toBe('milk-3')
    expect(makeGroupKey('Temp', [])).toBe('temp-2') // reserved
    expect(makeGroupKey('???', [])).toBe('option')
  })
})

describe('brand', () => {
  it('falls back to the environment, then the default name', () => {
    expect(readBrand({}).name).toBe(DEFAULT_BRAND_NAME)
    expect(readBrand({ VITE_BRAND_NAME: ' JCF Coffee ', VITE_BRAND_CONTACT: 'a@b.c' })).toEqual({ name: 'JCF Coffee', operator: '', contact: 'a@b.c' })
  })

  it('lets the saved settings win, including a cleared field', () => {
    const fallback = { name: 'Env Name', operator: 'Env Church', contact: 'env@x.y' }
    expect(mergeBrand(null, fallback)).toEqual(fallback)
    expect(mergeBrand({ name: 'Saved', operator: '' }, fallback)).toEqual({ name: 'Saved', operator: '', contact: '' })
    expect(mergeBrand({ name: '  ' }, fallback).name).toBe('Env Name')
  })
})

describe('phone numbers', () => {
  it('normalizes US numbers to E.164', () => {
    expect(normalizePhone('(555) 123-4567')).toBe('+15551234567')
    expect(normalizePhone('1 555 123 4567')).toBe('+15551234567')
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958')
  })

  it('rejects numbers that are too short or malformed', () => {
    for (const bad of ['', '555-1234', '+0123456789', 'call me']) {
      expect(() => normalizePhone(bad)).toThrow(expect.objectContaining({ status: 400, code: 'invalid-phone' }))
    }
  })
})

describe('account ids', () => {
  it('accepts Firebase uids and rejects anything else', () => {
    expect(checkUid('abcDEF123_-')).toBe('abcDEF123_-')
    for (const bad of ['', '../users', 'a/b', 42, null, 'x'.repeat(129)]) {
      expect(() => checkUid(bad)).toThrow(expect.objectContaining({ status: 400 }))
    }
  })
})
