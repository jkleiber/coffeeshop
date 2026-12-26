<template>
    <div class="profile-container">
        <div class="profile-card">
            <div class="profile-header">
                <div class="avatar-circle">
                    {{ authStore.userName.charAt(0).toUpperCase() }}
                </div>
                <h2>{{ authStore.userName }}</h2>
                <span v-if="authStore.isEmployee" class="role-badge">Verified Barista</span>
                <span v-else-if="authStore.isGuest" class="role-badge guest">Phone Guest</span>
                <span v-else class="role-badge">Premium Member</span>
            </div>

            <div class="profile-info">
                <div v-if="!authStore.isGuest" class="info-row">
                    <label>Email</label>
                    <p>{{ authStore.user?.email }}</p>
                </div>
                <div v-if="authStore.phoneNumber || coffeeStore.features.phoneSignIn" class="info-row">
                    <label>Phone</label>
                    <p v-if="authStore.phoneNumber">{{ formatPhone(authStore.phoneNumber) }}</p>
                    <button v-else-if="!addingPhone" class="link-btn" @click="addingPhone = true">Add phone number</button>
                </div>
                <div v-if="addingPhone && !authStore.phoneNumber" class="add-phone">
                    <p><template v-if="coffeeStore.features.readyTexts">Get a text when your drink is ready. </template>If
                        you've ordered with this number before, those drinks move to your account.</p>
                    <PhoneVerify mode="link" submit-label="Add" :after-verify="onPhoneLinked" />
                </div>
                <div class="info-row">
                    <label>Drinks Ordered</label>
                    <p>{{ authStore.drinkCount }}</p>
                </div>
            </div>

            <div class="loyalty-card">
                <div class="card-header">
                    <h2>Your Coffee Passport</h2>
                    <p>Buy 5, get the 6th free!</p>
                </div>
                <div class="stamp-grid">
                    <div v-for="i in 6" :key="i" class="stamp-slot" :class="{
                        'filled': i <= currentProgress,
                        'is-reward': i === 6,
                        'reward-ready': i === 6 && currentProgress === 5
                    }">
                        <span v-if="i <= currentProgress && i < 6">🧋</span>
                        <span v-if="i === 6 && currentProgress < 5">🎁</span>
                        <span v-if="i === 6 && currentProgress === 5">✨</span>
                    </div>
                </div>
            </div>

            <div v-if="authStore.isGuest" class="upgrade">
                <p>Signed in with your phone. <router-link to="/register">Create an account</router-link> to also
                    sign in with email. Your drinks and punch card come with you.</p>
            </div>

            <div v-if="pastOrders.length" class="order-history">
                <h3>Your orders</h3>
                <ul>
                    <li v-for="order in pastOrders" :key="order.id">
                        <span>{{ new Date(order.createdAt).toLocaleDateString() }}</span>
                        <span class="order-items">{{ order.items.map(i => i.name).join(', ') }}</span>
                        <span class="order-status">{{ order.status }}</span>
                    </li>
                </ul>
            </div>

            <div class="actions">
                <button @click="authStore.logout" class="logout-btn">
                    Sign Out
                </button>
            </div>

            <div v-if="!authStore.isEmployee" class="delete-account">
                <button v-if="!confirmingDelete" type="button" class="link-btn danger" @click="confirmingDelete = true">
                    Delete account
                </button>
                <div v-else class="delete-confirm" role="alertdialog" aria-labelledby="delete-title">
                    <p id="delete-title"><strong>Delete your account?</strong></p>
                    <p>This removes your name, email, phone number and loyalty points, and signs you out. Orders you
                        placed stay in the shop's records without your name. This can't be undone.</p>
                    <div class="delete-buttons">
                        <button type="button" class="secondary-btn" :disabled="deleting" @click="confirmingDelete = false">
                            Cancel
                        </button>
                        <button type="button" class="logout-btn" :disabled="deleting" @click="deleteAccount">
                            {{ deleting ? 'Deleting…' : 'Delete my account' }}
                        </button>
                    </div>
                </div>
            </div>

            <p v-if="message" class="success-msg">{{ message }}</p>
        </div>
    </div>
</template>
  
<script setup>
import { ref, computed, watch } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { useCoffeeStore } from '../stores/coffeeStore'
import { useToastStore } from '../stores/toastStore'
import PhoneVerify from '../components/PhoneVerify.vue'
import { formatPhone } from '../api'
import { auth } from '../firebase'

const authStore = useAuthStore()
const message = ref('')
const coffeeStore = useCoffeeStore()
const toast = useToastStore()
const addingPhone = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)

const deleteAccount = async () => {
    deleting.value = true
    try {
        await authStore.deleteAccount()
        toast.success('Your account was deleted.')
    } catch (err) {
        toast.error("Couldn't delete your account", err.message)
        deleting.value = false
    }
}

