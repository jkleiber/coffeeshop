import { reactive, computed } from 'vue'
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'
import { readBrand, mergeBrand, BRAND_LIMITS } from '../shared/brand.js'

const fallback = readBrand(import.meta.env)
const brandRef = doc(db, 'settings', 'brand')

// Reactive, so the whole site updates as soon as an admin saves
export const brand = reactive({ ...fallback, loaded: false, saved: false })

let unsubscribe = null
export const listenToBrand = () => {
  if (unsubscribe) return
  unsubscribe = onSnapshot(brandRef, (snap) => {
    Object.assign(brand, mergeBrand(snap.data(), fallback), { loaded: true, saved: snap.exists() })
  }, (err) => {
    // e.g. rules not deployed yet: keep showing the fallback
    console.warn('Could not load brand settings:', err.code ?? err.message)
    brand.loaded = true
  })
}

export const saveBrand = async ({ name, operator, contact }) => {
  const fields = { name: name.trim(), operator: operator.trim(), contact: contact.trim() }
  if (!fields.name) throw new Error('The shop needs a name.')
  for (const [key, max] of Object.entries(BRAND_LIMITS)) {
    if (fields[key].length > max) throw new Error(`Keep the ${key} under ${max} characters.`)
  }
  await setDoc(brandRef, { ...fields, updatedAt: serverTimestamp() })
}

// "Privacy Policy | Brand", or just the brand for pages without a title
export const pageTitle = (page) => (page ? `${page} | ${brand.name}` : brand.name)

// A contact that looks like an email becomes a mailto: link
export const contactHref = computed(() => (brand.contact.includes('@') ? `mailto:${brand.contact}` : null))
