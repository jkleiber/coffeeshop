<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { collection, query, orderBy, onSnapshot, doc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { roundCents } from '../pricing'

// One row per shop session, saved when staff close the shop (src/reports.js).
// Staff and admins see them; admins can correct or delete them.
const authStore = useAuthStore()
const toast = useToastStore()

const reports = ref([])
const loaded = ref(false)
const failed = ref('')
let unsubscribe = null
onMounted(() => {
    unsubscribe = onSnapshot(query(collection(db, 'reports'), orderBy('closedAt', 'desc')), (snap) => {
        reports.value = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        loaded.value = true
        failed.value = ''
    }, (err) => { failed.value = err.message; loaded.value = true })
})
onUnmounted(() => unsubscribe?.())

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`
const num = (n) => Number(n) || 0
const freeOf = (r) => Math.max(0, num(r.drinksMade) - num(r.drinksSold))
const totalOf = (r) => roundCents(num(r.cashRevenue) + num(r.venmoRevenue))
const day = (ms) => new Date(ms).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const hours = (r) => (r.openedAt ? `${time(r.openedAt)} – ${time(r.closedAt)}` : `Closed ${time(r.closedAt)}`)

const totals = computed(() => reports.value.reduce((t, r) => ({
    drinksMade: t.drinksMade + num(r.drinksMade),
    drinksSold: t.drinksSold + num(r.drinksSold),
    cash: roundCents(t.cash + num(r.cashRevenue)),
    venmo: roundCents(t.venmo + num(r.venmoRevenue)),
}), { drinksMade: 0, drinksSold: 0, cash: 0, venmo: 0 }))

// Details, and for admins the editor, open under a row
const openId = ref(null)
const draft = reactive({ drinksMade: 0, drinksSold: 0, cashRevenue: 0, venmoRevenue: 0, note: '' })
const confirmingDelete = ref(false)
const busy = ref('')

const toggle = (r) => {
    if (openId.value === r.id) { openId.value = null; return }
    openId.value = r.id
    confirmingDelete.value = false
    Object.assign(draft, {
        drinksMade: num(r.drinksMade), drinksSold: num(r.drinksSold),
        cashRevenue: num(r.cashRevenue), venmoRevenue: num(r.venmoRevenue), note: r.note || '',
    })
}

const draftProblem = computed(() => {
    const ints = [draft.drinksMade, draft.drinksSold]
    if (ints.some((n) => n === '' || !Number.isInteger(Number(n)) || Number(n) < 0)) return 'Drink counts must be whole numbers, 0 or more.'
    if (Number(draft.drinksSold) > Number(draft.drinksMade)) return "Drinks sold can't be more than drinks made."
    if ([draft.cashRevenue, draft.venmoRevenue].some((n) => n === '' || !Number.isFinite(Number(n)) || Number(n) < 0)) return 'Revenue must be $0 or more.'
    if (draft.note.length > 500) return 'Notes can be up to 500 characters.'
    return ''
})

const save = async (r) => {
    if (draftProblem.value) return
    busy.value = 'save'
    try {
        await updateDoc(doc(db, 'reports', r.id), {
            drinksMade: Number(draft.drinksMade),
            drinksSold: Number(draft.drinksSold),
            cashRevenue: roundCents(draft.cashRevenue),
            venmoRevenue: roundCents(draft.venmoRevenue),
            note: draft.note.trim(),
            editedAt: serverTimestamp(),
            editedBy: authStore.userName || '',
        })
        toast.success('Report updated.')
        openId.value = null
    } catch (err) {
        toast.error("Couldn't update the report", err.message)
    } finally {
        busy.value = ''
    }
}

const remove = async (r) => {
    busy.value = 'delete'
    try {
        await deleteDoc(doc(db, 'reports', r.id))
        toast.success(`Deleted the report for ${day(r.closedAt)}.`)
        openId.value = null
    } catch (err) {
        toast.error("Couldn't delete the report", err.message)
    } finally {
        busy.value = ''
    }
}
</script>

<template>
    <div class="reports-container">
        <h2>Reports</h2>
        <p class="hint">A report is saved each time the shop closes, covering the orders since it opened.
            Revenue is what each order should bring in, by how the customer said they'd pay. Tap a session for
            details{{ authStore.isAdmin ? ', or to correct or delete it' : '' }}.</p>

        <p v-if="!loaded" class="hint">Loading…</p>
        <p v-else-if="failed" class="error">Couldn't load reports: {{ failed }}</p>
        <p v-else-if="!reports.length" class="empty">No reports yet. One appears here the next time the shop
            closes.</p>

        <div v-else class="table-card">
            <div class="scroll">
                <table>
                    <thead>
                        <tr>
                            <th scope="col" class="session">Session</th>
                            <th scope="col" class="n">Drinks</th>
                            <th scope="col" class="n">Sold</th>
                            <th scope="col" class="n">Free</th>
                            <th scope="col" class="n">Cash</th>
                            <th scope="col" class="n">Venmo</th>
                            <th scope="col" class="n">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        <template v-for="r in reports" :key="r.id">
                            <tr :class="{ open: openId === r.id }">
                                <td class="session">
                                    <button type="button" class="row-btn" :aria-expanded="openId === r.id"
                                        :aria-controls="`report-${r.id}`" @click="toggle(r)">
                                        <span class="day">{{ day(r.closedAt) }}</span>
                                        <span class="hours">{{ hours(r) }}</span>
                                    </button>
                                </td>
                                <td class="n" data-label="Drinks">{{ num(r.drinksMade) }}</td>
                                <td class="n" data-label="Sold">{{ num(r.drinksSold) }}</td>
                                <td class="n" data-label="Free">{{ freeOf(r) }}</td>
                                <td class="n" data-label="Cash">{{ money(r.cashRevenue) }}</td>
                                <td class="n" data-label="Venmo">{{ money(r.venmoRevenue) }}</td>
                                <td class="n strong" data-label="Total">{{ money(totalOf(r)) }}</td>
                            </tr>
                            <tr v-if="openId === r.id" class="panel-row">
                                <td colspan="7">
                                    <div :id="`report-${r.id}`" class="panel">
                                        <ul class="facts">
                                            <li><span>Orders</span><strong>{{ num(r.orders) }}</strong></li>
                                            <li><span>Free: punch card rewards</span><strong>{{ num(r.freeReward) }}</strong></li>
                                            <li><span>Free: promo code</span><strong>{{ num(r.freePromo) }}</strong></li>
                                            <li><span>Free: on the house</span><strong>{{ num(r.freeComp) }}</strong></li>
                                            <li v-if="num(r.unpaidOrders)"><span>Not marked paid at close</span><strong>{{ num(r.unpaidOrders) }}</strong></li>
                                            <li v-if="r.closedBy"><span>Closed by</span><strong>{{ r.closedBy }}</strong></li>
                                            <li v-if="r.editedBy"><span>Edited by</span><strong>{{ r.editedBy }}</strong></li>
                                        </ul>
                                        <p v-if="r.note && !authStore.isAdmin" class="note">{{ r.note }}</p>

                                        <form v-if="authStore.isAdmin" class="edit" @submit.prevent="save(r)">
                                            <div class="grid">
                                                <label>Drinks made<input v-model.number="draft.drinksMade" type="number" min="0" step="1" inputmode="numeric" /></label>
                                                <label>Drinks sold<input v-model.number="draft.drinksSold" type="number" min="0" step="1" inputmode="numeric" /></label>
                                                <label>Cash ($)<input v-model.number="draft.cashRevenue" type="number" min="0" step="0.01" inputmode="decimal" /></label>
                                                <label>Venmo ($)<input v-model.number="draft.venmoRevenue" type="number" min="0" step="0.01" inputmode="decimal" /></label>
                                            </div>
                                            <label class="note-field">Notes<textarea v-model="draft.note" rows="2" maxlength="500"
                                                placeholder="e.g. $5 tip in the jar"></textarea></label>
                                            <p v-if="draftProblem" class="problem" role="alert">{{ draftProblem }}</p>
                                            <div class="actions">
                                                <button type="submit" class="btn primary" :disabled="!!busy || !!draftProblem">
                                                    {{ busy === 'save' ? 'Saving…' : 'Save changes' }}</button>
                                                <template v-if="!confirmingDelete">
                                                    <button type="button" class="btn danger-outline" :disabled="!!busy"
                                                        @click="confirmingDelete = true">Delete report</button>
                                                </template>
                                                <template v-else>
                                                    <button type="button" class="btn danger" :disabled="!!busy" @click="remove(r)">
                                                        {{ busy === 'delete' ? 'Deleting…' : 'Delete for good' }}</button>
                                                    <button type="button" class="btn" :disabled="!!busy"
                                                        @click="confirmingDelete = false">Cancel</button>
                                                </template>
                                            </div>
                                        </form>
                                    </div>
                                </td>
                            </tr>
                        </template>
                    </tbody>
                    <tfoot>
                        <tr>
                            <th scope="row" class="session">All {{ reports.length }} {{ reports.length === 1 ? 'session' : 'sessions' }}</th>
                            <td class="n" data-label="Drinks">{{ totals.drinksMade }}</td>
                            <td class="n" data-label="Sold">{{ totals.drinksSold }}</td>
                            <td class="n" data-label="Free">{{ totals.drinksMade - totals.drinksSold }}</td>
                            <td class="n" data-label="Cash">{{ money(totals.cash) }}</td>
                            <td class="n" data-label="Venmo">{{ money(totals.venmo) }}</td>
                            <td class="n strong" data-label="Total">{{ money(roundCents(totals.cash + totals.venmo)) }}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    </div>
</template>

<style scoped>
.reports-container {
    padding: 20px;
    max-width: 900px;
    margin: 0 auto;
}

.hint,
.empty {
    color: #666;
    font-size: 0.9rem;
    margin: 0 0 15px;
}

.empty {
    padding: 24px;
    background: #fff;
    border: 1px dashed #d1d5db;
    border-radius: 10px;
    text-align: center;
}

.error {
    color: #b91c1c;
}

.table-card {
    background: #fff;
    border: 1px solid #ddd;
    border-radius: 10px;
    overflow: hidden;
}

.scroll {
    overflow-x: auto;
}

table {
    width: 100%;
    min-width: 640px;
    border-collapse: collapse;
    font-size: 0.92rem;
}

thead th {
    padding: 10px 12px;
    background: #f9fafb;
    border-bottom: 1px solid #e5e7eb;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #6b7280;
    white-space: nowrap;
}

th.session,
td.session {
    text-align: left;
}

.n {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.strong {
    font-weight: 700;
}

td,
tfoot th {
    padding: 10px 12px;
    border-bottom: 1px solid #f3f4f6;
    vertical-align: middle;
}

tfoot th,
tfoot td {
    background: #f9fafb;
    border-top: 1px solid #e5e7eb;
    border-bottom: none;
    font-weight: 700;
}

.row-btn {
    display: flex;
    flex-direction: column;
    padding: 0;
    background: none;
    border: none;
    font: inherit;
    text-align: left;
    color: inherit;
    cursor: pointer;
}

.row-btn:hover .day {
    color: #2563eb;
    text-decoration: underline;
    text-underline-offset: 2px;
}

.row-btn:focus-visible {
    outline: 2px solid #3b82f6;
    outline-offset: 2px;
    border-radius: 4px;
}

.day {
    font-weight: 600;
    color: #111827;
    white-space: nowrap;
}

.hours {
    color: #6b7280;
    font-size: 0.8rem;
    white-space: nowrap;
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
    padding: 14px;
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    box-sizing: border-box;
    max-width: 560px;
}

/* Phones: each session becomes a card with its numbers in a 3×2 grid */
@media (max-width: 640px) {
    table,
    tbody,
    tfoot {
        display: block;
        min-width: 0;
    }

    thead {
        display: none;
    }

    tbody tr:not(.panel-row),
    tfoot tr {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px 10px;
        padding: 12px;
        border-bottom: 1px solid #f3f4f6;
    }

    tfoot tr {
        background: #f9fafb;
        border-top: 1px solid #e5e7eb;
    }

    tbody tr:not(.panel-row) td,
    tfoot tr > * {
        padding: 0;
        border: none;
        background: none;
    }

    td.session,
    tfoot th.session {
        grid-column: 1 / -1;
        padding-bottom: 4px;
    }

    td.n {
        display: flex;
        flex-direction: column;
        text-align: left;
    }

    td.n::before {
        content: attr(data-label);
        font-size: 0.7rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        color: #9ca3af;
    }

    tr.open {
        background: #f8fafc;
    }

    .panel-row,
    .panel-row td {
        display: block;
    }

    .panel-row td {
        padding: 0 12px 14px;
    }

    .edit .grid {
        grid-template-columns: 1fr 1fr;
    }

    .edit input {
        min-width: 0;
        width: 100%;
        box-sizing: border-box;
    }
}

.facts {
    list-style: none;
    margin: 0;
    padding: 0;
}

.facts li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 0;
    color: #4b5563;
}

.note {
    margin: 10px 0 0;
    padding: 8px 10px;
    background: #f9fafb;
    border-radius: 6px;
    color: #374151;
}

.edit {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid #f3f4f6;
}

.grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
}

.edit label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #6b7280;
}

.edit input,
.edit textarea {
    padding: 8px 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
    font-size: 0.95rem;
    text-transform: none;
    letter-spacing: normal;
    color: #111827;
}

.note-field {
    margin-top: 10px;
}

.problem {
    margin: 8px 0 0;
    color: #b91c1c;
    font-size: 0.85rem;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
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
</style>
