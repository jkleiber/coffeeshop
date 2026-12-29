// GET /api/health — reports whether the server pieces load and which settings
// are present (yes/no only, never values). Imports everything dynamically so a
// failure is reported here instead of crashing this function too.
const settings = [
  'FIREBASE_SERVICE_ACCOUNT', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN',
  'TWILIO_VERIFY_SERVICE_SID', 'TWILIO_FROM', 'SMS_DEV_MODE',
  'VITE_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT',
]
const modules = {
  'firebase-admin': () => import('firebase-admin/app'),
  twilio: () => import('twilio'),
  'web-push': () => import('web-push'),
  firebaseAdmin: () => import('./_lib/firebaseAdmin.js'),
  sms: () => import('./_lib/sms.js'),
  push: () => import('./_lib/push.js'),
  brand: () => import('./_lib/brand.js'),
  'phone/start': () => import('./phone/start.js'),
  'phone/verify': () => import('./phone/verify.js'),
  'notify-ready': () => import('./notify-ready.js'),
  'account/delete': () => import('./account/delete.js'),
  'account/claim-order': () => import('./account/claim-order.js'),
  'admin/rename-user': () => import('./admin/rename-user.js'),
  'admin/delete-user': () => import('./admin/delete-user.js'),
  'admin/set-role': () => import('./admin/set-role.js'),
  'promo/check': () => import('./promo/check.js'),
  'push/subscribe': () => import('./push/subscribe.js'),
  'push/unsubscribe': () => import('./push/unsubscribe.js'),
}

export default async function health(req, res) {
  const loaded = {}
  for (const [name, load] of Object.entries(modules)) {
    try {
      await load()
      loaded[name] = 'ok'
    } catch (err) {
      loaded[name] = `${err.code ? err.code + ': ' : ''}${err.message}`.slice(0, 300)
    }
  }
  let firebase = 'not checked'
  if (loaded.firebaseAdmin === 'ok') {
    try {
      const { db } = await import('./_lib/firebaseAdmin.js')
      await db().collection('settings').doc('store').get()
      firebase = 'ok'
    } catch (err) {
      firebase = err.message.slice(0, 300)
    }
  }
  let brandName = null
  if (loaded.brand === 'ok' && firebase === 'ok') {
    try {
      brandName = (await (await import('./_lib/brand.js')).getBrand()).name
    } catch (err) {
      brandName = 'error: ' + err.message.slice(0, 200)
    }
  }
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({
    node: process.version,
    modules: loaded,
    firebase,
    brand: brandName, // public anyway: it's on every page
    settings: Object.fromEntries(settings.map((k) => [k, !!process.env[k]])),
  })
}
