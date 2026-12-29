import { describe, it, expect } from 'vitest'
import {
  priceCart, setItemFree, orderTotals, freeReasonOf, venmoLink, VENMO_HANDLE, cleanVenmoHandle,
  PROMO_CODE, cleanPromoCode, summarizeSession, roundCents,
} from '../../src/pricing.js'

const drinks = (...prices) => prices.map((price, i) => ({ id: `d${i}`, name: `Drink ${i}`, price }))

describe('priceCart', () => {
  it('charges guests full price, with no punch card', () => {
    const { lines, total, promoApplied } = priceCart(drinks(3, 4.5), null)
    expect(lines.map((l) => l.price)).toEqual([3, 4.5])
    expect(lines.every((l) => l.freeReason === null)).toBe(true)
    expect(total).toBe(7.5)
    expect(promoApplied).toBe(false)
  })

  it('makes the 6th drink free for a signed-in customer', () => {
    const { lines, total } = priceCart(drinks(3, 3, 3), 4) // drinks 5, 6 and 7
    expect(lines.map((l) => l.freeReason)).toEqual([null, 'reward', null])
    expect(lines[1]).toMatchObject({ base: 3, price: 0 })
    expect(total).toBe(6)
  })

  it('gives a new account its reward on drink 6, and again on 12', () => {
    const { lines } = priceCart(drinks(...Array(12).fill(2)), 0)
    const free = lines.flatMap((l, i) => (l.freeReason === 'reward' ? [i + 1] : []))
    expect(free).toEqual([6, 12])
  })

  it('makes the priciest drink free with a promo', () => {
    const { lines, total, promoApplied } = priceCart(drinks(3, 5.25, 4), null, { promo: true })
    expect(lines.map((l) => l.freeReason)).toEqual([null, 'promo', null])
    expect(total).toBe(7)
    expect(promoApplied).toBe(true)
  })

  it("doesn't use the promo on a drink that's already a reward", () => {
    const { lines } = priceCart(drinks(6, 3), 5, { promo: true }) // the $6 drink is the 6th
    expect(lines.map((l) => l.freeReason)).toEqual(['reward', 'promo'])
  })

  it('reports no promo when nothing is left to make free', () => {
    const { promoApplied, total } = priceCart(drinks(0), null, { promo: true })
    expect(promoApplied).toBe(false)
    expect(total).toBe(0)
  })

  it('rounds to cents', () => {
    expect(priceCart(drinks(0.1, 0.2), null).total).toBe(0.3)
    expect(roundCents('2.345')).toBe(2.35)
    expect(roundCents(undefined)).toBe(0)
  })
})

describe('setItemFree', () => {
  const order = { items: [{ name: 'Latte', price: 4 }, { name: 'Mocha', basePrice: 5, price: 5 }] }

  it('puts a drink on the house and updates the totals', () => {
    const next = setItemFree(order, 0, true)
    expect(next.items[0]).toMatchObject({ basePrice: 4, price: 0, freeReason: 'comp' })
    expect(next.price).toBe(5)
    expect(next.numFreeDrinks).toBe(1)
  })

  it('charges a comped drink again', () => {
    const next = setItemFree(setItemFree(order, 1, true), 1, false)
    expect(next.items[1]).toEqual({ name: 'Mocha', basePrice: 5, price: 5 })
    expect(next.price).toBe(9)
  })

  it("won't charge for a reward or promo drink", () => {
    const rewarded = { items: [{ name: 'Latte', basePrice: 4, price: 0, freeReason: 'reward' }] }
    expect(setItemFree(rewarded, 0, false).items[0]).toEqual(rewarded.items[0])
  })
})

describe('freeReasonOf and orderTotals', () => {
  it('treats free drinks from older orders as rewards', () => {
    expect(freeReasonOf({ price: 0 })).toBe('reward')
    expect(freeReasonOf({ price: 0, freeReason: 'promo' })).toBe('promo')
    expect(freeReasonOf({ price: 3 })).toBe(null)
  })

  it('totals an order', () => {
    expect(orderTotals([{ price: 2.5 }, { price: 0 }, { price: '1.25' }])).toEqual({ price: 3.75, numFreeDrinks: 1 })
  })
})

describe('Venmo', () => {
  it('builds the payment link with the amount and the note', () => {
    expect(venmoLink('Jcf-Coffee', 7, 'JCF Coffee order for Vera & Co'))
      .toBe('https://venmo.com/Jcf-Coffee?txn=pay&amount=7.00&note=JCF%20Coffee%20order%20for%20Vera%20%26%20Co')
  })

  it('accepts usernames with or without the @', () => {
    expect(cleanVenmoHandle('  @jcf-coffee ')).toBe('jcf-coffee')
    expect(VENMO_HANDLE.test('jcf-coffee')).toBe(true)
    expect(VENMO_HANDLE.test('abc')).toBe(false)
    expect(VENMO_HANDLE.test('has space')).toBe(false)
  })
})

describe('promo codes', () => {
  it('normalizes what customers type', () => {
    expect(cleanPromoCode(' free coffee ')).toBe('FREECOFFEE')
    expect(PROMO_CODE.test('FREE-1')).toBe(true)
    expect(PROMO_CODE.test('AB')).toBe(false)
    expect(PROMO_CODE.test('NO_UNDERSCORES')).toBe(false)
  })
})

describe('summarizeSession', () => {
  it('counts drinks, free drinks by reason, and revenue by payment method', () => {
    const s = summarizeSession([
      { paymentMethod: 'cash', isPaid: true, items: [{ price: 4 }, { price: 0, freeReason: 'reward' }] },
      { paymentMethod: 'venmo', isPaid: false, items: [{ price: 4 }, { price: 0, freeReason: 'promo' }] },
      { paymentMethod: 'cash', isPaid: false, items: [{ price: 4 }, { price: 0, basePrice: 3, freeReason: 'comp' }] },
      { paymentMethod: 'none', isPaid: false, items: [{ price: 0, freeReason: 'promo' }] },
      { isPaid: true, items: [{ price: 2.5 }] }, // from before payment methods: cash
    ])
    expect(s).toEqual({
      orders: 5, drinksMade: 8, drinksSold: 4, freeReward: 1, freePromo: 2, freeComp: 1,
      cashRevenue: 10.5, venmoRevenue: 4, unpaidOrders: 2,
    })
  })

  it('handles an empty session and orders without items', () => {
    expect(summarizeSession([{}])).toMatchObject({ orders: 1, drinksMade: 0, cashRevenue: 0, unpaidOrders: 0 })
    expect(summarizeSession([]).orders).toBe(0)
  })
})
