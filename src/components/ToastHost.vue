<script setup>
import { useToastStore } from '../stores/toastStore'

const toast = useToastStore()
</script>

<template>
    <div class="toast-host" aria-live="polite">
        <transition-group name="toast">
            <div v-for="t in toast.toasts" :key="t.id" class="toast" :class="t.type" role="status">
                <div class="toast-body">
                    <strong>{{ t.message }}</strong>
                    <small v-if="t.detail" class="toast-detail">{{ t.detail }}</small>
                </div>
                <button class="toast-close" @click="toast.dismiss(t.id)" aria-label="Dismiss">×</button>
            </div>
        </transition-group>
    </div>
</template>

<style scoped>
.toast-host {
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    width: calc(100% - 40px);
    max-width: 420px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    z-index: 2000;
}

.toast {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 10px;
    background: #1f2937;
    color: white;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2);
}

.toast.error {
    background: #b91c1c;
}

.toast.success {
    background: #15803d;
}

.toast-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.toast-detail {
    font-family: monospace;
    font-size: 0.75rem;
    opacity: 0.85;
    word-break: break-word;
    user-select: text;
}

.toast-close {
    background: none;
    border: none;
    color: inherit;
    font-size: 1.2rem;
    line-height: 1;
    cursor: pointer;
    opacity: 0.8;
}

.toast-enter-active,
.toast-leave-active {
    transition: all 0.25s ease;
}

.toast-enter-from,
.toast-leave-to {
    opacity: 0;
    transform: translateY(10px);
}
</style>
