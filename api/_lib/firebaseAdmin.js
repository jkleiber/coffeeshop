// Firebase Admin SDK, shared by the API functions. Admin access bypasses the
// Firestore security rules, so every function checks the caller itself.
import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const usingEmulators = !!process.env.FIRESTORE_EMULATOR_HOST

const init = () => {
  if (getApps().length) return getApps()[0]
  if (usingEmulators) {
    // Local emulators need no credentials (see npm run dev:api)
    return initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-coffeeshop' })
  }
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set')
  return initializeApp({ credential: cert(JSON.parse(raw)) })
}

const app = init()
export const adminAuth = getAuth(app)
export const db = getFirestore(app)
