<script setup>
import ToastHost from './components/ToastHost.vue'
import AppNav from './components/AppNav.vue'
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

    <ToastHost />
  </div>
</template>

<style>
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