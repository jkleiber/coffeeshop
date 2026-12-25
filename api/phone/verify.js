// POST /api/phone/verify { phone, code, name?, link? }
//
// Sign-in (default): returns { customToken } for the Firebase user that owns
// this number, creating a phone-only guest (with its own punch card) if the
// number is new. A new guest needs a name.
//
// Link (link: true, with the signed-in account's ID token): attaches the number
// to that account. If the number belongs to a guest, the guest's orders and
// drink count move into the account and the guest is deleted.
import { FieldValue } from 'firebase-admin/firestore'
import { adminAuth, db } from '../_lib/firebaseAdmin.js'
import { handle, getCaller, getUserDoc, HttpError } from '../_lib/http.js'
import { requirePhoneSignIn } from '../_lib/features.js'
import { normalizePhone } from '../_lib/phone.js'
import { checkCode } from '../_lib/sms.js'

const findUidByPhone = async (phone) => {
  try {
    return (await adminAuth().getUserByPhoneNumber(phone)).uid
  } catch (err) {
    if (err.code === 'auth/user-not-found') return null
    throw err
  }
}

const signIn = async (phone, name) => {
  let uid = await findUidByPhone(phone)
  let isNew = false
  if (uid) {
    const userRef = db().collection('users').doc(uid)
    const user = await getUserDoc(uid)
    if (!user) {
      if (!name) throw new HttpError(400, 'What name should we put on your orders?', 'name-required')
      await userRef.set({ name, role: 'customer', guest: true, phoneNumber: phone, drinkCount: 0, createdAt: new Date() })
    } else if (!user.name && name) {
      await userRef.update({ name })
    }
  } else {
    if (!name) throw new HttpError(400, 'What name should we put on your orders?', 'name-required')
    uid = (await adminAuth().createUser({ phoneNumber: phone })).uid
    await db().collection('users').doc(uid).set({
      name, role: 'customer', guest: true, phoneNumber: phone, drinkCount: 0, createdAt: new Date(),
    })
    isNew = true
  }
  return { customToken: await adminAuth().createCustomToken(uid), isNew }
}

// Moves a guest's orders and drink count into an account, then deletes the guest
const mergeGuestInto = async (guestUid, accountUid) => {
  const guest = await getUserDoc(guestUid)
  const orders = await db().collection('orders').where('user_id', '==', guestUid).get()
  for (let i = 0; i < orders.docs.length; i += 400) {
    const batch = db().batch()
    orders.docs.slice(i, i + 400).forEach(d => batch.update(d.ref, { user_id: accountUid }))
    await batch.commit()
  }
  const drinks = guest?.drinkCount ?? 0
  await db().collection('users').doc(accountUid).update({ drinkCount: FieldValue.increment(drinks) })
  await db().collection('users').doc(guestUid).delete()
  await adminAuth().deleteUser(guestUid) // frees the number for the account
  return { orders: orders.size, drinks }
}

const link = async (phone, caller) => {
  const account = await getUserDoc(caller.uid)
  if (!account) throw new HttpError(400, 'Finish creating your account first.', 'no-account')
  if (account.guest) throw new HttpError(400, 'Create an account to change your phone number.', 'guest')

  const ownerUid = await findUidByPhone(phone)
  let merged = null
  if (ownerUid && ownerUid !== caller.uid) {
    const owner = await getUserDoc(ownerUid)
    if (owner && !owner.guest) {
      throw new HttpError(409, 'That number is already on another account.', 'phone-in-use')
    }
    merged = await mergeGuestInto(ownerUid, caller.uid)
  }
  await adminAuth().updateUser(caller.uid, { phoneNumber: phone })
  await db().collection('users').doc(caller.uid).update({ phoneNumber: phone })
  return { linked: true, phone, merged }
}

export default handle(async (body, req) => {
  await requirePhoneSignIn()
  const phone = normalizePhone(body.phone)
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : ''
  if (!(await checkCode(phone, body.code))) {
    throw new HttpError(400, "That code isn't right, or it expired. Try again or send a new code.", 'invalid-code')
  }
  if (body.link) return link(phone, await getCaller(req))
  return signIn(phone, name)
})
