<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { callApi, formatPhone } from '../api'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'

// Every registered account, with its punch card progress and drinks ordered.
// Admins only (firestore.rules lets admins read every users doc).
const REWARD_EVERY = 6 // buy 5, the 6th is free (see computeItemPrice)
const NAME_MAX = 80
const ROLE_OPTIONS = [
    { value: 'customer', label: 'Customer' },
    { value: 'employee', label: 'Staff' },
    { value: 'admin', label: 'Admin' },
]

const authStore = useAuthStore()
const toast = useToastStore()

const users = ref([])
const loaded = ref(false)
const failed = ref('')
let unsubscribe = null

onMounted(() => {
    unsubscribe = onSnapshot(collection(db, 'users'), (snap) => {
        users.value = snap.docs.map((d) => {
            const u = d.data()
            const total = Number.isFinite(u.drinkCount) ? Math.max(0, u.drinkCount) : 0
            return {
                id: d.id,
                name: (u.name || '').trim(),
                contact: u.email || (u.phoneNumber ? formatPhone(u.phoneNumber) : ''),
                rawName: u.name || '',
                role: ROLE_OPTIONS.some((r) => r.value === u.role) ? u.role : 'customer',
                phoneOnly: !!u.guest,
                total,
                progress: total % REWARD_EVERY, // stamps toward the next free drink, 0–5
            }
        })
        loaded.value = true
        failed.value = ''
    }, (err) => {
        failed.value = err.message
        loaded.value = true
    })
})
onUnmounted(() => unsubscribe?.())

const COLUMNS = [
    { key: 'name', label: 'Name', firstDir: 'asc' },
    { key: 'progress', label: 'Free drink', firstDir: 'desc' },
    { key: 'total', label: 'Drinks', firstDir: 'desc' },
]
const sortKey = ref('name')
const sortDir = ref('asc')

