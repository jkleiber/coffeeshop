<script setup>
import { brand } from '../brand'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useCoffeeStore } from '../stores/coffeeStore'
import { useAuthStore } from '@/stores/authStore';
import { NONE, SYRUP_KEY, TEMPS, describeModifier, groupOptions } from '@/modifiers';
import { useToastStore } from '@/stores/toastStore';
import PhoneVerify from '@/components/PhoneVerify.vue';
import OrderTracker from '@/components/OrderTracker.vue';
import { formatPhone, callApi } from '@/api';
import { priceCart, cleanPromoCode, PROMO_CODE, FREE_REASONS } from '@/pricing';

const store = useCoffeeStore()
const authStore = useAuthStore()
const toast = useToastStore()
const cart = ref([])
const customerFirstName = ref('')
const customerLastName = ref('')
const currentOrderId = ref(localStorage.getItem('activeOrderId') || null);
// An order the customer clicked "Start New Order" on, so the tracker stops showing it
const dismissedOrderId = ref(localStorage.getItem('dismissedOrderId') || null);
const showPhoneSignup = ref(false)
// Unchecked by default: texting needs the customer's explicit opt-in each order
const notifySms = ref(false)
const showModal = ref(false)
const selectedItem = ref(null)


// Escape closes the customize popup without adding anything, like Cancel
const closeOnEscape = (event) => {
    if (event.key === 'Escape') showModal.value = false
}
onMounted(() => window.addEventListener('keydown', closeOnEscape))
onUnmounted(() => window.removeEventListener('keydown', closeOnEscape))

// Track this device's last order by id, and every order of a signed-in customer
// (phone guests included), so the tracker comes back on any device
onMounted(() => store.trackOrder(currentOrderId.value))
watch(currentOrderId, (id) => store.trackOrder(id))
watch(() => (authStore.isLoggedIn ? authStore.user?.uid : null), (uid) => store.listenToMyOrders(uid), { immediate: true })

// Current configuration state
const config = ref({
    temp: 'hot',
    sweetness: 0
})

// Sweetness only applies once a syrup flavor is picked
const DEFAULT_SWEETNESS = 2 // the most popular level
const SWEETNESS_LABELS = { 2: 'Most popular', 4: 'Very sweet' }
const hasSyrup = (customizations) => !!customizations[SYRUP_KEY] && customizations[SYRUP_KEY] !== NONE

// Option groups offered for a drink: ones it allows that have at least one choice
const offeredGroups = (item) =>
    store.modifierGroups.filter(g => item.modifiers.includes(g.key) && g.choices.length > 0)

// e.g. "hot | Oat Milk | Vanilla | Sweetness: 2"
const describeCartItem = (item) => {
    const c = item.customizations
    const keys = store.modifierGroups.map(g => g.key).filter(k => k in c)
    const parts = [c.temp, ...keys.map(k => describeModifier(c[k]))]
    if (hasSyrup(c)) parts.push('Sweetness: ' + c.sweetness)
    return parts.filter(Boolean).join(' | ')
}

watch(() => config.value[SYRUP_KEY], (syrup, previous) => {
    if (!hasSyrup({ syrup })) config.value.sweetness = 0
    else if (!hasSyrup({ syrup: previous })) config.value.sweetness = DEFAULT_SWEETNESS
})

const openCustomizer = (item) => {
    if (item.status !== 'listed') return // sold out: visible but not orderable
    selectedItem.value = item
    // Reset defaults
    // Start at the first temperature the drink is served (hot when it offers both)
    config.value = { temp: item.temps[0], sweetness: 0 }
    // Start each option group this drink offers at its default (first) choice
    offeredGroups(item).forEach(group => {
        config.value[group.key] = groupOptions(group)[0].value
    })
    showModal.value = true
}

const confirmAndAdd = () => {
    const { id, name, price, slow } = selectedItem.value
    const customizations = { ...config.value }
    if (!hasSyrup(customizations)) customizations.sweetness = 0
    const finalItem = { id, name, price, slow, customizations }
    store.addToCart(finalItem) // You'll need to update your store action slightly
    showModal.value = false
}

// The order to show in the tracker: this device's last order, otherwise the
// signed-in customer's most recent unfinished one
const myOrder = computed(() => {
    const tracked = store.trackedOrder
    if (tracked && tracked.id === currentOrderId.value && tracked.status !== 'Completed') return tracked
    return store.myOrders.find(o => o.status !== 'Completed' && o.id !== dismissedOrderId.value) ?? null
})

