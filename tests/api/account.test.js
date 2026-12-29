import { describe, it, expect, beforeEach, vi } from 'vitest'
import { resetEmulators, makeUser, call, addOrder, getData, adminAuth } from './helpers.js'
import claimOrder from '../../api/account/claim-order.js'
import deleteAccount from '../../api/account/delete.js'
import { DELETED_NAME } from '../../api/_lib/accounts.js'

beforeEach(resetEmulators)

describe('POST /api/account/claim-order', () => {
  it("adds a guest's order to the account, with the account's name", async () => {
    const { uid, token } = await makeUser({ name: 'Vera Lynn', role: 'customer', drinkCount: 2 })
    const orderId = await addOrder({ customerName: 'vera', items: [{ price: 4 }, { price: 3 }] })

    const res = await call(claimOrder, { orderId }, { token })
    expect(res).toEqual({ status: 200, body: { claimed: true, drinks: 2 } })
    expect(await getData(`orders/${orderId}`)).toMatchObject({ user_id: uid, customerName: 'Vera Lynn' })
    expect((await getData(`users/${uid}`)).drinkCount).toBe(4)
  })

  it('counts orders for staff and admin accounts too', async () => {
    for (const role of ['employee', 'admin']) {
      const { uid, token } = await makeUser({ name: 'Staffer', role, drinkCount: 0 })
      const orderId = await addOrder()
      expect((await call(claimOrder, { orderId }, { token })).body).toEqual({ claimed: true, drinks: 1 })
      expect((await getData(`users/${uid}`)).drinkCount).toBe(1)
    }
  })

  it('keeps the typed name when the account has none', async () => {
    const { token } = await makeUser({ role: 'customer', drinkCount: 0 })
    const orderId = await addOrder({ customerName: 'Typed Name' })
    await call(claimOrder, { orderId }, { token })
    expect((await getData(`orders/${orderId}`)).customerName).toBe('Typed Name')
  })

  it('only counts an order once', async () => {
    const { uid, token } = await makeUser()
    const orderId = await addOrder()
    await call(claimOrder, { orderId }, { token })
    expect((await call(claimOrder, { orderId }, { token })).body).toEqual({ claimed: false, reason: 'already-yours' })
    expect((await getData(`users/${uid}`)).drinkCount).toBe(1)

    const other = await makeUser()
    expect(await call(claimOrder, { orderId }, { token: other.token })).toMatchObject({ status: 409, body: { code: 'order-taken' } })
  })

  it('refuses old, deleted, missing and malformed orders', async () => {
    const { token } = await makeUser()
    const old = await addOrder({ createdAt: Date.now() - 25 * 60 * 60 * 1000 })
    expect((await call(claimOrder, { orderId: old }, { token })).body.code).toBe('order-too-old')
    const deleted = await addOrder({ customerName: DELETED_NAME })
    expect((await call(claimOrder, { orderId: deleted }, { token })).body.code).toBe('order-taken')
    expect((await call(claimOrder, { orderId: 'nope' }, { token })).status).toBe(404)
    expect((await call(claimOrder, { orderId: '../users/x' }, { token })).status).toBe(400)
  })

  it('needs a signed-in account with a profile', async () => {
    const orderId = await addOrder()
    expect((await call(claimOrder, { orderId })).status).toBe(401)
    expect((await call(claimOrder, { orderId }, { token: 'not-a-token' })).status).toBe(401)
    const { token } = await makeUser(null)
    expect((await call(claimOrder, { orderId }, { token })).body.code).toBe('no-profile')
  })

  it('only accepts POST', async () => {
    expect((await call(claimOrder, {}, { method: 'GET' })).status).toBe(405)
  })
})

describe('POST /api/account/delete', () => {
  it("deletes a customer's account and anonymizes their orders", async () => {
    const { uid, token } = await makeUser({ name: 'Gone Soon', role: 'customer', drinkCount: 3 })
    const orderId = await addOrder({ user_id: uid, customerName: 'Gone Soon', notifySms: true })

    expect((await call(deleteAccount, {}, { token })).body).toEqual({ deleted: true, orders: 1 })
    expect(await getData(`users/${uid}`)).toBeUndefined()
    expect(await getData(`orders/${orderId}`)).toMatchObject({ customerName: DELETED_NAME, user_id: null, notifySms: false })
    await expect(adminAuth().getUser(uid)).rejects.toMatchObject({ code: 'auth/user-not-found' })
  })

  it("won't delete staff accounts", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const role of ['employee', 'admin']) {
      const { uid, token } = await makeUser({ name: 'Staff', role })
      expect(await call(deleteAccount, {}, { token })).toMatchObject({ status: 403, body: { code: 'staff-account' } })
      expect(await getData(`users/${uid}`)).toBeDefined()
    }
  })
})
