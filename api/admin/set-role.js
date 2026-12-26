// POST /api/admin/set-role { uid, role } — admins only. Makes an account a
// customer, staff member (employee) or admin. Admins can't change their own
// role, so the shop always keeps at least one admin.
import { db } from '../_lib/firebaseAdmin.js'
import { handle, requireAdmin, HttpError } from '../_lib/http.js'
import { checkUid } from './rename-user.js'

export const ROLES = ['customer', 'employee', 'admin']

export default handle(async (body, req) => {
  const caller = await requireAdmin(req)
  const uid = checkUid(body.uid)
  if (!ROLES.includes(body.role)) throw new HttpError(400, 'Choose customer, staff or admin.', 'invalid-role')
  if (uid === caller.uid) throw new HttpError(403, "You can't change your own role.", 'self')

  const userRef = db().collection('users').doc(uid)
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(userRef)
    if (!snap.exists) throw new HttpError(404, 'That account no longer exists.', 'not-found')
    tx.update(userRef, { role: body.role })
  })
  return { role: body.role }
})
