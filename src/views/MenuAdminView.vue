<script setup>
import { ref, reactive, watch } from 'vue'
import { useCoffeeStore } from '../stores/coffeeStore'
import { useToastStore, describeError } from '../stores/toastStore'
import { makeGroupKey, TEMPS, ALL_TEMPS } from '../modifiers'

const store = useCoffeeStore()

// Local editable copies of each drink's name/price/description, keyed by drink id,
// so typing doesn't write to Firestore on every keystroke.
const drafts = reactive({})
const toDraft = (d) => ({ name: d.name, price: d.price.toFixed(2), description: d.description ?? '' })
watch(() => store.allDrinks, (drinks) => {
    drinks.forEach(d => {
        if (!drafts[d.id]) drafts[d.id] = toDraft(d)
    })
}, { immediate: true, deep: true })

const error = ref('')
const toast = useToastStore()

// Show a problem at the top of the page and as a toast, since the top of the
// page is often scrolled out of view while editing drink options
const showError = (message, detail = '') => {
    error.value = message
    toast.error(message, detail)
}

const parsePrice = (value) => {
    const price = Math.round(parseFloat(value) * 100) / 100
    return Number.isFinite(price) && price >= 0 ? price : null
}

const run = async (action) => {
    error.value = ''
    try {
        await action()
    } catch (err) {
        console.error(err)
        const { message, detail } = describeError(err)
        showError('Could not save the change: ' + message, detail)
    }
}

const isDirty = (drink) => {
    const draft = drafts[drink.id]
    return draft && (
        draft.name.trim() !== drink.name ||
        parsePrice(draft.price) !== drink.price ||
        draft.description.trim() !== (drink.description ?? '')
    )
}

const saveDrink = (drink) => {
    const draft = drafts[drink.id]
    const name = draft.name.trim()
    const price = parsePrice(draft.price)
    const description = draft.description.trim()
    if (!name || price === null) {
        showError('Each drink needs a name and a price of $0.00 or more.')
        return
    }
    run(async () => {
        await store.updateDrink(drink.id, { name, price, description })
        drafts[drink.id] = toDraft({ name, price, description })
    })
}

const resetDrink = (drink) => {
    drafts[drink.id] = toDraft(drink)
}

const STATUSES = [
    { value: 'listed', label: 'Listed' },
    { value: 'soldOut', label: 'Sold out' },
    { value: 'unlisted', label: 'Unlisted' },
]

const setStatus = (drink, status) => {
    if (drink.status !== status) run(() => store.updateDrink(drink.id, { status }))
}

const toggleTemp = (drink, temp, event) => {
    const temps = drink.temps.includes(temp)
        ? drink.temps.filter(t => t !== temp)
        : ALL_TEMPS.filter(t => t === temp || drink.temps.includes(t))
    if (temps.length === 0) {
        event.target.checked = true // keep the box checked; nothing changed
        showError(`${drink.name} has to be served hot or iced (or both).`)
        return
    }
    run(() => store.updateDrink(drink.id, { temps }))
}

const toggleModifier = (drink, key) => {
    const modifiers = drink.modifiers.includes(key)
        ? drink.modifiers.filter(k => k !== key)
        : [...drink.modifiers, key]
    run(() => store.updateDrink(drink.id, { modifiers }))
}

const removeDrink = (drink) => {
    if (!confirm(`Delete ${drink.name} from the menu? To hide it temporarily, mark it Sold out or Unlisted instead.`)) return
    run(async () => {
        await store.deleteDrink(drink.id)
        delete drafts[drink.id]
    })
}

// --- Drink option groups (Milk, Syrup, anything admins add) ---
const updateGroup = (key, changes) =>
    run(() => store.setModifierGroups(store.modifierGroups.map(g => (g.key === key ? { ...g, ...changes } : g))))

const renameGroup = (group, label) => {
    label = label.trim()
    if (!label) {
        showError('An option group needs a name.')
        return
    }
    if (label !== group.label) updateGroup(group.key, { label })
}

