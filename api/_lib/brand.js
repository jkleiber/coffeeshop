import { readBrand } from '../../shared/brand.js'

// Same VITE_BRAND_* variables the site is built with (Vercel gives functions every variable)
export const brand = () => readBrand(process.env)
