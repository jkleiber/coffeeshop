// Firebase Admin SDK, shared by the API functions. Admin access bypasses the
// Firestore security rules, so every function checks the caller itself.
//
// Set up on first use, not at import, so a missing or broken key comes back as
// a readable error (see handle() in http.js) instead of crashing the function.
import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

export class ConfigError extends Error {}

const readServiceAccount = () => {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim()
  if (!raw) throw new ConfigError('FIREBASE_SERVICE_ACCOUNT is not set on this deployment')
  let key
  try {
    key = JSON.parse(raw)
  } catch {
    throw new ConfigError('FIREBASE_SERVICE_ACCOUNT is not valid JSON: paste the whole key file, braces included')
  }
  if (!key.private_key || !key.client_email || !key.project_id) {
    throw new ConfigError('FIREBASE_SERVICE_ACCOUNT is missing private_key, client_email or project_id')
  }
  return key
}

let app = null
const getApp = () => {
  if (app) return app
  if (getApps().length) return (app = getApps()[0])
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    // Local emulators need no credentials (see npm run dev:api)
    return (app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-coffeeshop' }))
  }
  try {
    return (app = initializeApp({ credential: cert(readServiceAccount()) }))
  } catch (err) {
    if (err instanceof ConfigError) throw err
    throw new ConfigError(`FIREBASE_SERVICE_ACCOUNT was rejected by firebase-admin: ${err.message}`)
  }
}

export const adminAuth = () => getAuth(getApp())
export const db = () => getFirestore(getApp())