const sortBy = (col) => {
    if (sortKey.value === col.key) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
    else { sortKey.value = col.key; sortDir.value = col.firstDir }
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
const byName = (a, b) => {
    // Accounts without a name sort after named ones either way
    if (!a.name !== !b.name) return a.name ? -1 : 1
    return collator.compare(a.name || a.contact, b.name || b.contact)
}

const sorted = computed(() => {
    const sign = sortDir.value === 'asc' ? 1 : -1
    const key = sortKey.value
    return [...users.value].sort((a, b) => {
        if (key === 'name') {
            if (!a.name !== !b.name) return a.name ? -1 : 1
            return sign * byName(a, b)
        }
        return sign * (a[key] - b[key]) || byName(a, b)
    })
})

const ariaSort = (key) => (sortKey.value === key ? (sortDir.value === 'asc' ? 'ascending' : 'descending') : 'none')
const progressLabel = (u) => u.progress === REWARD_EVERY - 1
    ? 'Next drink is free'
    : `${u.progress} of ${REWARD_EVERY - 1} toward a free drink`
const roleLabel = (u) => (u.role === 'admin' ? 'Admin' : u.role === 'employee' ? 'Staff' : '')
const displayName = (u) => u.name || u.contact || 'No name'

// Managing one account: opens a panel under its row
const openId = ref(null)
const draftName = ref('')
const confirmingDelete = ref(false)
const busy = ref('') // 'name' | 'role' | 'delete'
const isSelf = (u) => u.id === authStore.user?.uid

const toggle = async (u) => {
    if (openId.value === u.id) { openId.value = null; return }
    openId.value = u.id
    draftName.value = u.rawName
    confirmingDelete.value = false
    await nextTick()
    document.getElementById(`name-${u.id}`)?.focus()
}

const run = async (what, fn) => {
    busy.value = what
    try { await fn() } finally { busy.value = '' }
}

const saveName = (u) => run('name', async () => {
    const name = draftName.value.trim()
    try {
        await callApi('admin/rename-user', { uid: u.id, name })
        if (isSelf(u)) await authStore.reloadProfile()
        toast.success(`Renamed to ${name}.`)
    } catch (err) {
        toast.error("Couldn't change the name", err.message)
    }
})

const setRole = (u, role) => {
    if (role === u.role || busy.value) return
    return run('role', async () => {
        try {
            await callApi('admin/set-role', { uid: u.id, role })
            const label = ROLE_OPTIONS.find((r) => r.value === role).label.toLowerCase()
            toast.success(`${displayName(u)} is now ${role === 'admin' ? 'an' : 'a'} ${label === 'staff' ? 'staff member' : label}.`)
        } catch (err) {
            toast.error("Couldn't change the role", err.message)
        }
    })
}

const deleteUser = (u) => run('delete', async () => {
    try {
        const { orders } = await callApi('admin/delete-user', { uid: u.id })
        openId.value = null
        toast.success(`Deleted ${displayName(u)}'s account.${orders ? ` ${orders === 1 ? 'Their past order stays' : `Their ${orders} past orders stay`}, without their name.` : ''}`)
    } catch (err) {
        toast.error("Couldn't delete the account", err.message)
    }
})
</script>

<template>
    <section class="customers">
        <h3>Customers</h3>
        <p class="hint">Everyone with an account, how close they are to a free drink, and how many drinks
            they've ordered. Tap a column to sort; tap again to reverse. Tap a name to rename the account,
            change their role, or delete it.</p>

        <p v-if="!loaded" class="hint">Loading…</p>
        <p v-else-if="failed" class="error">Couldn't load customers: {{ failed }}</p>
        <p v-else-if="!users.length" class="hint">No accounts yet.</p>
        <div v-else class="table-card">
            <table>
                <thead>
                    <tr>
                        <th v-for="col in COLUMNS" :key="col.key" :class="col.key" :aria-sort="ariaSort(col.key)"
                            scope="col">
                            <button type="button" class="sort" @click="sortBy(col)">
                                {{ col.label }}
                                <span class="arrow" :class="{ active: sortKey === col.key }" aria-hidden="true">
                                    {{ sortKey === col.key && sortDir === 'asc' ? '▲' : '▼' }}
                                </span>
                            </button>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <template v-for="u in sorted" :key="u.id">
                    <tr :class="{ open: openId === u.id }">
                        <td class="name">
                            <button type="button" class="manage" :aria-expanded="openId === u.id"
                                :aria-controls="`manage-${u.id}`" @click="toggle(u)">
                                <span class="who-line">
                                    <span class="who">{{ displayName(u) }}</span>
                                    <span v-if="roleLabel(u)" class="badge">{{ roleLabel(u) }}</span>
                                    <span v-if="isSelf(u)" class="badge you">You</span>
                                </span>
                                <span v-if="u.name && u.contact" class="contact">{{ u.contact }}</span>
                            </button>
                        </td>
                        <td class="progress">
                            <span class="dots" role="img" :aria-label="progressLabel(u)" :title="progressLabel(u)">
                                <span v-for="i in REWARD_EVERY - 1" :key="i" class="dot"
                                    :class="{ on: i <= u.progress }"></span>
                                <span class="dot free" :class="{ on: u.progress === REWARD_EVERY - 1 }"></span>
                            </span>
                            <span class="count">{{ u.progress }}/{{ REWARD_EVERY - 1 }}</span>
                        </td>
                        <td class="total">{{ u.total }}</td>
                    </tr>
                    <tr v-if="openId === u.id" class="panel-row">
                        <td colspan="3">
                            <div :id="`manage-${u.id}`" class="panel">
                                <form class="field" @submit.prevent="saveName(u)">
                                    <label :for="`name-${u.id}`">Name</label>
                                    <div class="inline">
                                        <input :id="`name-${u.id}`" v-model="draftName" :maxlength="NAME_MAX"
                                            autocomplete="off" placeholder="Full name" />
                                        <button type="submit" class="btn primary"
                                            :disabled="!!busy || !draftName.trim() || draftName.trim() === u.rawName">
                                            {{ busy === 'name' ? 'Saving…' : 'Save' }}
                                        </button>
                                    </div>
                                </form>

                                <div class="field">
                                    <span class="label" :id="`role-${u.id}`">Role</span>
                                    <div class="segmented" role="radiogroup" :aria-labelledby="`role-${u.id}`">
                                        <button v-for="r in ROLE_OPTIONS" :key="r.value" type="button" role="radio"
                                            :aria-checked="u.role === r.value" :class="{ on: u.role === r.value }"
                                            :disabled="isSelf(u) || !!busy" @click="setRole(u, r.value)">
                                            {{ r.label }}
                                        </button>
                                    </div>
                                    <p class="note">{{ isSelf(u) ? "You can't change your own role."
                                        : 'Staff can use the cashier and kitchen screens. Admins can also change the menu and settings.' }}</p>
                                </div>

                                <div class="field danger-zone">
                                    <template v-if="isSelf(u)">
                                        <p class="note">To delete your own account, change your role from another admin account first.</p>
                                    </template>
                                    <template v-else-if="u.role === 'admin'">
                                        <p class="note">Admin accounts can't be deleted. Change their role first.</p>
                                    </template>
                                    <template v-else-if="!confirmingDelete">
                                        <button type="button" class="btn danger-outline" :disabled="!!busy"
                                            @click="confirmingDelete = true">Delete account</button>
                                    </template>
                                    <template v-else>
                                        <p class="note warn">Delete {{ displayName(u) }}'s account? Their sign-in, punch
                                            card and contact details are removed for good. Past orders stay, without
                                            their name.</p>
                                        <div class="inline">
                                            <button type="button" class="btn danger" :disabled="!!busy"
                                                @click="deleteUser(u)">{{ busy === 'delete' ? 'Deleting…' : 'Delete for good' }}</button>
                                            <button type="button" class="btn" :disabled="!!busy"
                                                @click="confirmingDelete = false">Cancel</button>
                                        </div>
                                    </template>
                                </div>
                            </div>
                        </td>
                    </tr>
                    </template>
                </tbody>
            </table>
            <p class="footnote">{{ users.length }} {{ users.length === 1 ? 'account' : 'accounts' }} · a gold dot
                means their next drink is free</p>
        </div>
    </section>
</template>

<style scoped>
.customers {
    margin-top: 32px;
}

h3 {
    margin: 0 0 6px;
}

.hint {
    color: #666;
    font-size: 0.9rem;
    margin: 0 0 15px;
}

.error {
    color: #b91c1c;
    font-size: 0.9rem;
}

.table-card {
    background: #fff;
    border: 1px solid #ddd;
    border-radius: 10px;
    overflow: hidden;
}

table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92rem;
}

