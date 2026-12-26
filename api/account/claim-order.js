// POST /api/account/claim-order { orderId } — a guest who just placed an order
// and then makes an account (or signs in) on the same device gets that order
// counted: it's linked to their account and its drinks go on their punch card.
//
// Only a recent guest order with no account yet can be claimed, and only once.
// Knowing the order id is the proof, as with the tracker: it lives on the
// device that placed it. Matching older orders by name is a separate decision.
import { FieldValue } from 'firebase-admin/firestore'
import { db } from '../_lib/firebaseAdmin.js'
import { handle, getCaller, HttpError } from '../_lib/http.js'
import { DELETED_NAME } from './delete.js'

const CLAIM_WINDOW_MS = 24 * 60 * 60 * 1000

export default handle(async (body, req) => {
  const { uid } = await getCaller(req)
  const orderId = body.orderId
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(orderId)) {
    throw new HttpError(400, "That order id isn't valid.", 'invalid-argument')
  }

  const orderRef = db().collection('orders').doc(orderId)
  const userRef = db().collection('users').doc(uid)
  return db().runTransaction(async (tx) => {
    const [orderSnap, userSnap] = await Promise.all([tx.get(orderRef), tx.get(userRef)])
    if (!orderSnap.exists) throw new HttpError(404, 'Order not found.', 'not-found')
    if (!userSnap.exists) throw new HttpError(409, 'Finish creating your account first.', 'no-profile')
    const order = orderSnap.data()
    if (order.user_id === uid) return { claimed: false, reason: 'already-yours' }
    if (order.user_id) throw new HttpError(409, 'That order belongs to another account.', 'order-taken')
    if (order.customerName === DELETED_NAME || order.claimedAt) throw new HttpError(409, "That order can't be added.", 'order-taken')
    if (!(Date.now() - Number(order.createdAt) < CLAIM_WINDOW_MS)) {
      throw new HttpError(409, 'Only orders from the last day can be added.', 'order-too-old')
    }

    const drinks = Array.isArray(order.items) ? order.items.length : 0
    // The order now shows the account's name (tracker, cashier, kitchen, ready
    // message) in place of the one typed at checkout, if the account has one
    const accountName = typeof userSnap.data().name === 'string' ? userSnap.data().name.trim().slice(0, 80) : ''
    tx.update(orderRef, {
      user_id: uid,
      claimedAt: FieldValue.serverTimestamp(),
      ...(accountName && { customerName: accountName }),
    })
    tx.update(userRef, { drinkCount: FieldValue.increment(drinks) })
    return { claimed: true, drinks }
  })
})
