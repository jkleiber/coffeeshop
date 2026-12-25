// Drink options ("modifiers") are configured by admins and stored in the
// Firestore doc settings/modifiers as { groups: [...] }. Each group is:
//   { key, label, choices: ['Oat Milk', ...], allowNone }
// - key: stable id, referenced by each drink's `modifiers` array and used as
//   the field name in an order item's `customizations`
// - allowNone: customers may skip it ("No Whipped Cream"); the default choice
// The groups below are only the fallback until that doc exists.
export const DEFAULT_MODIFIER_GROUPS = [
  { key: 'milk', label: 'Milk', choices: ['Cow Milk', 'Oat Milk'], allowNone: false },
  { key: 'syrup', label: 'Syrup', choices: ['Vanilla'], allowNone: true },
]

export const NONE = 'none'

// Temperatures a drink can be served at (each drink's `temps` lists a non-empty subset)
export const TEMPS = [
  { value: 'hot', label: 'Hot' },
  { value: 'iced', label: 'Iced' },
]
export const ALL_TEMPS = TEMPS.map(t => t.value)

// Sweetness only applies to the syrup group
export const SYRUP_KEY = 'syrup'

// Choices shown to a customer for a group; the first one is the default
export const groupOptions = (group) => [
  ...(group.allowNone ? [{ value: NONE, label: 'No ' + group.label }] : []),
  ...group.choices.map(c => ({ value: c, label: c })),
]

// Short text for a chosen option, or '' when nothing worth showing was chosen
export const describeModifier = (value) => (!value || value === NONE ? '' : value)

// A key for a new group, from its label, that doesn't clash with existing keys
export const makeGroupKey = (label, existingKeys) => {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'option'
  let key = base
  for (let n = 2; existingKeys.includes(key) || ['temp', 'sweetness'].includes(key); n++) key = `${base}-${n}`
  return key
}
