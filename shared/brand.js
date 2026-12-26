// The café's name and details. Admins set them on the Settings page, which
// saves Firestore settings/brand; the site and the API read that doc through
// here so they never disagree.
//
// The VITE_BRAND_* variables are only the fallback: they're used until the doc
// is saved, and for index.html's <title> (link previews don't run the app).
//
//   name      Shown everywhere: nav, page titles, texts, legal pages
//   operator  Optional legal entity that runs it, e.g. a church
//   contact   Optional email or phone for questions and HELP
export const DEFAULT_BRAND_NAME = 'Coffee Shop'
export const BRAND_LIMITS = { name: 60, operator: 100, contact: 100 }

const clean = (value) => (typeof value === 'string' ? value.trim() : '')

// From environment variables (process.env, import.meta.env or Vite's loadEnv)
export const readBrand = (env = {}) => ({
  name: clean(env.VITE_BRAND_NAME) || DEFAULT_BRAND_NAME,
  operator: clean(env.VITE_BRAND_OPERATOR),
  contact: clean(env.VITE_BRAND_CONTACT),
})

// A saved settings/brand doc wins over the fallback, including a cleared
// operator or contact; a missing doc means the fallback as is
export const mergeBrand = (saved, fallback) => {
  if (!saved) return { ...fallback }
  return {
    name: clean(saved.name) || fallback.name,
    operator: clean(saved.operator),
    contact: clean(saved.contact),
  }
}
