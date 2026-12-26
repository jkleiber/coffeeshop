// POST /api/push/subscribe { orderId, subscription } — saves where to send this
// order's "ready" notification. Like the order tracker, knowing the order id is
// enough. Kept in orderPush/{orderId}, which only the server can read.
import { FieldValue } from 'firebase-admin/firestore'
import { db } from '../_lib/firebaseAdmin.js'
import { handle, HttpError } from '../_lib/http.js'
import { pushConfigured, cleanSubscription } from '../_lib/push.js'

export const checkOrderId = (orderId) => {
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(orderId)) throw new HttpError(400, "That order id isn't valid.", 'invalid-argument')
  return orderId
}

export default handle(async (body) => {
  if (!pushConfigured()) throw new HttpError(503, 'Notifications are not set up on this site.', 'push-disabled')
  const orderId = checkOrderId(body.orderId)
  const subscription = cleanSubscription(body.subscription)

  const order = await db().collection('orders').doc(orderId).get()
  if (!order.exists) throw new HttpError(404, 'Order not found.', 'not-found')
  if (['Ready', 'Completed'].includes(order.data().status)) {
    throw new HttpError(409, 'Your order is already ready.', 'order-ready')
  }
  await db().collection('orderPush').doc(orderId).set({ subscription, createdAt: FieldValue.serverTimestamp() })
  return { subscribed: true }
})
