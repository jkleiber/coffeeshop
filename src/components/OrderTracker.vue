<script setup>
// The "waiting on your order" screen: where the order is, what's in it, and
// how the customer will hear that it's ready.
import { computed, ref, watch } from 'vue'
import { brand } from '../brand'
import { pushSupported, pushPermission, pushOrderIds, enablePush, disablePush } from '../push'
import { useToastStore } from '../stores/toastStore'
import { useAuthStore } from '../stores/authStore'
import { useCoffeeStore } from '../stores/coffeeStore'
import { venmoLink, FREE_REASONS, freeReasonOf } from '../pricing'

const props = defineProps({
    order: { type: Object, required: true },
    // Describes one item's options, e.g. "hot | Oat Milk"
    describe: { type: Function, required: true },
})
const emit = defineEmits(['new-order'])
const toast = useToastStore()
const authStore = useAuthStore()
const store = useCoffeeStore()

// Payment: what's owed and how they said they'd pay (older orders: cash)
const owed = computed(() => Number(props.order.price) || 0)
const payBy = computed(() => props.order.paymentMethod || (owed.value > 0 ? 'cash' : 'none'))
const venmoHref = computed(() => store.venmoHandle
    ? venmoLink(store.venmoHandle, owed.value, `${brand.name} order for ${props.order.customerName}`)
    : null)

// Rewards nudge for guests: buy 5, get the 6th free (see src/pricing.js)
const REWARD_EVERY = 6
const drinks = computed(() => props.order.items?.length ?? 0)
const showRewards = computed(() => !authStore.isLoggedIn && drinks.value > 0)
const stamped = computed(() => Math.min(drinks.value, REWARD_EVERY - 1))
const drinksLabel = computed(() => (drinks.value === 1 ? 'this drink counts' : `these ${drinks.value} drinks count`))

const STEPS = [
    { status: 'Received', label: 'Received' },
    { status: 'Preparing', label: 'Making' },
    { status: 'Ready', label: 'Ready' },
]
const stepIndex = computed(() => Math.max(0, STEPS.findIndex((s) => s.status === props.order.status)))
const isReady = computed(() => props.order.status === 'Ready')

const firstName = computed(() => (props.order.customerName || '').split(' ')[0])
const headline = computed(() => ({
    Received: "We've got your order",
    Preparing: 'Your drink is being made',
    Ready: 'Ready at the counter!',
})[props.order.status] ?? 'Your order')
const subline = computed(() => ({
    Received: "It's next in line. We'll start on it shortly.",
    Preparing: "Hang tight, it won't be long.",
    Ready: `Come grab it${firstName.value ? `, ${firstName.value}` : ''}. Enjoy!`,
})[props.order.status] ?? '')