const newChoice = reactive({}) // typed-in new choice per group key
const addChoice = (group) => {
    const choice = (newChoice[group.key] ?? '').trim()
    if (!choice) return
    if (choice.toLowerCase() === 'none' || group.choices.some(c => c.toLowerCase() === choice.toLowerCase())) {
        showError(`${group.label} already has "${choice}".`)
        return
    }
    updateGroup(group.key, { choices: [...group.choices, choice] })
    newChoice[group.key] = ''
}
const removeChoice = (group, choice) => updateGroup(group.key, { choices: group.choices.filter(c => c !== choice) })

const removeGroup = (group) => {
    if (!confirm(`Delete the ${group.label} option group? It will be removed from every drink.`)) return
    run(async () => {
        await store.setModifierGroups(store.modifierGroups.filter(g => g.key !== group.key))
        await Promise.all(store.allDrinks
            .filter(d => d.modifiers.includes(group.key))
            .map(d => store.updateDrink(d.id, { modifiers: d.modifiers.filter(k => k !== group.key) })))
    })
}

const newGroup = ref({ label: '', allowNone: true })
const addGroup = () => {
    const label = newGroup.value.label.trim()
    if (!label) return
    if (store.modifierGroups.some(g => g.label.toLowerCase() === label.toLowerCase())) {
        showError(`There is already a ${label} option group.`)
        return
    }
    const key = makeGroupKey(label, store.modifierGroups.map(g => g.key))
    run(async () => {
        await store.setModifierGroups([...store.modifierGroups, { key, label, choices: [], allowNone: newGroup.value.allowNone }])
        newGroup.value = { label: '', allowNone: true }
    })
}

const newDrink = ref({ name: '', price: '', description: '', modifiers: [], temps: [...ALL_TEMPS], slow: false })
const addNewDrink = () => {
    const name = newDrink.value.name.trim()
    const price = parsePrice(newDrink.value.price)
    if (!name || price === null) {
        showError('The new drink needs a name and a price of $0.00 or more.')
        return
    }
    if (newDrink.value.temps.length === 0) {
        showError('The new drink has to be served hot or iced (or both).')
        return
    }
    run(async () => {
        await store.addDrink({
            name,
            price,
            description: newDrink.value.description.trim(),
            modifiers: [...newDrink.value.modifiers],
            temps: ALL_TEMPS.filter(t => newDrink.value.temps.includes(t)),
            slow: newDrink.value.slow,
        })
        newDrink.value = { name: '', price: '', description: '', modifiers: [], temps: [...ALL_TEMPS], slow: false }
    })
}
</script>

