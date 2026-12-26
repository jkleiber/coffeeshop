// Web Push (the browser's own notifications), sent with the site's VAPID keys.
// Works in Chrome, Edge, Firefox and Safari on Mac; on iPhone only for sites
// added to the Home Screen. Free, and needs no carrier approval.
import { sendNotification, setVapidDetails } from 'web-push'
import { ConfigError } from './firebaseAdmin.js'
import { HttpError } from './http.js'

// The public key is also built into the site, so it shares the VITE_ name
export const pushConfigured = () => !!(process.env.VITE_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)

let configured = false
const setup = () => {
  if (configured) return
  if (!pushConfigured()) throw new ConfigError('VITE_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are needed for push notifications.')
  // Push services want a way to reach the sender: a mailto: or the site's URL
  const subject = process.env.VAPID_SUBJECT
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
  if (!subject) throw new ConfigError('VAPID_SUBJECT is needed for push notifications (a mailto: address or the site URL).')
  try {
    setVapidDetails(subject, process.env.VITE_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)
  } catch (err) {
    throw new ConfigError(`The VAPID settings are invalid: ${err.message}`)
  }
  configured = true
}

// Only the browsers' push services: the server posts to this URL, so it can't
// be pointed anywhere else
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, // Chrome, Edge (Chromium), Android
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox
  /(^|\.)notify\.windows\.com$/, // Edge on Windows (legacy)
  /(^|\.)push\.apple\.com$/, // Safari
]
// Local testing with the emulators may use a stand-in push service on this machine
const allowLocalEndpoint = () => !!process.env.FIRESTORE_EMULATOR_HOST && !process.env.VERCEL && process.env.PUSH_ALLOW_LOCAL === 'true'

const base64url = /^[A-Za-z0-9_-]+=*$/
export const cleanSubscription = (sub) => {
  const bad = () => new HttpError(400, "That browser's notification details aren't valid.", 'invalid-subscription')
  if (!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string' || sub.endpoint.length > 1000) throw bad()
  let url
  try { url = new URL(sub.endpoint) } catch { throw bad() }
  const local = allowLocalEndpoint() && ['127.0.0.1', 'localhost'].includes(url.hostname)
  if (url.protocol !== 'https:' || !(local || PUSH_HOSTS.some((re) => re.test(url.hostname)))) throw bad()
  const { p256dh, auth } = sub.keys ?? {}
  for (const key of [p256dh, auth]) {
    if (typeof key !== 'string' || key.length < 8 || key.length > 200 || !base64url.test(key)) throw bad()
  }
  return { endpoint: sub.endpoint, keys: { p256dh, auth } }
}

// Sends one notification. Returns 'sent', or 'gone' if the browser unsubscribed.
export const sendPush = async (subscription, payload) => {
  setup()
  try {
    await sendNotification(subscription, JSON.stringify(payload), { TTL: 60 * 60, urgency: 'high' })
    return 'sent'
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return 'gone'
    throw err
  }
}
