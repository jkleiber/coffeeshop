<script setup>
import { reactive, ref, computed, watch } from 'vue'
import { brand, saveBrand } from '../brand'
import { BRAND_LIMITS } from '../../shared/brand.js'
import { useToastStore } from '../stores/toastStore'
import CustomersTable from '../components/CustomersTable.vue'
import { doc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase'
import { useCoffeeStore } from '../stores/coffeeStore'
import { VENMO_HANDLE, cleanVenmoHandle } from '../pricing'

const toast = useToastStore()
const draft = reactive({ name: '', operator: '', contact: '' })
const saving = ref(false)

// Fill the form once the saved brand arrives, and again if another admin saves
const fill = () => Object.assign(draft, { name: brand.name, operator: brand.operator, contact: brand.contact })
watch(() => [brand.loaded, brand.name, brand.operator, brand.contact], () => { if (brand.loaded && !saving.value) fill() }, { immediate: true })

const changed = computed(() => ['name', 'operator', 'contact'].some((k) => draft[k].trim() !== brand[k]))
const previewName = computed(() => draft.name.trim() || brand.name)

// Venmo: customers who choose it at checkout get a pay button for this account
const coffeeStore = useCoffeeStore()
const venmoDraft = ref('')
const savingVenmo = ref(false)
watch(() => coffeeStore.venmoHandle, (h) => { if (!savingVenmo.value) venmoDraft.value = h }, { immediate: true })
const venmoClean = computed(() => cleanVenmoHandle(venmoDraft.value))
const venmoChanged = computed(() => venmoClean.value !== coffeeStore.venmoHandle)
const venmoValid = computed(() => !venmoClean.value || VENMO_HANDLE.test(venmoClean.value))
const saveVenmo = async () => {
    if (!venmoValid.value) return
    savingVenmo.value = true
    try {
        await updateDoc(doc(db, 'settings', 'store'), {
            venmoHandle: venmoClean.value || deleteField(),
            lastUpdated: serverTimestamp(),
        })
        venmoDraft.value = venmoClean.value
        toast.success(venmoClean.value ? `Customers can now pay @${venmoClean.value} with Venmo.` : 'Venmo turned off. Customers pay with cash.')
    } catch (err) {
        toast.error("Couldn't save the Venmo username", err.message)
    } finally {
        savingVenmo.value = false
    }
}

const save = async () => {
    saving.value = true
    try {
        await saveBrand(draft)
        toast.success('Saved. The site and texts use the new details now.')
    } catch (err) {
        toast.error("Couldn't save the settings", err.message)
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <div class="settings-container">
        <h2>Settings</h2>
        <p class="hint">How your shop appears on every page, in texts, and in the privacy policy and terms.
            Changes go live as soon as you save.</p>

        <p v-if="!brand.loaded" class="hint">Loading…</p>
        <form v-else class="settings-card" @submit.prevent="save">
            <label for="brand-name">Shop name</label>
            <input id="brand-name" v-model="draft.name" :maxlength="BRAND_LIMITS.name" required
                placeholder="Grace Café" autocomplete="off" />
            <p class="field-hint">Shown in the menu bar, browser tab and every text. If you register for texting
                (A2P), use the same brand name you register.</p>

            <label for="brand-operator">Run by <span class="optional">optional</span></label>
            <input id="brand-operator" v-model="draft.operator" :maxlength="BRAND_LIMITS.operator"
                placeholder="Grace Community Church" autocomplete="off" />
            <p class="field-hint">The church, business or person behind the shop, as its legal name. Shown on the
                privacy policy and terms.</p>

            <label for="brand-contact">Contact <span class="optional">optional</span></label>
            <input id="brand-contact" v-model="draft.contact" :maxlength="BRAND_LIMITS.contact"
                placeholder="cafe@example.org or (555) 123-4567" autocomplete="off" />
            <p class="field-hint">Where customers can ask questions. Without it, the legal pages say "ask us at
                the counter".</p>

            <div class="preview" aria-live="polite">
                <p class="preview-label">Preview</p>
                <p class="preview-text">{{ previewName }}: Hi Sam! Your order is ready at the counter. Reply STOP to
                    opt out.</p>
                <p v-if="draft.operator.trim()" class="preview-text">{{ previewName }} is run by {{ draft.operator.trim() }}.</p>
            </div>

            <button type="submit" class="save" :disabled="saving || !changed || !draft.name.trim()">
                {{ saving ? 'Saving…' : 'Save' }}
            </button>
        </form>

        <p class="hint links">See them in place: <router-link to="/privacy">Privacy Policy</router-link> ·
            <router-link to="/terms">Terms &amp; Conditions</router-link></p>

        <h3 class="section-title">Payments</h3>
        <form class="settings-card" @submit.prevent="saveVenmo">
            <label for="venmo-handle">Venmo username <span class="optional">optional</span></label>
            <input id="venmo-handle" v-model="venmoDraft" placeholder="@grace-cafe" autocomplete="off"
                autocapitalize="off" spellcheck="false" maxlength="31" />
            <p v-if="!venmoValid" class="field-error" role="alert">Venmo usernames are 5–30 letters, numbers, dashes
                or underscores.</p>
            <p class="field-hint">With a username, customers choose cash or Venmo at checkout, and Venmo customers
                get a button to pay this account the exact amount. Leave it empty for cash only.</p>
            <button type="submit" class="save" :disabled="savingVenmo || !venmoChanged || !venmoValid">
                {{ savingVenmo ? 'Saving…' : 'Save' }}
            </button>
        </form>

        <CustomersTable />
    </div>
</template>

<style scoped>
.settings-container {
    padding: 20px;
    max-width: 560px;
    margin: 0 auto;
}

.hint {
    color: #666;
    font-size: 0.9rem;
    margin-bottom: 15px;
}

.settings-card {
    display: flex;
    flex-direction: column;
    background: #fff;
    border: 1px solid #ddd;
    border-radius: 10px;
    padding: 15px;
}

label {
    font-weight: 600;
    margin-top: 12px;
}

label:first-child {
    margin-top: 0;
}

.optional {
    font-weight: 400;
    color: #9ca3af;
    font-size: 0.85rem;
}

input {
    box-sizing: border-box;
    width: 100%;
    margin-top: 6px;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
}

.field-hint {
    color: #6b7280;
    font-size: 0.85rem;
    margin: 6px 0 0;
}

.preview {
    margin-top: 16px;
    padding: 12px;
    background: #f9fafb;
    border-radius: 8px;
}

.preview-label {
    margin: 0 0 6px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    color: #9ca3af;
}

.preview-text {
    margin: 0 0 4px;
    font-size: 0.9rem;
    color: #374151;
}

.save {
    margin-top: 16px;
    padding: 12px;
    background: #3b82f6;
    color: white;
    border: none;
    border-radius: 8px;
    font-weight: 600;
    cursor: pointer;
}

.save:disabled {
    opacity: 0.6;
    cursor: default;
}

.links {
    margin-top: 16px;
}

.section-title {
    margin: 32px 0 10px;
}

.field-error {
    color: #b91c1c;
    font-size: 0.85rem;
    margin: 6px 0 0;
}

.links a {
    color: #3b82f6;
}
</style>
