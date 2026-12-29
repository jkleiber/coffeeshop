import { describe, it, expect, beforeEach } from 'vitest'
import { resetEmulators, makeUser, call, addOrder, getData, adminAuth } from './helpers.js'
import renameUser from '../../api/admin/rename-user.js'
import setRole from '../../api/admin/set-role.js'
import deleteUser from '../../api/admin/delete-user.js'
import { DELETED_NAME } from '../../api/_lib/accounts.js'

let admin, staff, customer
beforeEach(async () => {
  await resetEmulators()
  admin = await makeUser({ name: 'Ada', role: 'admin' })
  staff = await makeUser({ name: 'Sam', role: 'employee' })
  customer = await makeUser({ name: 'Cal', role: 'customer', drinkCount: 1 })
})

describe('admin endpoints', () => {
  it('are only for admins', async () => {
    for (const handler of [renameUser, setRole, deleteUser]) {
      const body = { uid: customer.uid, name: 'X', role: 'admin' }
      expect((await call(handler, body)).status).toBe(401)
      expect((await call(handler, body, { token: customer.token })).status).toBe(403)
      expect((await call(handler, body, { token: staff.token })).status).toBe(403)
    }
    expect((await getData(`users/${customer.uid}`)).role).toBe('customer')
  })

  it('reject bad account ids', async () => {
    for (const handler of [renameUser, setRole, deleteUser]) {
      const res = await call(handler, { uid: '../settings/store', name: 'X', role: 'admin' }, { token: admin.token })
      expect(res).toMatchObject({ status: 400, body: { code: 'invalid-uid' } })
    }
  })
})

describe('POST /api/admin/rename-user', () => {
  it('renames the account and its orders that are not picked up yet', async () => {
    const open = await addOrder({ user_id: customer.uid, customerName: 'Cal', status: 'Ready' })
    const done = await addOrder({ user_id: customer.uid, customerName: 'Cal', status: 'Completed' })

    const res = await call(renameUser, { uid: customer.uid, name: '  Calvin   Coolidge ' }, { token: admin.token })
    expect(res.body).toEqual({ name: 'Calvin Coolidge', orders: 1 })
    expect((await getData(`users/${customer.uid}`)).name).toBe('Calvin Coolidge')
    expect((await getData(`orders/${open}`)).customerName).toBe('Calvin Coolidge')
    expect((await getData(`orders/${done}`)).customerName).toBe('Cal')
  })

  it('needs a name of up to 80 characters, on an account that exists', async () => {
    expect((await call(renameUser, { uid: customer.uid, name: ' ' }, { token: admin.token })).body.code).toBe('invalid-name')
    expect((await call(renameUser, { uid: customer.uid, name: 'x'.repeat(81) }, { token: admin.token })).body.code).toBe('invalid-name')
    expect((await call(renameUser, { uid: 'missing', name: 'X' }, { token: admin.token })).status).toBe(404)
  })
})

describe('POST /api/admin/set-role', () => {
  it('makes customers staff or admins, and back', async () => {
    for (const role of ['employee', 'admin', 'customer']) {
      expect((await call(setRole, { uid: customer.uid, role }, { token: admin.token })).body).toEqual({ role })
      expect((await getData(`users/${customer.uid}`)).role).toBe(role)
    }
  })

  it("won't change your own role or use unknown roles", async () => {
    expect((await call(setRole, { uid: admin.uid, role: 'customer' }, { token: admin.token })).body.code).toBe('self')
    expect((await call(setRole, { uid: customer.uid, role: 'owner' }, { token: admin.token })).body.code).toBe('invalid-role')
    expect((await call(setRole, { uid: 'missing', role: 'employee' }, { token: admin.token })).status).toBe(404)
  })

  it('takes access away from a demoted admin', async () => {
    const other = await makeUser({ name: 'Other Admin', role: 'admin' })
    await call(setRole, { uid: other.uid, role: 'customer' }, { token: admin.token })
    expect((await call(setRole, { uid: admin.uid, role: 'customer' }, { token: other.token })).status).toBe(403)
  })
})

describe('POST /api/admin/delete-user', () => {
  it('deletes customer and staff accounts and anonymizes their orders', async () => {
    const orderId = await addOrder({ user_id: customer.uid, customerName: 'Cal' })
    expect((await call(deleteUser, { uid: customer.uid }, { token: admin.token })).body).toEqual({ deleted: true, orders: 1 })
    expect(await getData(`users/${customer.uid}`)).toBeUndefined()
    expect(await getData(`orders/${orderId}`)).toMatchObject({ customerName: DELETED_NAME, user_id: null })
    await expect(adminAuth().getUser(customer.uid)).rejects.toMatchObject({ code: 'auth/user-not-found' })

    expect((await call(deleteUser, { uid: staff.uid }, { token: admin.token })).body.deleted).toBe(true)
  })

  it("won't delete yourself, other admins or missing accounts", async () => {
    const other = await makeUser({ name: 'Other Admin', role: 'admin' })
    expect((await call(deleteUser, { uid: admin.uid }, { token: admin.token })).body.code).toBe('self')
    expect((await call(deleteUser, { uid: other.uid }, { token: admin.token })).body.code).toBe('admin-account')
    expect((await call(deleteUser, { uid: 'missing' }, { token: admin.token })).status).toBe(404)
    expect(await getData(`users/${other.uid}`)).toBeDefined()
  })
})