const placedAt = computed(() => props.order.createdAt
    ? new Date(props.order.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : props.order.timestamp)
const money = (n) => `$${(Number(n) || 0).toFixed(2)}`

// Notifications for this order
const notifying = computed(() => pushOrderIds.value.includes(props.order.id))
const busy = ref(false)
const turnOn = async () => {
    busy.value = true
    try {
        await enablePush(props.order.id) // the green "we'll send a notification" box confirms it
    } catch (err) {
        if (err.code !== 'push-denied') toast.error("Couldn't turn on notifications", err.message)
    } finally {
        busy.value = false
    }
}
const turnOff = async () => {
    busy.value = true
    try {
        await disablePush(props.order.id)
    } catch (err) {
        toast.error("Couldn't turn off notifications", err.message)
    } finally {
        busy.value = false
    }
}

// A buzz when it turns ready while they're looking (phones that support it)
watch(isReady, (ready, was) => { if (ready && was === false) navigator.vibrate?.([200, 100, 200]) })
</script>

<template>
    <section class="tracker" :class="{ ready: isReady }" aria-live="polite">
        <div class="tracker-card">
            <p class="eyebrow">Order for {{ order.customerName }}<template v-if="placedAt"> · {{ placedAt }}</template></p>
            <h3 class="headline">{{ headline }}</h3>
            <p class="subline">{{ subline }}</p>

            <ol class="steps" :aria-label="`Order status: ${STEPS[stepIndex].label}`">
                <li v-for="(step, i) in STEPS" :key="step.status" class="step"
                    :class="{ done: i < stepIndex, current: i === stepIndex }">
                    <span class="dot" aria-hidden="true">
                        <svg v-if="i < stepIndex || (isReady && i === stepIndex)" viewBox="0 0 24 24" width="14" height="14">
                            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3"
                                stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                    </span>
                    <span class="step-label">{{ step.label }}</span>
                </li>
            </ol>

            <ul class="items">
                <li v-for="(item, i) in order.items" :key="i" class="item">
                    <div>
                        <span class="item-name">{{ item.name }}</span>
                        <span class="item-options">{{ describe(item) }}</span>
                    </div>
                    <span class="item-price">{{ freeReasonOf(item) ? `Free · ${FREE_REASONS[freeReasonOf(item)]}` : money(item.price) }}</span>
                </li>
                <li class="total">
                    <span>Total</span>
                    <span>{{ money(order.price) }}</span>
                </li>
            </ul>

            <div v-if="owed > 0" class="payment" :class="{ paid: order.isPaid }">
                <p v-if="order.isPaid" class="pay-done">Paid{{ payBy === 'venmo' ? ' with Venmo' : '' }}. Thank you!</p>
                <template v-else-if="payBy === 'venmo'">
                    <a v-if="venmoHref" class="venmo-btn" :href="venmoHref" target="_blank" rel="noopener">
                        Pay {{ money(owed) }} with Venmo
                    </a>
                    <p class="pay-text">
                        <template v-if="venmoHref">To @{{ store.venmoHandle }}. We'll mark it paid once it comes in.</template>
                        <template v-else>Pay {{ money(owed) }} with Venmo. Ask at the counter for our username.</template>
                    </p>
                </template>
                <p v-else class="pay-text">Pay {{ money(owed) }} in cash at the counter.</p>
            </div>

            <div v-if="!isReady && (pushSupported || order.notifySms)" class="notify">
                <template v-if="pushSupported">
                    <div v-if="notifying" class="notify-on">
                        <span>We'll send a notification to this device when it's ready.</span>
                        <button type="button" class="link-btn" :disabled="busy" @click="turnOff">Turn off</button>
                    </div>
                    <p v-else-if="pushPermission === 'denied'" class="notify-note">
                        Notifications are blocked for this site. Allow them in your browser settings to get one when
                        your drink is ready.
                    </p>
                    <template v-else>
                        <button type="button" class="notify-btn" :disabled="busy" @click="turnOn">
                            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                                <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0" fill="none"
                                    stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
                            </svg>
                            {{ busy ? 'Turning on…' : "Notify me when it's ready" }}
                        </button>
                        <p class="notify-note">Works even if you close this page.</p>
                    </template>
                </template>
                <p v-if="order.notifySms" class="notify-note">We'll also text you when it's ready.</p>
            </div>
        </div>

        <div v-if="showRewards" class="rewards">
            <p class="rewards-tag">Rewards</p>
            <h4 class="rewards-title">Start earning free drinks</h4>
            <p class="rewards-text">Buy 5, get the 6th free. Create an account now and {{ drinksLabel }} toward
                your first free one.</p>
            <div class="punch" :aria-label="`${stamped} of 5 stamps after this order`" role="img">
                <span v-for="i in REWARD_EVERY" :key="i" class="slot"
                    :class="{ stamped: i <= stamped, free: i === REWARD_EVERY }" aria-hidden="true">
                    <svg v-if="i <= stamped" viewBox="0 0 24 24" width="14" height="14">
                        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3"
                            stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <template v-else-if="i === REWARD_EVERY">Free</template>
                </span>
            </div>
            <router-link class="rewards-btn" :to="{ path: '/register', query: { name: order.customerName, redirect: '/' } }">
                Create an account
            </router-link>
            <p class="rewards-alt">Already have one? <router-link :to="{ path: '/login', query: { redirect: '/' } }">Sign in</router-link> and it counts too.</p>
        </div>

        <button type="button" class="new-order-btn" @click="emit('new-order')">Start a new order</button>
        <p class="brand-note">Thanks for ordering from {{ brand.name }}.</p>
    </section>
</template>

<style scoped>
.tracker-card {
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 16px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
    padding: 1.5rem 1.25rem;
    text-align: center;
}

.eyebrow {
    margin: 0;
    font-size: 0.85rem;
    color: #6b7280;
}

.headline {
    margin: 0.5rem 0 0.25rem;
    font-size: 1.5rem;
    line-height: 1.25;
    color: #111827;
}

.ready .headline {
    color: #15803d;
}

.subline {
    margin: 0;
    color: #4b5563;
}

/* Received — Making — Ready */
.steps {
    display: flex;
    list-style: none;
    margin: 1.5rem 0 0.5rem;
    padding: 0;
}

.step {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
}

/* the line to the previous step */
.step + .step::before {
    content: '';
    position: absolute;
    top: 11px;
    right: 50%;
    width: 100%;
    height: 3px;
    background: #e5e7eb;
    z-index: 0;
}

.step.done + .step::before,
.step.done + .step.current::before {
    background: #3b82f6;
}

.dot {
    position: relative;
    z-index: 1;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid #e5e7eb;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
}

.step.done .dot {
    background: #3b82f6;
    border-color: #3b82f6;
}

.step.current .dot {
    border-color: #3b82f6;
    box-shadow: 0 0 0 4px #dbeafe;
}

.ready .step.current .dot {
    background: #16a34a;
    border-color: #16a34a;
    box-shadow: 0 0 0 4px #dcfce7;
}

.ready .step.done .dot,
.ready .step.done + .step::before {
    background: #16a34a;
    border-color: #16a34a;
}

.step:not(.done):not(.current) .step-label {
    color: #9ca3af;
}

.step-label {
    font-size: 0.85rem;
    font-weight: 600;
    color: #374151;
}

@media (prefers-reduced-motion: no-preference) {
    .step.current:not(:last-child) .dot {
        animation: pulse 1.6s ease-in-out infinite;
    }
}

@keyframes pulse {
    50% {
        box-shadow: 0 0 0 7px #dbeafe;
    }
}

/* What they ordered */
.items {
    list-style: none;
    margin: 1.25rem 0 0;
    padding: 1rem 0 0;
    border-top: 1px solid #f3f4f6;
    text-align: left;
}

.item,
.total {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 0;
}

.item-name {
    display: block;
    font-weight: 600;
    color: #111827;
}

.item-options {
    display: block;
    font-size: 0.85rem;
    color: #6b7280;
}

.item-price {
    color: #374151;
    white-space: nowrap;
}

.total {
    margin-top: 4px;
    padding-top: 10px;
    border-top: 1px solid #f3f4f6;
    font-weight: 600;
    color: #111827;
}

/* How they'll hear about it */
.notify {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #f3f4f6;
}

.notify-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    box-sizing: border-box;
    padding: 12px;
    border: 1px solid #bfdbfe;
    border-radius: 10px;
    background: #eff6ff;
    color: #1d4ed8;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.notify-btn:hover:not(:disabled) {
    background: #dbeafe;
}

