import { defineStore } from 'pinia'
import { ref } from 'vue'

// Small app-wide toast queue. Call useToastStore().error(...) from anywhere.
export const useToastStore = defineStore('toast', () => {
  const toasts = ref([])
  let nextId = 0

  const dismiss = (id) => {
    toasts.value = toasts.value.filter(t => t.id !== id)
  }

  const show = (message, { type = 'info', detail = '', timeout = 6000 } = {}) => {
    const id = ++nextId
    toasts.value.push({ id, message, type, detail })
    if (timeout) setTimeout(() => dismiss(id), timeout)
    return id
  }

  // Errors stay up longer so there's time to read (or copy) the detail
  const error = (message, detail = '') => show(message, { type: 'error', detail, timeout: 12000 })
  const success = (message) => show(message, { type: 'success' })

  return { toasts, show, error, success, dismiss }
})

// Friendly text for common Firebase errors; the raw code is shown as detail.
const FIREBASE_MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'No account with that email.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/too-many-requests': 'Too many attempts. Wait a bit and try again.',
  'auth/network-request-failed': 'Could not reach Firebase. Check the network connection.',
  'auth/unauthorized-domain': 'This site address is not allowed to sign in. Add it under Authentication → Settings → Authorized domains in the Firebase console.',
  'auth/email-already-in-use': 'An account with that email already exists.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/expired-action-code': 'This reset link expired. Request a new one.',
  'auth/invalid-action-code': 'This reset link is not valid or was already used. Request a new one.',
  'auth/missing-email': 'Enter your email address.',
  'permission-denied': 'Firebase refused this request (security rules).',
}

export const describeError = (err) => {
  const code = err?.code ?? ''
  const isApiKeyBlock = code.startsWith('auth/requests-from-referer') || code === 'auth/api-key-not-valid'
  const message = FIREBASE_MESSAGES[code]
    ?? (isApiKeyBlock ? 'The Firebase API key does not allow requests from this site address.' : 'Something went wrong.')
  const detail = [code, err?.message].filter(Boolean).join(' — ')
  return { message, detail }
}
