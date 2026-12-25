<script setup>
// Phone number + texted code. mode="signin" signs in (as a phone guest when the
// number is new); mode="link" adds the number to the signed-in account.
import { ref, computed } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { formatPhone } from '../api'

const props = defineProps({
    mode: { type: String, default: 'signin' },
    // Name to use for a new phone guest (e.g. typed at checkout); asked for when missing
    name: { type: String, default: '' },
    submitLabel: { type: String, default: 'Verify' },
    // Called with the result once verified. A callback, not an event: verifying
    // signs the customer in, which often removes this component from the page
    // before an event could be delivered.
    afterVerify: { type: Function, default: null },
})

const authStore = useAuthStore()
const phoneInput = ref('')
const sentTo = ref(null) // normalized number the code went to
const code = ref('')
const askedName = ref('')
const needsName = ref(false)
const busy = ref(false)
const error = ref('')

const nameToSend = computed(() => (askedName.value || props.name).trim())

const run = async (action) => {
    error.value = ''
    busy.value = true
    try {
        await action()
    } catch (err) {
        if (err.code === 'name-required') {
            needsName.value = true
            error.value = ''
        } else {
            error.value = err.message
        }
    } finally {
        busy.value = false
    }
}

const sendCode = () => run(async () => {
    sentTo.value = await authStore.sendPhoneCode(phoneInput.value)
    code.value = ''
})

const verify = () => run(async () => {
    if (needsName.value && !nameToSend.value) {
        error.value = 'Enter your name.'
        return
    }
    const result = props.mode === 'link'
        ? await authStore.linkPhone(sentTo.value, code.value)
        : await authStore.signInWithPhone(sentTo.value, code.value, nameToSend.value)
    props.afterVerify?.(result)
})

const startOver = () => {
    sentTo.value = null
    code.value = ''
    needsName.value = false
    error.value = ''
}
</script>

<template>
    <div class="phone-verify">
        <form v-if="!sentTo" class="pv-row" @submit.prevent="sendCode">
            <input v-model="phoneInput" type="tel" inputmode="tel" autocomplete="tel" placeholder="(555) 123-4567"
                aria-label="Phone number" required />
            <button type="submit" class="pv-btn" :disabled="busy || !phoneInput.trim()">
                {{ busy ? 'Sending…' : 'Text me a code' }}
            </button>
        </form>

        <form v-else @submit.prevent="verify">
            <p class="pv-hint">
                We texted a code to <strong>{{ formatPhone(sentTo) }}</strong>.
                <button type="button" class="pv-link" @click="startOver">Change number</button>
            </p>
            <input v-if="needsName" v-model="askedName" class="pv-full" placeholder="Your name (for your orders)"
                aria-label="Your name" autocomplete="name" />
            <div class="pv-row">
                <input v-model="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code"
                    aria-label="Verification code" maxlength="10" required />
                <button type="submit" class="pv-btn" :disabled="busy || !code.trim()">
                    {{ busy ? 'Checking…' : submitLabel }}
                </button>
            </div>
            <button type="button" class="pv-link" :disabled="busy" @click="sendCode">Send a new code</button>
        </form>

        <p v-if="error" class="pv-error" role="alert">{{ error }}</p>
    </div>
</template>

<style scoped>
.phone-verify {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.pv-row {
    display: flex;
    gap: 8px;
}

.pv-row input {
    flex: 1;
    min-width: 0;
}

.pv-full {
    width: 100%;
    box-sizing: border-box;
    margin-bottom: 8px;
}

.pv-btn {
    background: #3b82f6;
    color: white;
    border: none;
    cursor: pointer;
    white-space: nowrap;
}

.pv-btn:disabled {
    background: #9ca3af;
    cursor: default;
}

.pv-hint {
    margin: 0 0 8px;
    font-size: 0.9rem;
    color: #4b5563;
}

.pv-link {
    background: none;
    border: none;
    padding: 0;
    color: #3b82f6;
    font-weight: 600;
    font-size: 0.85rem;
    cursor: pointer;
    align-self: flex-start;
}

.pv-error {
    margin: 0;
    color: #b91c1c;
    font-size: 0.9rem;
}
</style>
