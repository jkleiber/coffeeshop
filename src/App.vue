<script setup>
import ToastHost from './components/ToastHost.vue'
import AppNav from './components/AppNav.vue'
import { watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { pageTitle } from './brand'

// Tab title follows the page and the brand (which can change while the site is open)
const route = useRoute()
watchEffect(() => { document.title = pageTitle(route.meta.title) })
</script>

<template>
  <div class="app-wrapper">
    <AppNav />

    <main>
      <router-view v-slot="{ Component }">
        <transition name="fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <footer class="site-footer">
      <router-link to="/privacy">Privacy Policy</router-link>
      <span aria-hidden="true">·</span>
      <router-link to="/terms">Terms &amp; Conditions</router-link>
    </footer>

    <ToastHost />
  </div>
</template>

<style>
.site-footer {
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 2rem 1rem 1.5rem;
  font-size: 0.85rem;
  color: #9ca3af;
}

.site-footer a {
  color: #6b7280;
  text-decoration: none;
}

.site-footer a:hover {
  text-decoration: underline;
}

/* Optional: Smooth transition between pages */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>