.notify-btn:disabled {
    opacity: 0.7;
    cursor: default;
}

.notify-on {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 10px;
    background: #f0fdf4;
    color: #166534;
    font-size: 0.9rem;
    text-align: left;
}

.notify-note {
    margin: 8px 0 0;
    font-size: 0.85rem;
    color: #6b7280;
}

.link-btn {
    flex: none;
    background: none;
    border: none;
    padding: 0;
    color: #166534;
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
}

/* Rewards nudge for guests */
.payment {
    margin-top: 1rem;
    padding: 0.9rem;
    border-radius: 12px;
    background: #f8fafc;
    border: 1px solid #e5e7eb;
    text-align: center;
}

.payment.paid {
    background: #ecfdf5;
    border-color: #a7f3d0;
}

.venmo-btn {
    display: block;
    padding: 12px;
    border-radius: 10px;
    background: #008cff;
    color: #fff;
    font-weight: 700;
    text-decoration: none;
}

.venmo-btn:hover {
    background: #0074d4;
}

.venmo-btn:focus-visible {
    outline: 3px solid #93c5fd;
    outline-offset: 2px;
}

.pay-text {
    margin: 0.5rem 0 0;
    color: #4b5563;
    font-size: 0.9rem;
}

.payment > .pay-text:first-child {
    margin-top: 0;
}

.pay-done {
    margin: 0;
    color: #065f46;
    font-weight: 600;
}

.rewards {
    margin-top: 1rem;
    padding: 1.25rem;
    border-radius: 16px;
    background: linear-gradient(135deg, #eff6ff, #eef2ff);
    border: 1px solid #dbeafe;
    text-align: center;
}

.rewards-tag {
    display: inline-block;
    margin: 0;
    padding: 2px 10px;
    border-radius: 999px;
    background: #dbeafe;
    color: #1d4ed8;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.rewards-title {
    margin: 0.5rem 0 0.25rem;
    font-size: 1.15rem;
    color: #111827;
}

.rewards-text {
    margin: 0;
    font-size: 0.9rem;
    color: #4b5563;
}

.punch {
    display: flex;
    justify-content: center;
    gap: 8px;
    margin: 1rem 0;
}

.slot {
    width: 34px;
    height: 34px;
    box-sizing: border-box;
    border-radius: 10px;
    border: 2px dashed #bfdbfe;
    background: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 0.6rem;
    font-weight: 700;
}

.slot.stamped {
    border: none;
    background: #3b82f6;
}

.slot.free {
    border-color: #fbbf24;
    color: #b45309;
}

.rewards-btn {
    display: block;
    padding: 12px;
    border-radius: 10px;
    background: #3b82f6;
    color: #fff;
    font-weight: 600;
    text-decoration: none;
}

.rewards-btn:hover {
    background: #2563eb;
}

.rewards-alt {
    margin: 10px 0 0;
    font-size: 0.85rem;
    color: #6b7280;
}

.rewards-alt a {
    color: #1d4ed8;
    font-weight: 600;
}

.new-order-btn {
    display: block;
    width: 100%;
    margin-top: 1rem;
    padding: 12px;
    border: 1px solid #d1d5db;
    border-radius: 10px;
    background: #fff;
    color: #374151;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.new-order-btn:hover {
    background: #f9fafb;
}

.brand-note {
    margin: 1rem 0 0;
    text-align: center;
    font-size: 0.85rem;
    color: #9ca3af;
}
</style>
