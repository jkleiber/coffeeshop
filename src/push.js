// "Notify me when it's ready": browser push notifications for one order.
import { ref } from 'vue'
import { callApi } from './api'

const PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY

// The site has keys and this browser can do it. iPhone Safari only can for
// sites added to the Home Screen; there it's false and the option is hidden.
export const pushSupported = !!PUBLIC_KEY && typeof window !== 'undefined'
  && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// 'default' (not asked yet), 'granted' or 'denied'
export const pushPermission = ref(pushSupported ? Notification.permission : 'denied')

// Orders this device asked to be notified about
const STORAGE_KEY = 'pushOrderIds'
const saved = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [] } catch { return [] } }
export const pushOrderIds = ref(saved())
const remember = (ids) => { pushOrderIds.value = ids.slice(-10); localStorage.setItem(STORAGE_KEY, JSON.stringify(pushOrderIds.value)) }

const keyBytes = (base64url) => {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

const registration = () => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)

// Asks permission if needed, subscribes this browser, and tells the server
export const enablePush = async (orderId) => {
  if (!pushSupported) throw new Error("This browser can't show notifications from websites.")
  const permission = await Notification.requestPermission()
  pushPermission.value = permission
  if (permission !== 'granted') {
    throw Object.assign(new Error('Notifications are blocked for this site. Allow them in your browser settings to turn this on.'), { code: 'push-denied' })
  }
  const reg = await registration()
  const subscription = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }))
  await callApi('push/subscribe', { orderId, subscription: subscription.toJSON() })
  remember([...pushOrderIds.value.filter((id) => id !== orderId), orderId])
}

export const disablePush = async (orderId) => {
  await callApi('push/unsubscribe', { orderId })
  remember(pushOrderIds.value.filter((id) => id !== orderId))
}
