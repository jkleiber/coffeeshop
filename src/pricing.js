// Prices an order's drinks, and why any are free:
//   reward: the punch card (buy 5, the 6th is free), for signed-in customers
//   promo:  the shop's promo code makes the priciest remaining drink free
//   comp:   staff marked it free on the Cashier page (set after ordering)
export const REWARD_EVERY = 6
export const FREE_REASONS = { reward: 'Reward', promo: 'Promo', comp: 'On the house' }

export const roundCents = (n) => Math.round((Number(n) || 0) * 100) / 100

// drinkCount: the customer's drinks so far, or null for a guest (no punch card)
export const priceCart = (items, drinkCount, { promo = false } = {}) => {
  const lines = items.map((item, index) => {
    const base = roundCents(item.price)
    const earned = drinkCount != null && (drinkCount + index + 1) % REWARD_EVERY === 0
    return earned ? { base, price: 0, freeReason: 'reward' } : { base, price: base, freeReason: null }
  })
  if (promo) {
    let best = -1
    lines.forEach((l, i) => { if (!l.freeReason && l.base > 0 && (best < 0 || l.base > lines[best].base)) best = i })
    if (best >= 0) lines[best] = { ...lines[best], price: 0, freeReason: 'promo' }
  }
  const total = roundCents(lines.reduce((sum, l) => sum + l.price, 0))
  return { lines, total, promoApplied: lines.some((l) => l.freeReason === 'promo') }
}

// An order after staff mark one drink free (comp) or charge it again
export const setItemFree = (order, index, free) => {
  const items = order.items.map((item, i) => {
    if (i !== index) return item
    const basePrice = roundCents(item.basePrice ?? item.price)
    if (free) return { ...item, basePrice, price: 0, freeReason: 'comp' }
    const { freeReason, ...rest } = item
    return freeReason === 'comp' ? { ...rest, basePrice, price: basePrice } : item
  })
  return { items, ...orderTotals(items) }
}

export const orderTotals = (items) => ({
  price: roundCents(items.reduce((sum, i) => sum + (Number(i.price) || 0), 0)),
  numFreeDrinks: items.filter((i) => (Number(i.price) || 0) < 0.01).length,
})

// Why a free drink is free; older orders didn't record it, and their only free
// drinks were punch card rewards
export const freeReasonOf = (item) => ((Number(item.price) || 0) >= 0.01 ? null : item.freeReason || 'reward')

// Venmo payment link with the amount and a note filled in
// (https://venmo.com/paymentlinks)
export const venmoLink = (handle, amount, note) =>
  `https://venmo.com/${encodeURIComponent(handle)}?txn=pay&amount=${roundCents(amount).toFixed(2)}&note=${encodeURIComponent(note)}`

export const VENMO_HANDLE = /^[A-Za-z0-9_-]{5,30}$/
export const cleanVenmoHandle = (input) => String(input ?? '').trim().replace(/^@/, '')

export const PROMO_CODE = /^[A-Z0-9-]{3,20}$/
export const cleanPromoCode = (input) => String(input ?? '').trim().toUpperCase().replace(/\s+/g, '')

// One shop session's numbers, from the orders placed while it was open.
// Revenue is what each order should bring in, by how the customer said they'd
// pay (orders from before this existed count as cash).
export const summarizeSession = (orders) => {
  const s = { orders: orders.length, drinksMade: 0, drinksSold: 0, freeReward: 0, freePromo: 0, freeComp: 0, cashRevenue: 0, venmoRevenue: 0, unpaidOrders: 0 }
  for (const o of orders) {
    const items = Array.isArray(o.items) ? o.items : []
    let revenue = 0
    for (const item of items) {
      s.drinksMade += 1
      const reason = freeReasonOf(item)
      if (!reason) { s.drinksSold += 1; revenue += Number(item.price) || 0 }
      else if (reason === 'promo') s.freePromo += 1
      else if (reason === 'comp') s.freeComp += 1
      else s.freeReward += 1
    }
    if (o.paymentMethod === 'venmo') s.venmoRevenue += revenue
    else s.cashRevenue += revenue
    if (revenue > 0 && !o.isPaid) s.unpaidOrders += 1
  }
  s.cashRevenue = roundCents(s.cashRevenue)
  s.venmoRevenue = roundCents(s.venmoRevenue)
  return s
}
