<script setup>
import { onMounted, onUnmounted } from 'vue'

// Reviewers (e.g. Twilio A2P) look for a page titled "Privacy Policy"
onMounted(() => { document.title = 'Privacy Policy | JCF Coffee' })
onUnmounted(() => { document.title = 'JCF Coffee' })
</script>

<template>
    <div class="legal">
        <h1>Privacy Policy</h1>
        <p class="updated">Last updated December 26, 2026</p>

        <p>This policy explains what information JCF Coffee collects through this website and how JCF Coffee uses
            it.</p>

        <h2>What we collect</h2>
        <ul>
            <li>Your name, so staff can call out your order.</li>
            <li>Your orders, order history and loyalty points.</li>
            <li>Your email address, if you create an account with one.</li>
            <li>Your mobile phone number, if you add one, and whether you chose to get a text for each order (your
                SMS opt-in).</li>
        </ul>

        <h2>How we use it</h2>
        <ul>
            <li>To take, make and track your orders, and to keep your loyalty points.</li>
            <li>To sign you in, including texting you a one-time code when you sign in with your phone number.</li>
            <li>To send one text when your order is ready, only for orders where you checked "Text me when it's
                ready". We don't send marketing or promotional texts.</li>
        </ul>
        <p>Message frequency is one text per order you opt in for. Msg &amp; data rates may apply. Reply STOP to any
            text to stop getting them, or HELP for help.</p>

        <h2>Sharing</h2>
        <p><strong>We do not sell or share your SMS opt-in data or personal information with third parties for
                marketing purposes.</strong></p>
        <p>JCF Coffee uses Twilio to send texts and Google Firebase to store accounts and orders. They handle your
            information only to provide those services to us.</p>

        <h2>Deleting your account</h2>
        <p>You can delete your account at any time: sign in, open your <router-link to="/profile">Profile</router-link>
            and choose "Delete account". That removes your name, email address, phone number, SMS opt-in and
            loyalty points. Orders you placed stay in our records without your name or any link to you.</p>
        <p>To stop texts without deleting your account, reply STOP to any text.</p>

        <p class="back"><router-link to="/terms">Terms &amp; Conditions</router-link> ·
            <router-link to="/">Back to ordering</router-link></p>
    </div>
</template>
