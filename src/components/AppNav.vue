<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../stores/authStore'
import { brand } from '../brand'

const authStore = useAuthStore()
const route = useRoute()

const open = ref(false)
const toggleBtn = ref(null)
const panel = ref(null)

const isStaff = computed(() => authStore.isLoggedIn && authStore.isEmployee)
const staffLinks = computed(() => [
    { to: '/cashier', label: 'Cashier' },
    { to: '/kitchen', label: 'Kitchen' },
    { to: '/reports', label: 'Reports' },
    ...(authStore.isAdmin ? [{ to: '/menu', label: 'Menu' }, { to: '/settings', label: 'Settings' }] : []),
])
const firstName = computed(() => (authStore.userName || '').split(' ')[0])

const close = ({ focusToggle = false } = {}) => {
    if (!open.value) return
    open.value = false
    if (focusToggle) toggleBtn.value?.focus()
}
const toggle = async () => {
    open.value = !open.value
    if (open.value) {
        await nextTick()
        panel.value?.querySelector('a, button')?.focus()
    }
}

// Close after navigating, on Escape, and when the screen grows to the desktop layout
watch(() => route.fullPath, () => close())
const onKey = (e) => { if (e.key === 'Escape') close({ focusToggle: true }) }
const desktop = window.matchMedia('(min-width: 768px)')
const onResize = () => { if (desktop.matches) close() }
onMounted(() => {
    document.addEventListener('keydown', onKey)
    desktop.addEventListener('change', onResize)
})
onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKey)
    desktop.removeEventListener('change', onResize)
    document.body.classList.remove('nav-open')
})
// Keep the page behind the open menu from scrolling
watch(open, (isOpen) => document.body.classList.toggle('nav-open', isOpen))

const signOut = () => {
    close()
    authStore.logout()
}
</script>

<template>
    <header class="site-header">
        <nav class="bar" aria-label="Main">
            <router-link to="/" class="brand">{{ brand.name }}</router-link>

            <!-- Wide screens: links inline -->
            <div class="inline-links">
                <router-link to="/" class="link" exact-active-class="active">Order</router-link>
                <router-link v-for="l in isStaff ? staffLinks : []" :key="l.to" :to="l.to" class="link"
                    active-class="active">{{ l.label }}</router-link>
                <span class="spacer" />
                <router-link v-if="authStore.isLoggedIn" to="/profile" class="link" active-class="active">
                    Profile
                </router-link>
                <template v-else>
                    <router-link to="/login" class="link" active-class="active">Sign in</router-link>
                    <router-link to="/register" class="cta" active-class="active">Create account</router-link>
                </template>
            </div>

            <!-- Small screens: menu button -->
            <button ref="toggleBtn" type="button" class="menu-btn" :aria-expanded="open" aria-controls="nav-panel"
                @click="toggle">
                <span class="sr-only">{{ open ? 'Close menu' : 'Open menu' }}</span>
                <span class="burger" :class="{ open }" aria-hidden="true"><span /><span /><span /></span>
            </button>
        </nav>

        <transition name="panel">
            <div v-if="open" id="nav-panel" ref="panel" class="panel">
                <router-link to="/" class="row" exact-active-class="active">Order</router-link>

                <template v-if="isStaff">
                    <p class="section">Staff</p>
                    <router-link v-for="l in staffLinks" :key="l.to" :to="l.to" class="row" active-class="active">
                        {{ l.label }}
                    </router-link>
                </template>

                <p class="section">Account</p>
                <template v-if="authStore.isLoggedIn">
                    <router-link to="/profile" class="row" active-class="active">
                        Profile<span v-if="firstName" class="hint">{{ firstName }}</span>
                    </router-link>
                    <button type="button" class="row danger" @click="signOut">Sign out</button>
                </template>
                <template v-else>
                    <router-link to="/login" class="row" active-class="active">Sign in</router-link>
                    <router-link to="/register" class="row" active-class="active">Create account</router-link>
                </template>
            </div>
        </transition>
        <transition name="fade">
            <div v-if="open" class="backdrop" @click="close()" />
        </transition>
    </header>
</template>

<style scoped>
.site-header {
    position: sticky;
    top: 0;
    z-index: 50;
}

