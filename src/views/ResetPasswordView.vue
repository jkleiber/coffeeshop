<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/authStore'
import { useCoffeeStore } from '../stores/coffeeStore'
import { useToastStore, describeError } from '../stores/toastStore'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const coffeeStore = useCoffeeStore()
const toast = useToastStore()

// The reset email links here with ?mode=resetPassword&oobCode=...
const code = computed(() => (route.query.mode ?? 'resetPassword') === 'resetPassword' ? route.query.oobCode : null)

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const sentTo = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const codeEmail = ref('')
const checking = ref(!!code.value)
const linkProblem = ref('')
const submitting = ref(false)
const error = ref('')

const fail = (err, prefix) => {
    console.error(prefix, err)
    const { message, detail } = describeError(err)
    error.value = message
    toast.error(`${prefix}: ${message}`, detail)
}

onMounted(async () => {
    if (route.query.oobCode && !code.value) {
        linkProblem.value = "This link isn't for resetting a password."
        checking.value = false
        return
    }
    if (!code.value) return
    try {
        codeEmail.value = await authStore.checkPasswordResetCode(code.value)
    } catch (err) {
        linkProblem.value = describeError(err).message
    } finally {
        checking.value = false
    }
})

const sendLink = async () => {
    error.value = ''
    submitting.value = true
    try {
        await authStore.requestPasswordReset(email.value.trim())
        sentTo.value = email.value.trim()
    } catch (err) {
        fail(err, "Couldn't send the reset email")
    } finally {
        submitting.value = false
    }
}

const saveNewPassword = async () => {
    error.value = ''
    if (newPassword.value.length < 6) return (error.value = 'Password must be at least 6 characters.')
    if (newPassword.value !== confirmPassword.value) return (error.value = "Passwords don't match.")
    submitting.value = true
    try {
        await authStore.resetPassword(code.value, newPassword.value)
        toast.success('Password changed. You are signed in.')
    } catch (err) {
        fail(err, "Couldn't change the password")
    } finally {
        submitting.value = false
    }
}

const requestNewLink = () => {
    linkProblem.value = ''
    error.value = ''
    router.replace('/reset-password')
}
</script>

<template>
    <div class="login-container">
        <div class="login-card">
            <div class="login-header">
                <span class="emoji">🔑</span>
                <h1>{{ code && !linkProblem ? 'Choose a new password' : 'Reset your password' }}</h1>
            </div>

            <!-- Opened from the email: choose a new password -->
            <template v-if="code && !linkProblem">
                <p v-if="checking" class="note">Checking your link…</p>
                <form v-else @submit.prevent="saveNewPassword">
                    <p class="note">For <strong>{{ codeEmail }}</strong></p>
                    <div class="form-group">
                        <label>New password</label>
                        <input type="password" v-model="newPassword" placeholder="Min. 6 characters"
                            autocomplete="new-password" required />
                    </div>
                    <div class="form-group">
                        <label>Confirm new password</label>
                        <input type="password" v-model="confirmPassword" placeholder="Repeat your password"
                            autocomplete="new-password" required />
                    </div>
                    <button type="submit" :disabled="submitting" class="login-btn">
                        {{ submitting ? 'Saving…' : 'Save and sign in' }}
                    </button>
                </form>
            </template>

            <!-- Expired, used or wrong kind of link -->
            <template v-else-if="linkProblem">
                <p class="error-msg">{{ linkProblem }}</p>
                <button type="button" class="login-btn" @click="requestNewLink">Request a new link</button>
            </template>

            <!-- Email sent -->
            <template v-else-if="sentTo">
                <p class="note">If there's an account for <strong>{{ sentTo }}</strong>, we sent it a link to reset
                    the password. It can take a minute, so check your spam folder too.</p>
                <button type="button" class="link-btn" :disabled="submitting" @click="sendLink">Send it again</button>
            </template>

            <!-- Ask for the email -->
            <form v-else @submit.prevent="sendLink">
                <p class="note">Enter your account's email and we'll send you a link to choose a new password.</p>
                <div class="form-group">
                    <label>Email Address</label>
                    <input type="email" v-model="email" placeholder="name@email.com" autocomplete="email" required />
                </div>
                <button type="submit" :disabled="submitting" class="login-btn">
                    {{ submitting ? 'Sending…' : 'Send reset link' }}
                </button>
                <p v-if="coffeeStore.features.phoneSignIn" class="note small">
                    Signed up with just your phone? There's no password to reset:
                    <router-link to="/login">sign in with your phone</router-link> instead.
                </p>
            </form>

            <p v-if="error" class="error-msg">{{ error }}</p>
            <p class="footer-text"><router-link to="/login">Back to sign in</router-link></p>
        </div>
    </div>
</template>

<style scoped>
.note {
    color: #4b5563;
    font-size: 0.95rem;
    line-height: 1.5;
    margin: 0 0 1.25rem;
}

.note.small {
    font-size: 0.85rem;
    color: #6b7280;
    margin: 1.25rem 0 0;
}

.note a,
.footer-text a {
    color: #3b82f6;
    text-decoration: none;
}

.footer-text {
    text-align: center;
    margin: 1.5rem 0 0;
    font-size: 0.9rem;
}

.error-msg {
    color: #dc2626;
    font-size: 0.9rem;
    margin: 1rem 0;
}

.link-btn {
    background: none;
    border: none;
    padding: 0;
    color: #3b82f6;
    font-size: 0.95rem;
    cursor: pointer;
}

.link-btn:disabled {
    color: #9ca3af;
}

.login-container {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 80vh;
    padding: 20px;
}

.login-card {
    background: white;
    width: 100%;
    max-width: 400px;
    padding: 2.5rem;
    border-radius: 16px;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.05);
    border: 1px solid #f0f0f0;
}

.login-header {
    text-align: center;
    margin-bottom: 2rem;
}

.login-header .emoji {
    font-size: 3rem;
    display: block;
    margin-bottom: 1rem;
}

.login-header h1 {
    font-size: 1.5rem;
    color: #1a1a1a;
    margin: 0;
}

.login-header p {
    color: #666;
    font-size: 0.9rem;
    margin-top: 0.5rem;
}

.form-group {
    margin-bottom: 1.5rem;
}

.form-group label {
    display: block;
    font-size: 0.85rem;
    font-weight: 600;
    color: #444;
    margin-bottom: 0.5rem;
}

input {
    width: 100%;
    padding: 12px 16px;
    border: 1.5px solid #e0e0e0;
    border-radius: 8px;
    font-size: 1rem;
    transition: border-color 0.2s;
    box-sizing: border-box;
    /* Crucial for padding! */
}

input:focus {
    outline: none;
    border-color: #3b82f6;
    background-color: #f8faff;
}

.login-btn {
    width: 100%;
    background: #1a1a1a;
    color: white;
    padding: 14px;
    border: none;
    border-radius: 8px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 0.2s;
}

.login-btn:hover {
    opacity: 0.9;
}

.login-btn:disabled {
    background: #ccc;
}
</style>