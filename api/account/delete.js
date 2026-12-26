// POST /api/account/delete — deletes the signed-in customer's account.
//
// Removes the user doc (name, email, phone number, loyalty count) and the
// Firebase Auth user. Their orders stay for the shop's records but lose the
// name and the link to the account, and won't send a ready text. Staff
// accounts can't be deleted this way, so the shop can't lock itself out.
import { adminAuth, db } from '../_lib/firebaseAdmin.js'
import { handle, getCaller, getUserDoc, HttpError } from '../_lib/http.js'

export const DELETED_NAME = 'Deleted customer'

export default handle(async (body, req) => {
  const { uid } = await getCaller(req)
  const user = await getUserDoc(uid)
  if (user && ['employee', 'admin'].includes(user.role)) {
    throw new HttpError(403, 'Staff accounts can only be removed by the shop owner.', 'staff-account')
  }

  // Orders first, so a failure part way leaves an account that can try again
  const orders = await db().collection('orders').where('user_id', '==', uid).get()
  for (let i = 0; i < orders.docs.length; i += 250) {
    const batch = db().batch()
    for (const doc of orders.docs.slice(i, i + 250)) { // two writes each, 500 per batch
      batch.update(doc.ref, { customerName: DELETED_NAME, user_id: null, notifySms: false })
      batch.delete(db().collection('orderPush').doc(doc.id)) // and any pending notification
    }
    await batch.commit()
  }

  await db().collection('users').doc(uid).delete()
  try {
    await adminAuth().deleteUser(uid)
  } catch (err) {
    if (err.code !== 'auth/user-not-found') throw err
  }
  return { deleted: true, orders: orders.size }
})
