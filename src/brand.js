import { readBrand } from '../shared/brand.js'

export const brand = readBrand(import.meta.env)

// "Privacy Policy | Brand", or just the brand for pages without a title
export const pageTitle = (page) => (page ? `${page} | ${brand.name}` : brand.name)

// A contact that looks like an email becomes a mailto: link
export const contactHref = brand.contact.includes('@') ? `mailto:${brand.contact}` : null
