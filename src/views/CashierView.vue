<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { db } from '../firebase';
import { doc, onSnapshot, updateDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { useCoffeeStore } from '../stores/coffeeStore'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { saveSessionReport } from '../reports'
import { FREE_REASONS, freeReasonOf, cleanPromoCode, PROMO_CODE } from '../pricing'

const toast = useToastStore()
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`

const store = useCoffeeStore()
const authStore = useAuthStore()

const nextStatus = (order) => {
    if (order.status === 'Received') store.updateStatus(order.id, 'Preparing')
    else if (order.status === 'Preparing') store.updateStatus(order.id, 'Ready')
    else if (order.status === 'Ready') store.updateStatus(order.id, 'Completed')
}

let stopListening = []
onMounted(() => {
    store.listenToOrders()

    stopListening.push(onSnapshot(storeRef, (snap) => {
        if (snap.exists()) isOpen.value = snap.data().isOpen;
    }));
    stopListening.push(onSnapshot(promoRef, (snap) => {
        promoCode.value = snap.exists() ? snap.data().code : ''
    }, (err) => console.warn('Promo code:', err.message)));
})
onUnmounted(() => stopListening.forEach((stop) => stop()))

const isOpen = ref(true);
const storeRef = doc(db, 'settings', 'store');
const toggling = ref(false)
// Opening starts a session; closing ends it and saves its report
const toggleStore = async () => {
    if (toggling.value) return
    toggling.value = true
    const opening = !isOpen.value
    const now = Date.now()
    const openedAt = store.openedAt
    try {
        await updateDoc(storeRef, {
            isOpen: opening,
            lastUpdated: serverTimestamp(),
            ...(opening && { openedAt: now }),
        });
    } catch (err) {
        toast.error(`Couldn't ${opening ? 'open' : 'close'} the shop`, err.message)
        toggling.value = false
        return
    }
    if (!opening) {
        try {
            const r = await saveSessionReport({ openedAt, closedAt: now, closedBy: authStore.userName || '' })
            toast.success(`Shop closed. Report saved: ${r.drinksMade} drink${r.drinksMade === 1 ? '' : 's'}, ${money(r.cashRevenue)} cash, ${money(r.venmoRevenue)} Venmo.`)
        } catch (err) {
            toast.error("The shop is closed, but the report couldn't be saved", err.message)
        }
    }
    toggling.value = false
};

// The free-drink promo code customers can enter at checkout
const promoRef = doc(db, 'settings', 'promo')
const promoCode = ref('')
const promoDraft = ref('')
const editingPromo = ref(false)
const savingPromo = ref(false)
const startPromoEdit = () => { promoDraft.value = promoCode.value; editingPromo.value = true }
const savePromo = async () => {
    const code = cleanPromoCode(promoDraft.value)
    if (!PROMO_CODE.test(code)) { toast.error('Use 3–20 letters, numbers or dashes.'); return }
    savingPromo.value = true
    try {
        await setDoc(promoRef, { code, updatedAt: serverTimestamp() })
        editingPromo.value = false
        toast.success(`Promo code ${code} is on: one free drink per order.`)
    } catch (err) {
        toast.error("Couldn't save the promo code", err.message)
    } finally {
        savingPromo.value = false
    }
}
const clearPromo = async () => {
    savingPromo.value = true
    try {
        await deleteDoc(promoRef)
        editingPromo.value = false
        toast.success('Promo code turned off.')
    } catch (err) {
        toast.error("Couldn't turn off the promo code", err.message)
    } finally {
        savingPromo.value = false
    }
}

const payBy = (order) => order.paymentMethod || ((Number(order.price) || 0) > 0 ? 'cash' : 'none')
const switchPayment = (order) => store.setPaymentMethod(order, payBy(order) === 'venmo' ? 'cash' : 'venmo')
    .catch((err) => toast.error("Couldn't change the payment method", err.message))
const setFree = (order, i, free) => store.setDrinkFree(order, i, free)
    .catch((err) => toast.error("Couldn't change the drink", err.message))

// Admin switches for text features (the server checks them too)
const setFeature = (key, value) => updateDoc(storeRef, { [key]: value, lastUpdated: serverTimestamp() });
</script>