th {
    padding: 0;
    background: #f9fafb;
    border-bottom: 1px solid #e5e7eb;
    text-align: left;
}

th.progress,
th.total {
    text-align: right;
}

.sort {
    width: 100%;
    padding: 10px 12px;
    background: none;
    border: none;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #6b7280;
    text-align: inherit;
    cursor: pointer;
    white-space: nowrap;
}

.sort:hover,
th[aria-sort='ascending'] .sort,
th[aria-sort='descending'] .sort {
    color: #111827;
}

.sort:focus-visible {
    outline: 2px solid #3b82f6;
    outline-offset: -2px;
}

.arrow {
    font-size: 0.6rem;
    margin-left: 2px;
    opacity: 0.25;
}

.arrow.active {
    opacity: 1;
    color: #3b82f6;
}

td {
    padding: 10px 12px;
    border-bottom: 1px solid #f3f4f6;
    vertical-align: middle;
}

tbody tr:last-child td {
    border-bottom: none;
}

.name {
    overflow-wrap: break-word;
}

.who {
    font-weight: 600;
    color: #111827;
}

.who-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 6px;
}

.badge {
    padding: 1px 6px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    font-size: 0.7rem;
    font-weight: 600;
}

.contact {
    display: block;
    color: #6b7280;
    font-size: 0.8rem;
}

.progress {
    text-align: right;
    white-space: nowrap;
}

.dots {
    display: inline-flex;
    gap: 3px;
    vertical-align: middle;
}

.dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #e5e7eb;
}

.dot.on {
    background: #3b82f6;
}

.dot.free {
    background: #fff;
    box-shadow: inset 0 0 0 1.5px #fbbf24;
}

.dot.free.on {
    background: #fbbf24;
}

.count {
    display: inline-block;
    min-width: 2.2em;
    margin-left: 6px;
    color: #6b7280;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
}

.total {
    text-align: right;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

.manage {
    display: block;
    width: 100%;
    padding: 0;
    background: none;
    border: none;
    font: inherit;
    text-align: left;
    color: inherit;
    cursor: pointer;
}

.manage:hover .who {
    color: #2563eb;
    text-decoration: underline;
    text-underline-offset: 2px;
}

.manage:focus-visible {
    outline: 2px solid #3b82f6;
    outline-offset: 2px;
    border-radius: 4px;
}

.badge.you {
    background: #f3f4f6;
    color: #4b5563;
}

tr.open td {
    background: #f8fafc;
    border-bottom: none;
}

.panel-row td {
    padding: 0 12px 14px;
    background: #f8fafc;
}

.panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 14px;
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
}

.field label,
.field .label {
    display: block;
    margin-bottom: 6px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #6b7280;
}

.inline {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
}

.inline input {
    flex: 1 1 160px;
    min-width: 0;
    padding: 9px 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
}

.btn {
    padding: 9px 14px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    background: #fff;
    color: #374151;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.btn:disabled {
    opacity: 0.55;
    cursor: default;
}

.btn.primary {
    background: #3b82f6;
    border-color: #3b82f6;
    color: #fff;
}

.btn.danger {
    background: #dc2626;
    border-color: #dc2626;
    color: #fff;
}

.btn.danger-outline {
    border-color: #fecaca;
    color: #b91c1c;
}

.segmented {
    display: inline-flex;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    overflow: hidden;
}

.segmented button {
    margin: 0;
    padding: 8px 14px;
    background: #fff;
    border: none;
    border-radius: 0;
    border-left: 1px solid #d1d5db;
    box-shadow: none;
    font: inherit;
    font-size: 0.9rem;
    color: #374151;
    cursor: pointer;
}

.segmented button:first-child {
    border-left: none;
}

.segmented button.on {
    background: #3b82f6;
    color: #fff;
    font-weight: 600;
}

.segmented button:disabled:not(.on) {
    color: #9ca3af;
    cursor: default;
}

.segmented button:disabled {
    cursor: default;
}

.note {
    margin: 6px 0 0;
    color: #6b7280;
    font-size: 0.82rem;
}

.danger-zone {
    padding-top: 12px;
    border-top: 1px solid #f3f4f6;
}

.danger-zone > .note:first-child {
    margin-top: 0;
}

.note.warn {
    margin: 0 0 10px;
    color: #991b1b;
}

.footnote {
    margin: 0;
    padding: 8px 12px;
    border-top: 1px solid #f3f4f6;
    color: #9ca3af;
    font-size: 0.78rem;
}
</style>