<template>
    <div class="admin-container">
        <h2>📝 Menu</h2>
        <p class="hint">Changes go live for customers immediately. Sold-out drinks are shown to customers but can't be ordered. Unlisted drinks are hidden.</p>

        <div v-if="error" class="error">{{ error }}</div>

        <div v-if="!store.menuLoaded" class="empty-state">Loading menu…</div>

        <div v-else-if="store.allDrinks.length === 0" class="empty-state">
            <p>The menu is empty.</p>
            <button class="btn-secondary" @click="run(store.seedDefaultMenu)">Start with Americano and Latte</button>
        </div>

        <div v-else class="drink-list">
            <div v-for="drink in store.allDrinks" :key="drink.id" class="drink-card"
                :class="{ unavailable: drink.status === 'unlisted', 'sold-out': drink.status === 'soldOut' }">
                <div class="row">
                    <input v-if="drafts[drink.id]" v-model="drafts[drink.id].name" class="input-name" aria-label="Drink name" />
                    <div class="price-input">
                        <span>$</span>
                        <input v-if="drafts[drink.id]" v-model="drafts[drink.id].price" type="number" min="0" step="0.05"
                            aria-label="Price" />
                    </div>
                </div>
                <textarea v-if="drafts[drink.id]" v-model="drafts[drink.id].description" class="input-description"
                    rows="2" placeholder="Description shown to customers" aria-label="Description"></textarea>

                <div class="row toggles">
                    <div class="status-toggle" role="radiogroup" aria-label="Status">
                        <button v-for="s in STATUSES" :key="s.value" type="button" role="radio"
                            :aria-checked="drink.status === s.value" :class="['status-btn', s.value, { active: drink.status === s.value }]"
                            @click="setStatus(drink, s.value)">{{ s.label }}</button>
                    </div>
                </div>
                <div class="row toggles">
                    <span class="toggle-heading">Options:</span>
                    <label v-for="group in store.modifierGroups" :key="group.key">
                        <input type="checkbox" :checked="drink.modifiers.includes(group.key)"
                            @change="toggleModifier(drink, group.key)" /> {{ group.label }}
                    </label>
                </div>
                <div class="row toggles">
                    <span class="toggle-heading">Serve:</span>
                    <label v-for="t in TEMPS" :key="t.value">
                        <input type="checkbox" :checked="drink.temps.includes(t.value)"
                            @change="toggleTemp(drink, t.value, $event)" /> {{ t.label }}
                    </label>
                </div>
                <div class="row toggles">
                    <label><input type="checkbox" :checked="drink.slow"
                            @change="run(() => store.updateDrink(drink.id, { slow: !drink.slow }))" /> 🐢 Slow to make</label>
                </div>

                <div class="row actions">
                    <button class="btn-delete" @click="removeDrink(drink)">Delete</button>
                    <span class="spacer"></span>
                    <template v-if="isDirty(drink)">
                        <button class="btn-secondary" @click="resetDrink(drink)">Undo</button>
                        <button class="btn-primary" @click="saveDrink(drink)">Save</button>
                    </template>
                </div>
            </div>
        </div>

        <form v-if="store.menuLoaded" class="drink-card new-drink" @submit.prevent="addNewDrink">
            <h3>Add a drink</h3>
            <div class="row">
                <input v-model="newDrink.name" placeholder="Name (e.g. Mocha)" class="input-name" />
                <div class="price-input">
                    <span>$</span>
                    <input v-model="newDrink.price" type="number" min="0" step="0.05" placeholder="0.00" />
                </div>
            </div>
            <textarea v-model="newDrink.description" class="input-description" rows="2"
                placeholder="Description shown to customers (e.g. Espresso, chocolate and steamed milk)"></textarea>
            <div class="row toggles">
                <span class="toggle-heading">Options:</span>
                <label v-for="group in store.modifierGroups" :key="group.key">
                    <input type="checkbox" :value="group.key" v-model="newDrink.modifiers" /> {{ group.label }}
                </label>
            </div>
            <div class="row toggles">
                <span class="toggle-heading">Serve:</span>
                <label v-for="t in TEMPS" :key="t.value">
                    <input type="checkbox" :value="t.value" v-model="newDrink.temps" /> {{ t.label }}
                </label>
            </div>
            <div class="row toggles">
                <label><input type="checkbox" v-model="newDrink.slow" /> 🐢 Slow to make</label>
            </div>
            <button type="submit" class="btn-primary full">Add to Menu</button>
        </form>

        <section v-if="store.menuLoaded" class="options-section">
            <h2>➕ Drink options</h2>
            <p class="hint">Things customers can add or choose, like milk types or syrup flavors. Turn a group on for a
                drink with its checkbox above. Picking a Syrup flavor also unlocks the sweetness level.</p>

            <div v-for="group in store.modifierGroups" :key="group.key" class="drink-card option-group-card">
                <div class="row">
                    <input :value="group.label" class="input-name" aria-label="Option group name"
                        @change="renameGroup(group, $event.target.value)" />
                    <button type="button" class="btn-delete" @click="removeGroup(group)">Delete</button>
                </div>
                <div class="row toggles">
                    <label><input type="checkbox" :checked="group.allowNone"
                            @change="updateGroup(group.key, { allowNone: !group.allowNone })" />
                        Customers can choose "No {{ group.label }}"</label>
                </div>
                <ul class="flavor-list">
                    <li v-for="choice in group.choices" :key="choice" class="flavor-chip">
                        {{ choice }}
                        <button type="button" class="chip-remove" @click="removeChoice(group, choice)"
                            :aria-label="'Remove ' + choice">×</button>
                    </li>
                    <li v-if="group.choices.length === 0" class="no-flavors">
                        No choices yet, so customers don't see this group.
                    </li>
                </ul>
                <form class="row" @submit.prevent="addChoice(group)">
                    <input v-model="newChoice[group.key]" :placeholder="'Add a ' + group.label.toLowerCase() + ' choice'"
                        class="input-name" :aria-label="'New ' + group.label + ' choice'" />
                    <button type="submit" class="btn-primary">Add</button>
                </form>
            </div>

            <form class="drink-card new-drink" @submit.prevent="addGroup">
                <h3>Add an option group</h3>
                <div class="row">
                    <input v-model="newGroup.label" placeholder="Name (e.g. Whipped Cream, Extra Shot)" class="input-name" />
                    <button type="submit" class="btn-primary">Add</button>
                </div>
                <div class="row toggles">
                    <label><input type="checkbox" v-model="newGroup.allowNone" /> Customers can skip it</label>
                </div>
            </form>
        </section>
    </div>