.bar {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 56px;
    padding: 0 0.5rem 0 1rem;
    background: #fff;
    border-bottom: 1px solid #e5e7eb;
}

.brand {
    font-weight: 700;
    font-size: 1.1rem;
    color: #111827;
    text-decoration: none;
    letter-spacing: -0.01em;
    margin-right: auto;
}

/* Small screens */
.inline-links {
    display: none;
}

.menu-btn {
    width: 44px;
    height: 44px;
    /* The site-wide button padding (main.css) squeezed the icon off-center */
    padding: 0;
    display: grid;
    place-items: center;
    background: none;
    border: none;
    border-radius: 10px;
    cursor: pointer;
    color: #111827;
}

.menu-btn:hover,
.menu-btn:focus-visible {
    background: #f3f4f6;
}

.burger {
    position: relative;
    width: 20px;
    height: 14px;
}

.burger span {
    position: absolute;
    left: 0;
    width: 100%;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    transition: transform 0.2s ease, opacity 0.2s ease, top 0.2s ease;
}

.burger span:nth-child(1) { top: 0; }
.burger span:nth-child(2) { top: 6px; }
.burger span:nth-child(3) { top: 12px; }
.burger.open span:nth-child(1) { top: 6px; transform: rotate(45deg); }
.burger.open span:nth-child(2) { opacity: 0; }
.burger.open span:nth-child(3) { top: 6px; transform: rotate(-45deg); }

.panel {
    position: absolute;
    z-index: 2;
    left: 0;
    right: 0;
    top: 56px;
    max-height: calc(100dvh - 56px);
    overflow-y: auto;
    background: #fff;
    border-bottom: 1px solid #e5e7eb;
    box-shadow: 0 12px 24px rgba(0, 0, 0, 0.08);
    padding: 0.5rem 0.5rem 1rem;
    box-sizing: border-box;
    overflow-x: hidden;
}

.section {
    margin: 0.75rem 0.75rem 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #9ca3af;
}

.row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: 100%;
    min-height: 48px;
    padding: 0 0.75rem;
    border: none;
    border-radius: 10px;
    background: none;
    font: inherit;
    font-size: 1.05rem;
    font-weight: 500;
    color: #111827;
    text-decoration: none;
    text-align: left;
    cursor: pointer;
}

.row:hover,
.row:focus-visible {
    background: #f3f4f6;
}

.row.active {
    background: #eff6ff;
    color: #1d4ed8;
}

.row.danger {
    color: #dc2626;
}

.hint {
    font-size: 0.9rem;
    font-weight: 400;
    color: #6b7280;
}

.backdrop {
    position: fixed;
    inset: 0;
    z-index: 1;
    background: rgba(17, 24, 39, 0.35);
}

.panel-enter-active,
.panel-leave-active {
    transition: transform 0.18s ease, opacity 0.18s ease;
}

.panel-enter-from,
.panel-leave-to {
    transform: translateY(-8px);
    opacity: 0;
}

.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.18s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}

/* Wide screens: links in the bar, no menu button */
@media (min-width: 768px) {
    .bar {
        padding: 0 1.5rem;
        gap: 0.25rem;
    }

    .brand {
        margin-right: 1.25rem;
    }

    .menu-btn,
    .panel,
    .backdrop {
        display: none;
    }

    .inline-links {
        display: flex;
        align-items: center;
        gap: 0.25rem;
        flex: 1;
        height: 100%;
    }

    .spacer {
        flex: 1;
    }

    .link {
        display: flex;
        align-items: center;
        height: 100%;
        padding: 0 0.75rem;
        color: #4b5563;
        font-weight: 500;
        text-decoration: none;
        border-bottom: 2px solid transparent;
        margin-bottom: -1px;
    }

    .link:hover {
        color: #111827;
    }

    .link.active {
        color: #111827;
        border-bottom-color: #3b82f6;
    }

    .cta {
        margin-left: 0.5rem;
        padding: 0.5rem 0.9rem;
        border-radius: 8px;
        background: #111827;
        color: #fff;
        font-weight: 600;
        text-decoration: none;
    }

    .cta:hover {
        opacity: 0.9;
    }
}
</style>
