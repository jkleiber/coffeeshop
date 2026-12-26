<script setup>
import { ref } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { useCoffeeStore } from '../stores/coffeeStore'
import { useToastStore, describeError } from '../stores/toastStore'
import PhoneVerify from '../components/PhoneVerify.vue'
import { useRouter } from 'vue-router'
import router from '@/router'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'

const email = ref('')
const password = ref('')
const error = ref('')
const authStore = useAuthStore()
const coffeeStore = useCoffeeStore()
const toast = useToastStore()
const submitting = ref(false)

const handleLogin = async () => {
    error.value = ''
    submitting.value = true
    try {
        await authStore.login(email.value, password.value);
    } catch (err) {
        console.error('Login failed:', err)
        const { message, detail } = describeError(err)
        error.value = message
        toast.error('Login failed: ' + message, detail)
    } finally {
        submitting.value = false
    }
}
</script>

<template>
    <div class="login-container">
        <div class="login-card">
            <div class="login-header">
                <span class="emoji">🧋</span>
                <h1>Login</h1>
            </div>

            <form @submit.prevent="handleLogin">
                <div class="form-group">
                    <label>Email Address</label>
                    <input type="email" v-model="email" placeholder="name@email.com" required />
                </div>

                <div class="form-group">
                    <div class="label-row">
                        <label>Password</label>
                        <router-link :to="{ path: '/reset-password', query: email ? { email } : {} }"
                            class="forgot-link">Forgot password?</router-link>
                    </div>
                    <input type="password" v-model="password" placeholder="••••••••" required />
                </div>

                <button type="submit" :disabled="authStore.loading || submitting" class="login-btn">
                    {{ authStore.loading || submitting ? 'Signing in...' : 'Sign In' }}
                </button>
            </form>

            <p v-if="error" class="error-msg">{{ error }}</p>

            <template v-if="coffeeStore.features.phoneSignIn">
            <div class="divider"><span>or</span></div>
            <div class="phone-signin">
                <h3>Sign in with your phone</h3>
                <p>Track your order and see your punch card with just your number.</p>
                <PhoneVerify submit-label="Sign In" :after-verify="() => router.push(authStore.nextRoute())" />
            </div>
            </template>
        </div>
    </div>
</template>

<style scoped>
.label-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
}

.forgot-link {
    font-size: 0.85rem;
    color: #3b82f6;
    text-decoration: none;
    margin-bottom: 0.5rem;
}

.forgot-link:hover {
    text-decoration: underline;
}

.divider {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 24px 0 18px;
    color: #9ca3af;
    font-size: 0.85rem;
}

.divider::before,
.divider::after {
    content: '';
    flex: 1;
    border-top: 1px solid #e5e7eb;
}

.phone-signin h3 {
    margin: 0 0 4px;
    font-size: 1rem;
}

.phone-signin p {
    margin: 0 0 12px;
    color: #6b7280;
    font-size: 0.9rem;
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