<template>
    <div class="store-container">
        <div class="store-control">
            <div :class="['status-indicator', isOpen ? 'open' : 'closed']">
                Store is {{ isOpen ? 'OPEN' : 'CLOSED' }}
            </div>
            <button @click="toggleStore" :class="isOpen ? 'close-btn' : 'open-btn'" :disabled="toggling">
                {{ toggling ? (isOpen ? 'Closing…' : 'Opening…') : isOpen ? 'Close Shop 🔒' : 'Open Shop ☕' }}
            </button>
        </div>
        <p class="close-hint">Closing the shop saves a report of the session on the
            <router-link to="/reports">Reports</router-link> page.</p>

        <div class="promo-card">
            <div class="promo-row">
                <div>
                    <strong>Promo code</strong>
                    <p class="promo-sub">One free drink per order (the priciest) for anyone who enters it at checkout.</p>
                </div>
                <template v-if="!editingPromo">
                    <span v-if="promoCode" class="promo-code">{{ promoCode }}</span>
                    <span v-else class="promo-off">Off</span>
                </template>
            </div>
            <form v-if="editingPromo" class="promo-edit" @submit.prevent="savePromo">
                <input v-model="promoDraft" placeholder="e.g. FREECOFFEE" aria-label="Promo code" maxlength="24"
                    autocapitalize="characters" autocomplete="off" />
                <button type="submit" class="btn-small primary" :disabled="savingPromo || !promoDraft.trim()">Save</button>
                <button type="button" class="btn-small" :disabled="savingPromo" @click="editingPromo = false">Cancel</button>
            </form>
            <div v-else class="promo-actions">
                <button type="button" class="btn-small" @click="startPromoEdit">{{ promoCode ? 'Change' : 'Set a code' }}</button>
                <button v-if="promoCode" type="button" class="btn-small" :disabled="savingPromo" @click="clearPromo">Turn off</button>
            </div>
        </div>

        <div v-if="authStore.isAdmin" class="feature-switches">
            <label>
                <input type="checkbox" :checked="store.features.phoneSignIn"
                    @change="setFeature('phoneSignIn', $event.target.checked)" />
                <span><strong>Phone sign-in</strong>: customers can verify a number to track orders and earn drinks
                    without an account</span>
            </label>
            <label>
                <input type="checkbox" :checked="store.features.readyTexts"
                    @change="setFeature('readyTexts', $event.target.checked)" />
                <span><strong>Ready texts</strong>: text customers who opt in when their order is marked ready
                    (needs an approved Twilio sender)</span>
            </label>
        </div>

        <div class="header">
            <h2>🧾Order Dashboard</h2>
            <span class="badge">{{ store.activeOrders.length }} Active</span>
        </div>

        <div class="orders-list">
            <div v-for="order in store.activeOrders" :key="order.id" class="order-card" :class="order.status.toLowerCase()">

                <div class="card-top">
                    <span class="customer-name">{{ order.customerName }}</span>
                    <span class="price">{{ money(order.price) }}</span>
                    <span class="time">{{ order.timestamp }}</span>
                </div>

                <div v-if="payBy(order) !== 'none'" class="pay-method">
                    <span class="pay-chip" :class="payBy(order)">{{ payBy(order) === 'venmo' ? 'Venmo' : 'Cash' }}</span>
                    <span v-if="order.promoCode" class="promo-chip">Promo {{ order.promoCode }}</span>
                    <button type="button" class="link-btn" @click="switchPayment(order)">
                        Switch to {{ payBy(order) === 'venmo' ? 'cash' : 'Venmo' }}
                    </button>
                </div>
                <div v-else class="pay-method">
                    <span class="pay-chip none">Nothing to pay</span>
                    <span v-if="order.promoCode" class="promo-chip">Promo {{ order.promoCode }}</span>
                </div>

                <ul class="items-list">
                    <li v-for="(item, i) in order.items" :key="i" class="item-row">
                        <span>1x {{ item.name }} ·
                            <template v-if="freeReasonOf(item)"><strong class="free-tag">Free</strong> ({{ FREE_REASONS[freeReasonOf(item)] }})</template>
                            <template v-else>{{ money(item.price) }}</template>
                        </span>
                        <button v-if="!freeReasonOf(item)" type="button" class="link-btn" @click="setFree(order, i, true)">Make free</button>
                        <button v-else-if="freeReasonOf(item) === 'comp'" type="button" class="link-btn" @click="setFree(order, i, false)">Charge {{ money(item.basePrice) }}</button>
                    </li>
                </ul>

                <div class="controls">
                    <button @click="store.togglePayment(order.id, order.isPaid)" class="btn-pay"
                        :class="{ paid: order.isPaid }">
                        {{ order.isPaid ? 'PAID ($)' : 'Mark Paid' }}
                    </button>

                    <button @click="nextStatus(order)" class="btn-action">
                        {{ order.status === 'Received' ? 'Start Making' :
                            order.status === 'Preparing' ? 'Mark Ready' : 'Finish' }}
                    </button>
                </div>

                <div class="status-pill">{{ order.status }}</div>
            </div>

            <div v-if="store.activeOrders.length === 0" class="empty-state">
                No active orders. Time to clean! 🧹
            </div>
        </div>
    </div>
</template>

