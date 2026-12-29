// Who can read and write what, checked against firestore.rules in the emulator
import { readFileSync } from 'node:fs'
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where } from 'firebase/firestore'

let env
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')

const USERS = {
  alice: { name: 'Alice', role: 'customer', drinkCount: 2 },
  bob: { name: 'Bob', role: 'customer', drinkCount: 0 },
  sam: { name: 'Sam', role: 'employee' },
  ada: { name: 'Ada', role: 'admin' },
}

const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore()
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()))

const order = (extra = {}) => ({
  customerName: 'Guest', user_id: null, status: 'Received', isPaid: false,
  items: [{ name: 'Latte', basePrice: 4, price: 4 }], price: 4, numFreeDrinks: 0,
  paymentMethod: 'cash', notifySms: false, createdAt: Date.now(), ...extra,
})

const report = (extra = {}) => ({
  orders: 2, drinksMade: 3, drinksSold: 2, freeReward: 1, freePromo: 0, freeComp: 0,
  cashRevenue: 8, venmoRevenue: 0, unpaidOrders: 0, openedAt: 1, closedAt: 2, closedBy: 'Sam', note: '', ...extra,
})

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-coffeeshop',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  })
})

afterAll(() => env?.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await seed(async (db) => {
    for (const [uid, data] of Object.entries(USERS)) await setDoc(doc(db, 'users', uid), data)
    await setDoc(doc(db, 'settings', 'store'), { isOpen: true, venmoHandle: 'jcf-coffee' })
    await setDoc(doc(db, 'settings', 'promo'), { code: 'FREEBIE', updatedAt: 1 })
    await setDoc(doc(db, 'orders', 'o1'), order({ user_id: 'alice', customerName: 'Alice' }))
    await setDoc(doc(db, 'reports', 'r1'), report())
    await setDoc(doc(db, 'menu', 'latte'), { name: 'Latte', price: 4 })
  })
})

describe('orders', () => {
  it('lets guests and customers place orders', async () => {
    await assertSucceeds(addDoc(collection(as(null), 'orders'), order()))
    await assertSucceeds(addDoc(collection(as('bob'), 'orders'), order({ user_id: 'bob' })))
    await assertSucceeds(addDoc(collection(as(null), 'orders'), order({ paymentMethod: 'venmo' })))
    await assertSucceeds(addDoc(collection(as(null), 'orders'), order({ paymentMethod: 'none', price: 0 })))
  })

  it("doesn't let anyone order as someone else", async () => {
    await assertFails(addDoc(collection(as('bob'), 'orders'), order({ user_id: 'alice' })))
    await assertFails(addDoc(collection(as(null), 'orders'), order({ user_id: 'alice' })))
  })

  it('refuses unknown payment methods and server-only fields', async () => {
    await assertFails(addDoc(collection(as(null), 'orders'), order({ paymentMethod: 'card' })))
    await assertFails(addDoc(collection(as(null), 'orders'), order({ readyNotifiedAt: 1 })))
  })

  it("only takes the shop's current promo code", async () => {
    await assertSucceeds(addDoc(collection(as(null), 'orders'), order({ promoCode: 'FREEBIE' })))
    await assertFails(addDoc(collection(as(null), 'orders'), order({ promoCode: 'OLDCODE' })))
    await assertFails(addDoc(collection(as(null), 'orders'), order({ promoCode: 42 })))
    await seed((db) => deleteDoc(doc(db, 'settings', 'promo')))
    await assertFails(addDoc(collection(as(null), 'orders'), order({ promoCode: 'FREEBIE' })))
  })

  it('lets anyone follow an order by id, but only list their own', async () => {
    await assertSucceeds(getDoc(doc(as(null), 'orders', 'o1')))
    await assertSucceeds(getDocs(query(collection(as('alice'), 'orders'), where('user_id', '==', 'alice'))))
    await assertFails(getDocs(collection(as('bob'), 'orders')))
    await assertFails(getDocs(collection(as(null), 'orders')))
    await assertSucceeds(getDocs(collection(as('sam'), 'orders')))
  })

  it('only lets staff update and delete orders', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'orders', 'o1'), { isPaid: true }))
    await assertFails(updateDoc(doc(as(null), 'orders', 'o1'), { status: 'Ready' }))
    await assertSucceeds(updateDoc(doc(as('sam'), 'orders', 'o1'), { isPaid: true, paymentMethod: 'venmo' }))
    await assertFails(deleteDoc(doc(as('alice'), 'orders', 'o1')))
    await assertSucceeds(deleteDoc(doc(as('ada'), 'orders', 'o1')))
  })
})

describe('users', () => {
  it('lets people read only their own account, and admins read all', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'users', 'alice')))
    await assertFails(getDoc(doc(as('bob'), 'users', 'alice')))
    await assertFails(getDoc(doc(as('sam'), 'users', 'alice')))
    await assertFails(getDoc(doc(as(null), 'users', 'alice')))
    await assertSucceeds(getDocs(collection(as('ada'), 'users')))
    await assertFails(getDocs(collection(as('sam'), 'users')))
  })

  it('creates new accounts as customers only', async () => {
    await assertSucceeds(setDoc(doc(as('newbie'), 'users', 'newbie'), { name: 'New', role: 'customer', drinkCount: 0 }))
    await assertFails(setDoc(doc(as('sneaky'), 'users', 'sneaky'), { name: 'S', role: 'admin' }))
    await assertFails(setDoc(doc(as('sneaky'), 'users', 'sneaky'), { name: 'S', role: 'customer', phoneNumber: '+15551234567' }))
    await assertFails(setDoc(doc(as('sneaky'), 'users', 'sneaky'), { name: 'S', role: 'customer', guest: true }))
    await assertFails(setDoc(doc(as('bob'), 'users', 'other'), { name: 'O', role: 'customer' }))
  })

  it("lets customers edit their profile but not their role or phone", async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'users', 'alice'), { name: 'Alice B', drinkCount: 3 }))
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { role: 'admin' }))
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { phoneNumber: '+15551234567' }))
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { guest: true }))
    await assertFails(updateDoc(doc(as('bob'), 'users', 'alice'), { drinkCount: 0 }))
  })
})

