// Calls the /api functions directly, the way Vercel does, against the emulators
import { db, adminAuth } from '../../api/_lib/firebaseAdmin.js'

const PROJECT = 'demo-coffeeshop'
const firestoreHost = () => process.env.FIRESTORE_EMULATOR_HOST
const authHost = () => process.env.FIREBASE_AUTH_EMULATOR_HOST

if (!firestoreHost() || !authHost() || !/^(127\.0\.0\.1|localhost)/.test(firestoreHost())) {
  throw new Error('API tests only run against the local Firebase emulators')
}

export { db, adminAuth }

// Wipes every document and account in the emulators
export const resetEmulators = async () => {
  await fetch(`http://${firestoreHost()}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
  await fetch(`http://${authHost()}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' })
}

// Makes an account with a users doc and returns its uid and ID token.
// Pass profile: null for an account that hasn't finished signing up.
let n = 0
export const makeUser = async (profile = { role: 'customer', drinkCount: 0 }) => {
  n += 1
  const res = await fetch(`http://${authHost()}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `user${n}-${Date.now()}@example.com`, password: 'password123', returnSecureToken: true }),
  })
  const { localId: uid, idToken: token } = await res.json()
  if (profile) await db().collection('users').doc(uid).set(profile)
  return { uid, token }
}

// Runs an API handler with a JSON body (and the caller's ID token) and
// returns { status, body }
export const call = async (handler, body = {}, { token, method = 'POST' } = {}) => {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this },
    json(data) { this.body = data; return this },
  }
  await handler({ method, headers: token ? { authorization: `Bearer ${token}` } : {}, body }, res)
  return { status: res.statusCode, body: res.body }
}

export const addOrder = async (data = {}) => {
  const ref = await db().collection('orders').add({
    customerName: 'Guest', user_id: null, status: 'Received', isPaid: false,
    items: [{ name: 'Latte', basePrice: 4, price: 4 }], price: 4, paymentMethod: 'cash',
    notifySms: false, createdAt: Date.now(), ...data,
  })
  return ref.id
}

export const getData = async (path) => (await db().doc(path).get()).data()
