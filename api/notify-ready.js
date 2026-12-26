// POST /api/notify-ready { orderId } — staff only, when an order is marked Ready.
// Sends the customer a push notification if they turned them on for this order,
// and a text if they asked for one. Each goes out at most once per order.
import { FieldValue } from 'firebase-admin/firestore'
import { db } from './_lib/firebaseAdmin.js'
import { handle, requireEmployee, getUserDoc, HttpError } from './_lib/http.js'
import { sendText } from './_lib/sms.js'
import { pushConfigured, sendPush } from './_lib/push.js'
import { getFeatures } from './_lib/features.js'
import { getBrand } from './_lib/brand.js'

const firstNameOf = (order, user) => (order.customerName || user?.name || '').split(' ')[0]

// Never throws: a failed notification shouldn't stop the text
const pushCustomer = async (orderId, order, brandName) => {
  if (!pushConfigured()) return { sent: false, reason: 'disabled' }
  const ref = db().collection('orderPush').doc(orderId)
  // Take the subscription in one step so two staff devices can't both send it
  const subscription = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return null
    tx.delete(ref)
    return snap.data().subscription
  })
  if (!subscription) return { sent: false, reason: 'not-requested' }

  const firstName = firstNameOf(order)
  try {
    const result = await sendPush(subscription, {
      title: `${brandName}: your order is ready`,
      body: `${firstName ? `Hi ${firstName}! ` : ''}Pick it up at the counter.`,
      tag: `order-${orderId}`,
      url: '/',
    })
    return result === 'sent' ? { sent: true } : { sent: false, reason: 'unsubscribed' }
  } catch (err) {
    console.error('Ready notification failed:', err.statusCode ?? '', err.body ?? err.message)
    return { sent: false, reason: 'push-failed' }
  }
}

const textCustomer = async (orderRef, brandName) => {
  if (!(await getFeatures()).readyTexts) return { sent: false, reason: 'disabled' }
  // Claim the text first so two staff devices can't both send it
  const order = await db().runTransaction(async (tx) => {
    const data = (await tx.get(orderRef)).data()
    if (data.notifySms && !data.readyNotifiedAt && data.user_id) {
      tx.update(orderRef, { readyNotifiedAt: FieldValue.serverTimestamp() })
    }
    return data
  })
  if (!order.notifySms) return { sent: false, reason: 'not-requested' }
  if (order.readyNotifiedAt) return { sent: false, reason: 'already-sent' }
  if (!order.user_id) return { sent: false, reason: 'no-phone' }

  // The number lives only on the customer's profile, never on the order
  const user = await getUserDoc(order.user_id)
  if (!user?.phoneNumber) {
    await orderRef.update({ readyNotifiedAt: FieldValue.delete() })
    return { sent: false, reason: 'no-phone' }
  }

  const firstName = firstNameOf(order, user)
  try {
    // Wording matches the samples in the A2P campaign registration: brand name first, opt-out last
    await sendText(user.phoneNumber, `${brandName}: ${firstName ? `Hi ${firstName}! ` : ''}Your order is ready at the counter. Reply STOP to opt out.`)
  } catch (err) {
    await orderRef.update({ readyNotifiedAt: FieldValue.delete() }) // allow a retry
    console.error('Ready text failed:', err)
    throw new HttpError(502, "Couldn't send the text message.", 'sms-failed')
  }
  return { sent: true }
}

export default handle(async (body, req) => {
  await requireEmployee(req)
  if (typeof body.orderId !== 'string' || !body.orderId) throw new HttpError(400, 'Missing orderId.', 'invalid-argument')

  const orderRef = db().collection('orders').doc(body.orderId)
  const snap = await orderRef.get()
  if (!snap.exists) throw new HttpError(404, 'Order not found.', 'not-found')
  const brandName = (await getBrand()).name

  const push = await pushCustomer(snap.id, snap.data(), brandName)
  let text
  try {
    text = await textCustomer(orderRef, brandName)
  } catch (err) {
    if (err.code !== 'sms-failed') throw err
    text = { sent: false, reason: 'sms-failed' } // still report the notification
  }
  return { sent: text.sent, reason: text.reason, pushed: push.sent, pushReason: push.reason }
})