describe('settings', () => {
  it('lets everyone read the store, brand, options and menu', async () => {
    for (const path of ['settings/store', 'settings/brand', 'settings/modifiers', 'menu/latte']) {
      await assertSucceeds(getDoc(doc(as(null), path)))
    }
  })

  it('lets staff only open and close the shop; admins change the rest', async () => {
    await assertSucceeds(updateDoc(doc(as('sam'), 'settings', 'store'), { isOpen: false, lastUpdated: 1, openedAt: 2 }))
    await assertFails(updateDoc(doc(as('sam'), 'settings', 'store'), { venmoHandle: 'someone-else' }))
    await assertFails(updateDoc(doc(as('alice'), 'settings', 'store'), { isOpen: false }))
    await assertSucceeds(updateDoc(doc(as('ada'), 'settings', 'store'), { venmoHandle: 'new-handle', readyTexts: true }))
  })

  it('keeps the promo code from customers; staff set valid codes', async () => {
    await assertFails(getDoc(doc(as(null), 'settings', 'promo')))
    await assertFails(getDoc(doc(as('alice'), 'settings', 'promo')))
    await assertSucceeds(getDoc(doc(as('sam'), 'settings', 'promo')))
    await assertFails(setDoc(doc(as('alice'), 'settings', 'promo'), { code: 'MINE', updatedAt: 1 }))
    await assertSucceeds(setDoc(doc(as('sam'), 'settings', 'promo'), { code: 'NEW-CODE', updatedAt: 2 }))
    await assertFails(setDoc(doc(as('sam'), 'settings', 'promo'), { code: 'lowercase', updatedAt: 2 }))
    await assertFails(setDoc(doc(as('sam'), 'settings', 'promo'), { code: 'OK1', updatedAt: 2, extra: true }))
    await assertSucceeds(deleteDoc(doc(as('sam'), 'settings', 'promo')))
  })

  it('lets only admins change the brand, with valid fields', async () => {
    await assertSucceeds(setDoc(doc(as('ada'), 'settings', 'brand'), { name: 'JCF Coffee', operator: '', contact: '' }))
    await assertFails(setDoc(doc(as('ada'), 'settings', 'brand'), { name: '' }))
    await assertFails(setDoc(doc(as('ada'), 'settings', 'brand'), { name: 'x'.repeat(61) }))
    await assertFails(setDoc(doc(as('sam'), 'settings', 'brand'), { name: 'Staff Cafe' }))
  })

  it('lets only admins change the menu and drink options', async () => {
    await assertSucceeds(setDoc(doc(as('ada'), 'menu', 'mocha'), { name: 'Mocha', price: 5 }))
    await assertFails(setDoc(doc(as('sam'), 'menu', 'mocha'), { name: 'Mocha', price: 5 }))
    await assertFails(updateDoc(doc(as('alice'), 'menu', 'latte'), { price: 0 }))
    await assertSucceeds(setDoc(doc(as('ada'), 'settings', 'modifiers'), { groups: [] }))
    await assertFails(setDoc(doc(as('sam'), 'settings', 'modifiers'), { groups: [] }))
  })

  it('keeps notification subscriptions server-only', async () => {
    await assertFails(getDoc(doc(as('ada'), 'orderPush', 'o1')))
    await assertFails(setDoc(doc(as(null), 'orderPush', 'o1'), { subscription: {} }))
  })
})

describe('reports', () => {
  it('lets staff and admins read reports, not customers', async () => {
    await assertSucceeds(getDocs(collection(as('sam'), 'reports')))
    await assertSucceeds(getDocs(collection(as('ada'), 'reports')))
    await assertFails(getDocs(collection(as('alice'), 'reports')))
    await assertFails(getDoc(doc(as(null), 'reports', 'r1')))
  })

  it('lets staff save a valid report when closing', async () => {
    await assertSucceeds(addDoc(collection(as('sam'), 'reports'), report()))
    await assertFails(addDoc(collection(as('alice'), 'reports'), report()))
    await assertFails(addDoc(collection(as('sam'), 'reports'), report({ drinksSold: 4 }))) // more than made
    await assertFails(addDoc(collection(as('sam'), 'reports'), report({ cashRevenue: -1 })))
    await assertFails(addDoc(collection(as('sam'), 'reports'), report({ drinksMade: 2.5 })))
    await assertFails(addDoc(collection(as('sam'), 'reports'), report({ note: 'x'.repeat(501) })))
  })

  it('lets only admins edit and delete reports', async () => {
    await assertFails(updateDoc(doc(as('sam'), 'reports', 'r1'), { cashRevenue: 100 }))
    await assertSucceeds(updateDoc(doc(as('ada'), 'reports', 'r1'), { cashRevenue: 12.5, note: 'Plus $5 in tips' }))
    await assertFails(updateDoc(doc(as('ada'), 'reports', 'r1'), { drinksSold: 99 }))
    await assertFails(deleteDoc(doc(as('sam'), 'reports', 'r1')))
    await assertSucceeds(deleteDoc(doc(as('ada'), 'reports', 'r1')))
  })
})
