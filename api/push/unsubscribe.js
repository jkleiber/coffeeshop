// POST /api/push/unsubscribe { orderId } — stops this order's notification
import { db } from '../_lib/firebaseAdmin.js'
import { handle } from '../_lib/http.js'
import { checkOrderId } from './subscribe.js'

export default handle(async (body) => {
  await db().collection('orderPush').doc(checkOrderId(body.orderId)).delete()
  return { subscribed: false }
})