<style scoped>
.feature-switches {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    background: white;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 0.75rem 1rem;
    margin-bottom: 1.5rem;
    font-size: 0.9rem;
    color: #4b5563;
}

.feature-switches label {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
    cursor: pointer;
}

.feature-switches input {
    margin-top: 0.2rem;
}

.store-container {
    padding: 15px;
    background: #f3f4f6;
    min-height: 100vh;
}

.header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 20px;
}

.close-hint {
    margin: -4px 10px 12px;
    color: #6b7280;
    font-size: 0.85rem;
}

.close-hint a {
    color: #2563eb;
}

.promo-card {
    background: white;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 0.75rem 1rem;
    margin-bottom: 1rem;
}

.promo-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
}

.promo-sub {
    margin: 2px 0 0;
    color: #6b7280;
    font-size: 0.85rem;
}

.promo-code {
    padding: 4px 10px;
    border-radius: 6px;
    background: #ecfdf5;
    color: #065f46;
    font-family: ui-monospace, monospace;
    font-weight: 700;
    letter-spacing: 0.04em;
}

.promo-off {
    color: #9ca3af;
    font-weight: 600;
}

.promo-edit,
.promo-actions {
    display: flex;
    gap: 8px;
    margin-top: 10px;
    flex-wrap: wrap;
}

.promo-edit input {
    flex: 1 1 140px;
    min-width: 0;
    padding: 8px 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
    text-transform: uppercase;
}

.btn-small {
    padding: 7px 12px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    background: #fff;
    color: #374151;
    font-weight: 600;
    cursor: pointer;
}

.btn-small.primary {
    background: #3b82f6;
    border-color: #3b82f6;
    color: #fff;
}

.btn-small:disabled {
    opacity: 0.55;
    cursor: default;
}

.pay-method {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
}

.pay-chip {
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 700;
    background: #f3f4f6;
    color: #374151;
}

.pay-chip.cash {
    background: #fef3c7;
    color: #92400e;
}

.pay-chip.venmo {
    background: #dbeafe;
    color: #1e40af;
}

.promo-chip {
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
    background: #ecfdf5;
    color: #065f46;
}

.link-btn {
    background: none;
    border: none;
    padding: 0;
    color: #2563eb;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
}

.item-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    padding: 3px 0;
}

.free-tag {
    color: #047857;
}

.badge {
    background: #ef4444;
    color: white;
    padding: 5px 10px;
    border-radius: 20px;
    font-weight: bold;
}

.order-card {
    background: white;
    padding: 15px;
    border-radius: 10px;
    margin-bottom: 15px;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.05);
    position: relative;
    border-left: 5px solid #ccc;
}

/* Status Color Coding */
.order-card.received {
    border-left-color: #f59e0b;
}

.order-card.preparing {
    border-left-color: #3b82f6;
}

.order-card.ready {
    border-left-color: #10b981;
}

.card-top {
    display: flex;
    justify-content: space-between;
    font-weight: bold;
    font-size: 1.1rem;
    margin-bottom: 10px;
}

.items-list {
    list-style: none;
    padding: 0;
    margin-bottom: 15px;
    color: #555;
}

.controls {
    display: flex;
    gap: 10px;
}

.btn-pay {
    flex: 1;
    padding: 10px;
    border: 1px solid #ccc;
    background: transparent;
    border-radius: 6px;
    font-weight: bold;
    color: #666;
    cursor: pointer;
}

.btn-pay.paid {
    background: #dcfce7;
    color: #166534;
    border-color: #166534;
}

.btn-action {
    flex: 2;
    padding: 10px;
    background: #111827;
    color: white;
    border: none;
    border-radius: 6px;
    font-weight: bold;
    cursor: pointer;
}

.status-pill {
    position: absolute;
    top: 15px;
    right: 15px;
    font-size: 0.7rem;
    background: #eee;
    padding: 2px 6px;
    border-radius: 4px;
    opacity: 0;
}

/* Hidden by default, useful for debugging */
.empty-state {
    text-align: center;
    color: #888;
    margin-top: 50px;
}

.store-control {
    display: flex;
    align-items: center;
    gap: 15px;
    padding: 10px;
}

.status-indicator {
    padding: 4px 12px;
    border-radius: 20px;
    font-weight: 700;
    font-size: 0.8rem;
}

.status-indicator.open {
    background: #dcfce7;
    color: #166534;
}

.status-indicator.closed {
    background: #fee2e2;
    color: #991b1b;
}

.open-btn {
    background: #16a34a;
    color: white;
    border: none;
    padding: 8px 16px;
    border-radius: 8px;
    cursor: pointer;
}

.close-btn {
    background: #1a1a1a;
    color: white;
    border: none;
    padding: 8px 16px;
    border-radius: 8px;
    cursor: pointer;
}</style>