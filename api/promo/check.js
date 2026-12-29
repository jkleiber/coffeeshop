// POST /api/promo/check { code } — whether a promo code is the shop's current
// one, for the Apply button at checkout. Anyone can ask; customers can't read
// the code itself. The orders rule in firestore.rules checks it again.
import { db } from '../_lib/firebaseAdmin.js'
import { handle } from '../_lib/http.js'

const clean = (input) => String(input ?? '').trim().toUpperCase().replace(/\s+/g, '')

export default handle(async (body) => {
  const code = clean(body.code)
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) return { valid: false }
  const snap = await db().collection('settings').doc('promo').get()
  return snap.exists && snap.data().code === code ? { valid: true, code } : { valid: false }
})