watch(() => authStore.user?.uid, (uid) => coffeeStore.listenToMyOrders(uid), { immediate: true })
const pastOrders = computed(() => coffeeStore.myOrders.slice(0, 10))

const onPhoneLinked = (result) => {
    addingPhone.value = false
    const merged = result?.merged
    toast.success(merged && (merged.orders || merged.drinks)
        ? `Phone added. Brought over ${merged.orders} order(s) and ${merged.drinks} drink(s).`
        : coffeeStore.features.readyTexts ? 'Phone added. You can now get texts when your drink is ready.' : 'Phone added.')
}

const currentProgress = computed(() => authStore.drinkCount % 6);

</script>
  
<style scoped>
.profile-container {
    display: flex;
    justify-content: center;
    padding: 40px 20px;
}

.profile-card {
    background: white;
    width: 100%;
    max-width: 450px;
    padding: 2rem;
    border-radius: 16px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
    text-align: center;
}

.avatar-circle {
    width: 80px;
    height: 80px;
    background: #3b82f6;
    color: white;
    font-size: 2rem;
    font-weight: bold;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    margin: 0 auto 1rem;
}

.role-badge.guest {
    background: #fef3c7;
    color: #92400e;
}

.link-btn {
    background: none;
    border: none;
    padding: 0;
    color: #3b82f6;
    font-weight: 600;
    cursor: pointer;
}

.add-phone,
.upgrade {
    text-align: left;
    background: #eff6ff;
    border-radius: 10px;
    padding: 12px;
    margin: 0 0 16px;
    font-size: 0.9rem;
    color: #374151;
}

.add-phone p,
.upgrade p {
    margin: 0 0 10px;
}

.upgrade p {
    margin: 0;
}

.order-history {
    text-align: left;
    margin: 20px 0;
}

.order-history h3 {
    margin: 0 0 8px;
    font-size: 1rem;
}

.order-history ul {
    list-style: none;
    padding: 0;
    margin: 0;
}

.order-history li {
    display: flex;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid #f3f4f6;
    font-size: 0.85rem;
}

.order-items {
    flex: 1;
    color: #374151;
}

.order-status {
    color: #6b7280;
}

.role-badge {
    background: #e0f2fe;
    color: #0369a1;
    padding: 4px 12px;
    border-radius: 20px;
    font-size: 0.8rem;
    font-weight: 600;
}

.profile-info {
    text-align: left;
    margin: 2rem 0;
    border-top: 1px solid #eee;
    padding-top: 1rem;
}

.info-row {
    margin-bottom: 1rem;
}

.info-row label {
    font-size: 0.75rem;
    color: #666;
    text-transform: uppercase;
    display: block;
}

.info-row p,
.info-row code {
    font-size: 1rem;
    margin: 0;
    color: #1a1a1a;
}

.actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
}


.logout-btn {
    background: #ef4444;
    color: white;
    border: none;
    padding: 12px;
    border-radius: 8px;
    cursor: pointer;
}

.delete-account {
    margin-top: 1.5rem;
}

.link-btn.danger {
    color: #dc2626;
}

.delete-confirm {
    text-align: left;
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 10px;
    padding: 1rem;
    font-size: 0.9rem;
    color: #374151;
}

.delete-confirm p {
    margin: 0 0 0.75rem;
}

.delete-buttons {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
}

.secondary-btn {
    background: #f3f4f6;
    color: #374151;
    border: none;
    padding: 12px;
    border-radius: 8px;
    cursor: pointer;
}

.success-msg {
    color: #10b981;
    margin-top: 1rem;
    font-size: 0.9rem;
}

.loyalty-card {
    background: linear-gradient(135deg, #6366f1 0%, #3b82f6 100%);
    color: white;
    padding: 2rem;
    border-radius: 20px;
    box-shadow: 0 10px 30px rgba(59, 130, 246, 0.3);
    text-align: center;
    margin: 2rem 0;
}

.stamp-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 15px;
    margin: 2rem 0;
}

.stamp-slot {
    aspect-ratio: 1;
    background: rgba(255, 255, 255, 0.2);
    border: 2px dashed rgba(255, 255, 255, 0.4);
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.5rem;
    transition: all 0.3s ease;
}

.stamp-slot.filled {
    background: white;
    border-style: solid;
    transform: rotate(-5deg);
}

.stamp-slot.is-reward {
    border-color: #fbbf24;
    background: rgba(251, 191, 36, 0.1);
}

.stamp-slot.reward-ready {
    background: #fbbf24;
    border-style: solid;
    animation: pulse 1.5s infinite;
}

@keyframes pulse {
    0% {
        transform: scale(1);
    }

    50% {
        transform: scale(1.05);
    }

    100% {
        transform: scale(1);
    }
}
</style>