const startNewOrder = () => {
    if (myOrder.value) {
        // Read the id first: setting dismissedOrderId makes myOrder recompute to null
        const id = myOrder.value.id
        dismissedOrderId.value = id
        localStorage.setItem('dismissedOrderId', id)
    }
    currentOrderId.value = null
    localStorage.removeItem('activeOrderId')
}

const onPhoneVerified = () => {
    showPhoneSignup.value = false
    toast.success(`Signed in with ${formatPhone(authStore.phoneNumber)}.`)
}

// Checkout: promo code, the total, and how the customer will pay
const showPromo = ref(false)
const promoInput = ref('')
const promoCode = ref(null) // applied and checked
const checkingPromo = ref(false)
const promoError = ref('')
const paymentMethod = ref(null) // 'cash' | 'venmo', chosen by the customer

const pricing = computed(() =>
    priceCart(store.cart, authStore.isLoggedIn ? authStore.drinkCount : null, { promo: !!promoCode.value }))
const needsPayment = computed(() => pricing.value.total > 0)
const offersVenmo = computed(() => !!store.venmoHandle)
// With no Venmo set up, cash is the only way, so there's nothing to choose
const chosenPayment = computed(() => (offersVenmo.value ? paymentMethod.value : 'cash'))
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`

const applyPromo = async () => {
    promoError.value = ''
    const code = cleanPromoCode(promoInput.value)
    if (!PROMO_CODE.test(code)) { promoError.value = "That code isn't valid."; return }
    checkingPromo.value = true
    try {
        const { valid } = await callApi('promo/check', { code })
        if (valid) { promoCode.value = code; showPromo.value = false; promoInput.value = '' }
        else promoError.value = "That code isn't valid."
    } catch (err) {
        promoError.value = "Couldn't check the code. Try again."
        console.warn('Promo check failed:', err)
    } finally {
        checkingPromo.value = false
    }
}
const removePromo = () => { promoCode.value = null; promoError.value = '' }

const submitOrder = async () => {
    if (store.cart.length === 0 || (!authStore.isLoggedIn && (!customerFirstName.value || !customerLastName.value))) return
    if (needsPayment.value && !chosenPayment.value) return

    let customerName = "";
    let customerUid = null;
    if (authStore.isLoggedIn) {
        customerName = authStore.userName;
        customerUid = authStore.user?.uid;
    } else {
        customerName = customerFirstName.value + " " + customerLastName.value;
    }

    let id
    try {
        id = await store.placeOrder(store.cart, customerName, customerUid, {
            notifySms: store.features.readyTexts && notifySms.value && !!authStore.phoneNumber,
            promoCode: promoCode.value,
            paymentMethod: chosenPayment.value,
        })
    } catch (err) {
        console.error('Order failed:', err)
        if (promoCode.value && err.code === 'permission-denied') {
            // The rules turned it down: staff changed or cleared the code since it was applied
            promoCode.value = null
            toast.error("That promo code isn't active anymore", 'Your order wasn\'t placed. Check the new total and place it again.')
            return
        }
        toast.error("Couldn't place your order", err.message)
        return
    }
    if (id) {
        currentOrderId.value = id;
        // Store it so if they refresh the page, they don't lose their tracker
        localStorage.setItem('activeOrderId', id);

        authStore.refreshUserAfterOrder();

        store.clearCart()
        promoCode.value = null
        paymentMethod.value = null
    }
}

</script>

<template>
    <div class="customer-container" v-if="store.isStoreOpen">
        <h2>{{ myOrder && myOrder.status !== 'Completed' ? 'Your order' : '☕ Order Your Coffee' }}</h2>

        <OrderTracker v-if="myOrder && myOrder.status !== 'Completed'" :order="myOrder" :describe="describeCartItem"
            @new-order="startNewOrder" />

        <div v-else>
            <div class="menu-grid">
                <div v-for="item in store.menu" :key="item.id" class="menu-item"
                    :class="{ 'sold-out': item.status === 'soldOut' }" @click="openCustomizer(item)"
                    :aria-disabled="item.status === 'soldOut'">
                    <span v-if="item.status === 'soldOut'" class="sold-out-badge">Sold out</span>
                    <span class="menu-item-name">{{ item.name }}</span>
                    <span>${{ item.price.toFixed(2) }}</span>
                    <p v-if="item.description" class="menu-item-description">{{ item.description }}</p>
                    <span v-if="item.slow" class="slow-tag">🐢 Takes longer</span>
                </div>
            </div>
            <p v-if="store.menuLoaded && store.menu.length === 0" class="empty-menu">
                No drinks are available right now.
            </p>

            <!-- Clicking the dimmed background cancels, the same as the Cancel button -->
            <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
                <div class="modal">
                    <h3>Customize your {{ selectedItem.name }}</h3>

                    <div class="option-group">
                        <label>Temperature</label>
                        <div v-if="selectedItem.temps.length > 1" class="radio-toggle">
                            <button v-for="t in TEMPS.filter(t => selectedItem.temps.includes(t.value))" :key="t.value"
                                @click="config.temp = t.value" :class="{ active: config.temp === t.value }">{{ t.label }}</button>
                        </div>
                        <p v-else class="temp-only">Served {{ selectedItem.temps[0] }} only</p>
                    </div>

                    <div v-for="group in offeredGroups(selectedItem)" :key="group.key" class="option-group">
                        <label>{{ group.label }}</label>
                        <select v-model="config[group.key]">
                            <option v-for="opt in groupOptions(group)" :key="opt.value" :value="opt.value">
                                {{ opt.label }}
                            </option>
                        </select>
                    </div>

                    <div v-if="hasSyrup(config)" class="option-group">
                        <label>Sweetness Level</label>
                        <div class="button-grid">
                            <button v-for="level in [0, 1, 2, 3, 4]" :key="level" @click="config.sweetness = level"
                                :class="{ active: config.sweetness === level }" type="button">
                                {{ level }}
                                <span class="level-label">
                                    {{ SWEETNESS_LABELS[level] ?? '' }}
                                </span>
                            </button>
                        </div>
                    </div>

                    <div class="modal-actions">
                        <button @click="showModal = false" class="btn-cancel">Cancel</button>
                        <button @click="confirmAndAdd" class="btn-confirm">Add to Order</button>
                    </div>
                </div>
            </div>

            <div class="cart-section" v-if="store.cart.length > 0">
                <h3>Current Cart ({{ store.cart.length }})</h3>
                <div v-for="(item, index) in store.cart" :key="index" class="cart-item"
                    :class="{ 'cart-item-unavailable': !store.isOrderable(item.id) }">
                    <div class="item-info">
                        <strong>{{ item.name }}</strong>
                        <span v-if="item.slow" class="slow-tag">🐢 Takes longer</span>
                        <span v-if="!store.isOrderable(item.id)" class="unavailable-note">No longer available, please remove</span>
                        <div class="item-details">{{ describeCartItem(item) }}</div>
                        <span class="item-price">
                            <template v-if="pricing.lines[index]?.freeReason">
                                <s class="was">{{ money(pricing.lines[index].base) }}</s>
                                Free · {{ FREE_REASONS[pricing.lines[index].freeReason] }}
                            </template>
                            <template v-else>{{ money(pricing.lines[index]?.price) }}</template>
                        </span>
                    </div>

                    <button @click="store.removeFromCart(index)" class="delete-btn" aria-label="Remove item">
                        <svg class="trash-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                                d="M19 7L18.1327 19.1425C18.0579 20.1891 17.187 21 16.1378 21H7.86224C6.81296 21 5.94208 20.1891 5.86732 19.1425L5 7M10 11V17M14 11V17M15 7V4C15 3.44772 14.5523 3 14 3H10C9.44772 3 9 3.44772 9 4V7M4 7H20"
                                stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                    </button>
                </div>

                <template v-if="!authStore.isLoggedIn">
                    <input v-model="customerFirstName" placeholder="First Name" class="input-name" />
                    <input v-model="customerLastName" placeholder="Last Name" class="input-name" />

                    <div v-if="store.features.phoneSignIn" class="phone-box">
                        <template v-if="!showPhoneSignup">
                            <button type="button" class="btn-link" @click="showPhoneSignup = true">
                                📱 Add your phone number
                            </button>
                            <p class="phone-pitch">{{ store.features.readyTexts ? 'Get a text when your drink is ready, track your order and earn free drinks, no account needed.' : 'Track your order and earn free drinks with just your number, no account needed.' }}</p>
                        </template>
                        <template v-else>
                            <p class="phone-pitch">Enter your number and we'll text you a code.</p>
                            <PhoneVerify :name="[customerFirstName, customerLastName].join(' ').trim()"
                                submit-label="Verify" :after-verify="onPhoneVerified" />
                        </template>
                    </div>

                    <span><router-link to="/register">Register</router-link> or <router-link to="/login">sign
                            in</router-link> to get loyalty bonuses!</span>
                </template>

                <div v-else-if="store.features.readyTexts && authStore.phoneNumber" class="notify-optin">
                    <label class="notify-toggle">
                        <input type="checkbox" v-model="notifySms" />
                        Text me at {{ formatPhone(authStore.phoneNumber) }} when it's ready
                    </label>
                    <p class="sms-terms">
                        One text per order from {{ brand.name }}. Msg &amp; data rates may apply. Reply STOP to opt out,
                        HELP for help. <router-link to="/terms">Terms &amp; Conditions</router-link> ·
                        <router-link to="/privacy">Privacy Policy</router-link>
                    </p>
                </div>
                <p v-else-if="store.features.readyTexts && store.features.phoneSignIn && !authStore.isEmployee" class="phone-pitch">
                    Want a text when it's ready? <router-link to="/profile">Add your phone number</router-link>.
                </p>

                <div class="checkout">
                    <div class="promo">
                        <div v-if="promoCode" class="promo-applied">
                            <span>Promo <strong>{{ promoCode }}</strong>: {{ pricing.promoApplied ? 'one drink free' : 'no drink left to make free' }}</span>
                            <button type="button" class="btn-link" @click="removePromo">Remove</button>
                        </div>
                        <button v-else-if="!showPromo" type="button" class="btn-link" @click="showPromo = true">
                            Have a promo code?
                        </button>
                        <form v-else class="promo-form" @submit.prevent="applyPromo">
                            <input v-model="promoInput" placeholder="Promo code" aria-label="Promo code"
                                autocapitalize="characters" autocomplete="off" maxlength="24" class="promo-input" />
                            <button type="submit" class="btn-apply" :disabled="checkingPromo || !promoInput.trim()">
                                {{ checkingPromo ? 'Checking…' : 'Apply' }}
                            </button>
                        </form>
                        <p v-if="promoError" class="promo-error" role="alert">{{ promoError }}</p>
                    </div>

                    <div class="checkout-total">
                        <span>Total</span>
                        <strong>{{ money(pricing.total) }}</strong>
                    </div>

                    <div v-if="needsPayment" class="pay">
                        <template v-if="offersVenmo">
                            <p class="pay-label" id="pay-label">How will you pay?</p>
                            <div class="pay-options" role="radiogroup" aria-labelledby="pay-label">
                                <button v-for="m in [{ value: 'cash', label: 'Cash', hint: 'At the counter' }, { value: 'venmo', label: 'Venmo', hint: 'From your phone' }]"
                                    :key="m.value" type="button" role="radio" :aria-checked="paymentMethod === m.value"
                                    :class="{ on: paymentMethod === m.value }" @click="paymentMethod = m.value">
                                    <span class="pay-name">{{ m.label }}</span>
                                    <span class="pay-hint">{{ m.hint }}</span>
                                </button>
                            </div>
                            <p v-if="paymentMethod === 'venmo'" class="pay-note">After you order, you'll get a button to pay
                                {{ money(pricing.total) }} to @{{ store.venmoHandle }}.</p>
                        </template>
                        <p v-else class="pay-note">Pay with cash at the counter.</p>
                    </div>
                    <p v-else class="pay-note">Nothing to pay. Enjoy!</p>
                </div>

                <button @click="submitOrder" class="btn-primary" style="margin-top:1rem"
                    :disabled="store.unorderableCartItems.length > 0 || (!authStore.isLoggedIn && !(customerFirstName && customerLastName)) || (needsPayment && !chosenPayment)">
                    {{ needsPayment && !chosenPayment ? 'Choose how you\'ll pay' : 'Place Order' }}
                </button>
            </div>
        </div>
    </div>

    <div class="closed-banner" v-else>
        <div class="banner-content">
            <span class="banner-icon">🔒</span>
            <div class="banner-text">
                <strong>{{ brand.name }} is closed</strong>
            </div>
        </div>
    </div>
</template>

<style scoped>
.customer-container {
    padding: 20px;
    max-width: 500px;
    margin: 0 auto;
}

.menu-grid {
    display: grid;
    gap: 10px;
    grid-template-columns: 1fr 1fr;
    margin-bottom: 20px;
}

.menu-item {
    border: 1px solid #ddd;
    padding: 15px;
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: #fff;
    transition: 0.2s;
}

.menu-item {
    position: relative;
}

.menu-item.sold-out {
    cursor: not-allowed;
    background: #f3f4f6;
    color: #9ca3af;
}

.menu-item.sold-out:active {
    background: #f3f4f6;
    transform: none;
}

.menu-item.sold-out .menu-item-name {
    text-decoration: line-through;
}

.slow-tag {
    display: inline-block;
    margin-top: 8px;
    background: #fef3c7;
    color: #92400e;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 10px;
}

.cart-item .slow-tag {
    margin: 0 0 0 8px;
}

.sold-out-badge {
    position: absolute;
    top: 8px;
    right: 8px;
    background: #ef4444;
    color: white;
    font-size: 0.65rem;
    font-weight: bold;
    text-transform: uppercase;
    padding: 2px 6px;
    border-radius: 4px;
}

.cart-item-unavailable {
    background: #fef2f2;
    outline: 1px solid #fca5a5;
}

.unavailable-note {
    display: block;
    color: #b91c1c;
    font-size: 0.8rem;
    font-weight: 600;
}

.menu-item-name {
    font-weight: bold;
}

.menu-item-description {
    margin: 8px 0 0;
    font-size: 0.85rem;
    color: #666;
    text-align: center;
    line-height: 1.3;
}

.menu-item:active {
    background: #f0f0f0;
    transform: scale(0.98);
}

.empty-menu {
    text-align: center;
    color: #888;
    margin-bottom: 20px;
}

.phone-box {
    margin: 6px 0 14px;
    padding: 12px;
    border: 1px dashed #93c5fd;
    border-radius: 10px;
    background: #eff6ff;
}

.btn-link {
    background: none;
    border: none;
    padding: 0;
    color: #2563eb;
    font-weight: 700;
    cursor: pointer;
}

.phone-pitch {
    margin: 6px 0 0;
    font-size: 0.85rem;
    color: #4b5563;
}

.phone-box .phone-pitch:first-child {
    margin: 0 0 10px;
}

.notify-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    cursor: pointer;
}

.sms-terms {
    margin: 4px 0 0 26px;
    font-size: 0.8rem;
    color: #6b7280;
}


.cart-section {
    border-top: 2px solid #eee;
    padding-top: 20px;
}

.was {
    color: #9ca3af;
    margin-right: 4px;
}

.checkout {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid #eee;
}

.promo-form {
    display: flex;
    gap: 8px;
}

.promo-input {
    flex: 1;
    min-width: 0;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
    text-transform: uppercase;
}

.btn-apply {
    padding: 10px 16px;
    border: 1px solid #3b82f6;
    border-radius: 6px;
    background: #fff;
    color: #2563eb;
    font-weight: 700;
    cursor: pointer;
}

.btn-apply:disabled {
    opacity: 0.55;
    cursor: default;
}

.promo-applied {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    border-radius: 8px;
    color: #065f46;
    font-size: 0.92rem;
}

.promo-error {
    margin: 6px 0 0;
    color: #b91c1c;
    font-size: 0.88rem;
}

.checkout-total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin: 14px 0 4px;
    font-size: 1.1rem;
}

.pay-label {
    margin: 12px 0 8px;
    font-weight: 700;
}

.pay-options {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
}

.pay-options button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 12px;
    border: 2px solid #e5e7eb;
    border-radius: 10px;
    background: #fff;
    color: #111827;
    cursor: pointer;
}

.pay-options button.on {
    border-color: #3b82f6;
    background: #eff6ff;
}

.pay-name {
    font-weight: 700;
}

.pay-hint {
    font-size: 0.8rem;
    color: #6b7280;
}

.pay-note {
    margin: 8px 0 0;
    color: #4b5563;
    font-size: 0.9rem;
}

.input-name {
    width: 100%;
    padding: 10px;
    margin: 10px 0;
    border: 1px solid #ccc;
    border-radius: 4px;
}

.btn-primary {
    width: 100%;
    background: #3b82f6;
    color: white;
    padding: 12px;
    border: none;
    border-radius: 6px;
    font-size: 1rem;
    cursor: pointer;
}

.btn-primary:disabled {
    background: #ccc;
}






/* Modal and selection styling */
.modal-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.7);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
}

.modal {
    background: white;
    padding: 25px;
    border-radius: 15px;
    width: 90%;
    max-width: 400px;
    /* Scroll inside the popup when a drink has many options or the screen is short */
    max-height: 90vh;
    overflow-y: auto;
    box-sizing: border-box;
    color: #333;
}

.option-group {
    margin-bottom: 20px;
}

.option-group > label {
    display: block;
    font-weight: 600;
}

.option-group select {
    width: 100%;
    margin-top: 8px;
    background: white;
    cursor: pointer;
}

.modal-actions {
    display: flex;
    gap: 10px;
    margin-top: 25px;
}

.modal-actions button {
    flex: 1;
    padding: 12px;
    font-size: 1rem;
    cursor: pointer;
}

.btn-cancel {
    background: white;
    color: #374151;
    border: 1px solid #ccc;
}

.btn-cancel:hover {
    background: #f3f4f6;
}

.btn-confirm {
    background: #3b82f6;
    color: white;
    border: 1px solid #3b82f6;
}

.btn-confirm:hover {
    background: #2563eb;
    border-color: #2563eb;
}

.temp-only {
    margin: 8px 0 0;
    color: #555;
    font-weight: 600;
}

.radio-toggle {
    display: flex;
    gap: 10px;
    margin-top: 8px;
}

.radio-toggle button {
    flex: 1;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 8px;
    background: white;
    cursor: pointer;
}

.radio-toggle button.active {
    background: #3b82f6;
    color: white;
    border-color: #3b82f6;
}

.button-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
    margin-top: 8px;
}

.button-grid button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 12px 5px;
    border: 1px solid #ddd;
    border-radius: 8px;
    background: #f9f9f9;
    font-weight: bold;
    cursor: pointer;
    transition: all 0.2s ease;
}

.button-grid button.active {
    background: #3b82f6;
    color: white;
    border-color: #3b82f6;
    transform: translateY(-2px);
    box-shadow: 0 4px 6px rgba(59, 130, 246, 0.2);
}

.level-label {
    min-height: 1.5em;
    text-align: center;
    line-height: 1.2;
    font-size: 0.6rem;
    font-weight: normal;
    margin-top: 2px;
    text-transform: uppercase;
}

.cart-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 1rem;
    background: #f8fafc;
    border-radius: 12px;
    margin-bottom: 0.75rem;
    transition: transform 0.2s ease;
}

.cart-item:hover {
    transform: translateX(4px);
    /* Subtle slide effect on hover */
}

.item-info h4 {
    margin: 0;
    font-size: 1rem;
    color: #1e293b;
}

.delete-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    background-color: #ef4444;
    /* Vivid Red */
    color: white;
    border: none;
    padding: 8px 12px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 0.85rem;
    cursor: pointer;
    transition: all 0.2s ease;
    box-shadow: 0 2px 4px rgba(239, 68, 68, 0.2);
}

.delete-btn:hover {
    background-color: #dc2626;
    /* Darker red on hover */
    transform: translateY(-1px);
    box-shadow: 0 4px 6px rgba(239, 68, 68, 0.3);
}

.delete-btn:active {
    background-color: #b91c1c;
    transform: translateY(0);
}

.delete-btn .icon {
    font-size: 1rem;
    /* Remove the grayscale filter from before so the emoji looks natural */
    filter: none;
}

.trash-icon {
    width: 1.2rem;
    height: 1.2rem;
    stroke: white;
    /* This makes the SVG line art white */
}

/* Ensure the button uses flex to align the SVG properly */
.svg-btn {
    display: flex;
    align-items: center;
    gap: 6px;
}

.closed-banner {
    background-color: #ef4444;
    /* High-contrast red */
    color: white;
    padding: 12px 20px;
    position: sticky;
    /* Sticks to the top while scrolling */
    top: 0;
    z-index: 1000;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);
    animation: slideDown 0.3s ease-out;
}

.banner-content {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 15px;
    max-width: 600px;
    margin: 0 auto;
}

.banner-icon {
    font-size: 1.5rem;
}

.banner-text {
    text-align: left;
}

.banner-text strong {
    display: block;
    font-size: 1rem;
}

.banner-text p {
    margin: 0;
    font-size: 0.85rem;
    opacity: 0.9;
}

@keyframes slideDown {
    from {
        transform: translateY(-100%);
    }

    to {
        transform: translateY(0);
    }
}</style>