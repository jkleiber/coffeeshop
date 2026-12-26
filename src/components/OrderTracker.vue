<script setup>
// The "waiting on your order" screen: where the order is, what's in it, and
// how the customer will hear that it's ready.
import { computed, ref, watch } from 'vue'
import { brand } from '../brand'
import { pushSupported, pushPermission, pushOrderIds, enablePush, disablePush } from '../push'
import { useToastStore } from '../stores/toastStore'

const props = defineProps({
    order: { type: Object, required: true },
    // Describes one item's options, e.g. "hot | Oat Milk"
    describe: { type: Function, required: true },
})
const emit = defineEmits(['new-order'])
const toast = useToastStore()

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
                    <span class="item-price">{{ item.price < 0.01 ? 'Free' : money(item.price) }}</span>
                </li>
                <li class="total">
                    <span>Total</span>
                    <span>{{ money(order.price) }}</span>
                </li>
            </ul>

            <div v-if="!isReady" class="notify">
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
