// POST /api/admin/rename-user { uid, name } — admins only. Changes an account's
// name, and the name on its orders that aren't picked up yet, so the tracker,
// cashier, kitchen and ready message show it.
import { db } from '../_lib/firebaseAdmin.js'
import { handle, requireAdmin, HttpError } from '../_lib/http.js'
import { NAME_MAX } from '../_lib/accounts.js'

export const checkUid = (uid) => {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    throw new HttpError(400, "That account id isn't valid.", 'invalid-uid')
  }
  return uid
}

export default handle(async (body, req) => {
  await requireAdmin(req)
  const uid = checkUid(body.uid)
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
  if (!name) throw new HttpError(400, 'Enter a name.', 'invalid-name')
  if (name.length > NAME_MAX) throw new HttpError(400, `Names can be up to ${NAME_MAX} characters.`, 'invalid-name')

  const userRef = db().collection('users').doc(uid)
  const open = await db().collection('orders').where('user_id', '==', uid)
    .where('status', 'in', ['Received', 'Preparing', 'Ready']).get()
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(userRef)
    if (!snap.exists) throw new HttpError(404, 'That account no longer exists.', 'not-found')
    tx.update(userRef, { name })
    for (const doc of open.docs) tx.update(doc.ref, { customerName: name })
  })
  return { name, orders: open.size }
})
