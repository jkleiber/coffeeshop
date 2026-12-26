<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { formatPhone } from '../api'

// Every registered account, with its punch card progress and drinks ordered.
// Admins only (firestore.rules lets admins read every users doc).
const REWARD_EVERY = 6 // buy 5, the 6th is free (see computeItemPrice)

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
                role: u.role,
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
</script>

<template>
    <section class="customers">
        <h3>Customers</h3>
        <p class="hint">Everyone with an account, how close they are to a free drink, and how many drinks
            they've ordered. Tap a column to sort; tap again to reverse.</p>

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
                    <tr v-for="u in sorted" :key="u.id">
                        <td class="name">
                            <span class="who-line">
                                <span class="who">{{ u.name || u.contact || 'No name' }}</span>
                                <span v-if="roleLabel(u)" class="badge">{{ roleLabel(u) }}</span>
                            </span>
                            <span v-if="u.name && u.contact" class="contact">{{ u.contact }}</span>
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
    min-width: 0;
    overflow-wrap: anywhere;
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

.footnote {
    margin: 0;
    padding: 8px 12px;
    border-top: 1px solid #f3f4f6;
    color: #9ca3af;
    font-size: 0.78rem;
}
</style>
