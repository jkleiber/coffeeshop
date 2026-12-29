import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetEmulators, makeUser, call, addOrder, getData, db, adminAuth } from './helpers.js'
import promoCheck from '../../api/promo/check.js'
import notifyReady from '../../api/notify-ready.js'
import phoneVerify from '../../api/phone/verify.js'
import { DEV_CODE } from '../../api/_lib/sms.js'

beforeEach(async () => {
  await resetEmulators()
  vi.spyOn(console, 'log').mockImplementation(() => {}) // dev-mode texts
})

const setStore = (data) => db().doc('settings/store').set({ isOpen: true, ...data })

describe('POST /api/promo/check', () => {
  it("accepts only the shop's current code, however it's typed", async () => {
    await db().doc('settings/promo').set({ code: 'FREE-LATTE', updatedAt: 1 })
    expect((await call(promoCheck, { code: ' free-latte ' })).body).toEqual({ valid: true, code: 'FREE-LATTE' })
    expect((await call(promoCheck, { code: 'OLD-CODE' })).body).toEqual({ valid: false })
    expect((await call(promoCheck, { code: '' })).body).toEqual({ valid: false })
    expect((await call(promoCheck, {})).body).toEqual({ valid: false })
  })

  it('says no when the promo is off', async () => {
    expect((await call(promoCheck, { code: 'FREE-LATTE' })).body).toEqual({ valid: false })
  })
})

describe('POST /api/notify-ready', () => {
  it('is only for staff', async () => {
    const customer = await makeUser()
    const orderId = await addOrder()
    expect((await call(notifyReady, { orderId })).status).toBe(401)
    expect((await call(notifyReady, { orderId }, { token: customer.token })).status).toBe(403)
  })

  it('texts the customer once, when they asked and texts are on', async () => {
    await setStore({ readyTexts: true })
    const staff = await makeUser({ name: 'Sam', role: 'employee' })
    const customer = await makeUser({ name: 'Vera Lynn', role: 'customer', phoneNumber: '+15551234567' })
    const orderId = await addOrder({ user_id: customer.uid, customerName: 'Vera Lynn', notifySms: true })

    expect((await call(notifyReady, { orderId }, { token: staff.token })).body).toMatchObject({ sent: true })
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('Hi Vera! Your order is ready'))
    expect((await getData(`orders/${orderId}`)).readyNotifiedAt).toBeDefined()
    expect((await call(notifyReady, { orderId }, { token: staff.token })).body).toMatchObject({ sent: false, reason: 'already-sent' })
  })

  it("doesn't text when texts are off or the customer didn't ask", async () => {
    const staff = await makeUser({ name: 'Sam', role: 'employee' })
    const orderId = await addOrder({ notifySms: false })
    expect((await call(notifyReady, { orderId }, { token: staff.token })).body).toMatchObject({ sent: false, reason: 'disabled' })
    await setStore({ readyTexts: true })
    expect((await call(notifyReady, { orderId }, { token: staff.token })).body).toMatchObject({ sent: false, reason: 'not-requested' })
    expect((await call(notifyReady, { orderId: 'missing' }, { token: staff.token })).status).toBe(404)
  })
})

describe('POST /api/phone/verify', () => {
  it('is off until an admin turns phone sign-in on', async () => {
    expect(await call(phoneVerify, { phone: '5551234567', code: DEV_CODE, name: 'Pat' })).toMatchObject({ status: 503, body: { code: 'phone-disabled' } })
  })

  it('signs in a new number as a guest with its own punch card', async () => {
    await setStore({ phoneSignIn: true })
    expect((await call(phoneVerify, { phone: '5551234567', code: '000000', name: 'Pat' })).body.code).toBe('invalid-code')
    expect((await call(phoneVerify, { phone: '5551234567', code: DEV_CODE })).body.code).toBe('name-required')

    const res = await call(phoneVerify, { phone: '(555) 123-4567', code: DEV_CODE, name: 'Pat' })
    expect(res.body).toMatchObject({ isNew: true, customToken: expect.any(String) })
    const { uid } = await adminAuth().getUserByPhoneNumber('+15551234567')
    expect(await getData(`users/${uid}`)).toMatchObject({ name: 'Pat', role: 'customer', guest: true, drinkCount: 0 })

    const again = await call(phoneVerify, { phone: '5551234567', code: DEV_CODE })
    expect(again.body).toMatchObject({ isNew: false })
  })

  it("moves a guest's orders and drinks into the account that adds the number", async () => {
    await setStore({ phoneSignIn: true })
    await call(phoneVerify, { phone: '5551234567', code: DEV_CODE, name: 'Pat' })
    const { uid: guestUid } = await adminAuth().getUserByPhoneNumber('+15551234567')
    await db().doc(`users/${guestUid}`).update({ drinkCount: 3 })
    const orderId = await addOrder({ user_id: guestUid })

    const account = await makeUser({ name: 'Pat Smith', role: 'customer', drinkCount: 1 })
    const res = await call(phoneVerify, { phone: '5551234567', code: DEV_CODE, link: true }, { token: account.token })
    expect(res.body).toMatchObject({ linked: true, phone: '+15551234567', merged: { orders: 1, drinks: 3 } })
    expect(await getData(`users/${account.uid}`)).toMatchObject({ drinkCount: 4, phoneNumber: '+15551234567' })
    expect((await getData(`orders/${orderId}`)).user_id).toBe(account.uid)
    expect(await getData(`users/${guestUid}`)).toBeUndefined()

    const other = await makeUser({ name: 'Someone', role: 'customer' })
    const taken = await call(phoneVerify, { phone: '5551234567', code: DEV_CODE, link: true }, { token: other.token })
    expect(taken.body.code).toBe('phone-in-use')
  })
})
