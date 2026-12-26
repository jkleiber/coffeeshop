// The café's name and details. Each deployment sets these with environment
// variables (see "Make it yours" in the README); the site, the API and the
// page title all read them through here so they never disagree.
//
//   VITE_BRAND_NAME      Shown everywhere: nav, page titles, texts, legal pages
//   VITE_BRAND_OPERATOR  Optional legal entity that runs it, e.g. a church
//   VITE_BRAND_CONTACT   Optional email or phone for questions and HELP
export const DEFAULT_BRAND_NAME = 'Coffee Shop'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export const readBrand = (env = {}) => ({
  name: clean(env.VITE_BRAND_NAME) || DEFAULT_BRAND_NAME,
  operator: clean(env.VITE_BRAND_OPERATOR),
  contact: clean(env.VITE_BRAND_CONTACT),
})