</template>

<style scoped>
.admin-container {
    padding: 20px;
    max-width: 500px;
    margin: 0 auto;
}

.hint {
    color: #666;
    font-size: 0.9rem;
    margin-bottom: 15px;
}

.error {
    background: #fee2e2;
    color: #991b1b;
    padding: 10px;
    border-radius: 8px;
    margin-bottom: 15px;
}

.empty-state {
    text-align: center;
    color: #888;
    margin: 30px 0;
}

.drink-card {
    background: #fff;
    border: 1px solid #ddd;
    border-radius: 10px;
    padding: 15px;
    margin-bottom: 12px;
}

.drink-card.sold-out {
    border-color: #fca5a5;
}

.status-toggle {
    display: flex;
    border: 1px solid #ccc;
    border-radius: 8px;
    overflow: hidden;
}

.status-btn {
    border-radius: 0;
    background: #fff;
    color: #555;
    font-size: 0.85rem;
    padding: 6px 12px;
}

.status-btn + .status-btn {
    border-left: 1px solid #ccc;
}

.status-btn.active.listed {
    background: #16a34a;
    color: white;
}

.status-btn.active.soldOut {
    background: #ef4444;
    color: white;
}

.status-btn.active.unlisted {
    background: #6b7280;
    color: white;
}

.drink-card.unavailable {
    background: #f3f4f6;
    opacity: 0.75;
}

.new-drink {
    margin-top: 25px;
    border-style: dashed;
}

.new-drink h3 {
    margin: 0 0 10px;
}

.row {
    display: flex;
    align-items: center;
    gap: 10px;
}

.row + .row {
    margin-top: 10px;
}

/* Checkbox rows wrap on narrow phones instead of running off the card */
.row.toggles {
    flex-wrap: wrap;
    row-gap: 6px;
}

.input-name {
    flex: 1;
    /* Inputs won't shrink below their default width without this, which
       pushed the price box out of the card on phones */
    min-width: 0;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font-size: 1rem;
}

.input-description {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin-top: 10px;
    padding: 8px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font: inherit;
    font-size: 0.9rem;
    resize: vertical;
}

.price-input {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
}

.price-input input {
    box-sizing: border-box;
    width: 5.5rem;
    padding: 8px;
    border: 1px solid #ccc;
    border-radius: 6px;
    font-size: 1rem;
}

.toggles label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.9rem;
    cursor: pointer;
}

.toggle-heading {
    font-size: 0.9rem;
    color: #666;
}

.options-section {
    margin-top: 35px;
    padding-top: 20px;
    border-top: 2px solid #eee;
}

.option-group-card .flavor-list {
    margin: 12px 0;
}

.flavor-list {
    list-style: none;
    padding: 0;
    margin: 0 0 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.flavor-chip {
    display: flex;
    align-items: center;
    gap: 4px;
    background: #fef3c7;
    color: #92400e;
    border-radius: 16px;
    padding: 4px 4px 4px 12px;
    font-weight: 600;
    font-size: 0.9rem;
}

.chip-remove {
    background: none;
    color: inherit;
    padding: 0 6px;
    font-size: 1.1rem;
    line-height: 1;
}

.no-flavors {
    color: #888;
    font-size: 0.9rem;
}

.spacer {
    flex: 1;
}

button {
    padding: 8px 14px;
    border-radius: 6px;
    font-weight: 600;
    cursor: pointer;
    border: none;
}

.btn-primary {
    background: #3b82f6;
    color: white;
}

.btn-primary.full {
    width: 100%;
    margin-top: 12px;
    padding: 12px;
}

.btn-secondary {
    background: #fff;
    border: 1px solid #ccc;
    color: #333;
}

.btn-delete {
    background: transparent;
    color: #ef4444;
    padding-left: 0;
}
</style>
