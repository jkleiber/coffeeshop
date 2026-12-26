import { db } from './firebaseAdmin.js'
import { readBrand, mergeBrand } from '../../shared/brand.js'

// The admin-saved settings/brand doc, falling back to the VITE_BRAND_* variables
export const getBrand = async () => {
  const snap = await db().collection('settings').doc('brand').get()
  return mergeBrand(snap.data(), readBrand(process.env))
}
