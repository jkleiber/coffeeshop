// POST /api/notify-ready { orderId } — staff only. Texts the customer that
// their order is ready, if they asked for a text. Sends at most once per order.
import { FieldValue } from 'firebase-admin/firestore'
import { db } from './_lib/firebaseAdmin.js'
import { handle, requireEmployee, getUserDoc, HttpError } from './_lib/http.js'
import { sendText } from './_lib/sms.js'
import { getFeatures } from './_lib/features.js'
import { getBrand } from './_lib/brand.js'

export default handle(async (body, req) => {
  await requireEmployee(req)
  if (typeof body.orderId !== 'string' || !body.orderId) throw new HttpError(400, 'Missing orderId.', 'invalid-argument')
  if (!(await getFeatures()).readyTexts) return { sent: false, reason: 'disabled' }

  const orderRef = db().collection('orders').doc(body.orderId)
  // Claim the notification first so two staff devices can't both send it
  const order = await db().runTransaction(async (tx) => {
    const snap = await tx.get(orderRef)
    if (!snap.exists) throw new HttpError(404, 'Order not found.', 'not-found')
    const data = snap.data()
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

  const firstName = (order.customerName || user.name || '').split(' ')[0]
  try {
    // Wording matches the samples in the A2P campaign registration: brand name first, opt-out last
    await sendText(user.phoneNumber, `${(await getBrand()).name}: ${firstName ? `Hi ${firstName}! ` : ''}Your order is ready at the counter. Reply STOP to opt out.`)
  } catch (err) {
    await orderRef.update({ readyNotifiedAt: FieldValue.delete() }) // allow a retry
    console.error('Ready text failed:', err)
    throw new HttpError(502, "Couldn't send the text message.", 'sms-failed')
  }
  return { sent: true }
})
