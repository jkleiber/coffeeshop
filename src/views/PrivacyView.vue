<script setup>
import { brand, contactHref } from '../brand'
</script>

<template>
    <div class="legal">
        <h1>Privacy Policy</h1>
        <p class="updated">Last updated December 26, 2026</p>
        <p v-if="brand.operator" class="operator">{{ brand.name }} is run by {{ brand.operator }}.</p>

        <p>This policy explains what information {{ brand.name }} collects through this website and how {{ brand.name }} uses
            it.</p>

        <h2>What we collect</h2>
        <ul>
            <li>Your name, so staff can call out your order.</li>
            <li>Your orders, order history and loyalty points.</li>
            <li>Your email address, if you create an account with one.</li>
            <li>Your mobile phone number, if you add one, and whether you chose to get a text for each order (your
                SMS opt-in).</li>
            <li>If you turn on notifications for an order, a push address your browser gives us for that order.</li>
        </ul>

        <h2>How we use it</h2>
        <ul>
            <li>To take, make and track your orders, and to keep your loyalty points.</li>
            <li>To sign you in, including texting you a one-time code when you sign in with your phone number.</li>
            <li>To send one text when your order is ready, only for orders where you checked "Text me when it's
                ready". We don't send marketing or promotional texts.</li>
            <li>To send one browser notification when your order is ready, only if you chose "Notify me when it's
                ready". We delete the push address once it's sent, or when you turn notifications off.</li>
        </ul>
        <p>Message frequency is one text per order you opt in for. Msg &amp; data rates may apply. Reply STOP to any
            text to stop getting them, or HELP for help.</p>

        <h2>Sharing</h2>
        <p><strong>We do not sell or share your SMS opt-in data or personal information with third parties for
                marketing purposes.</strong></p>
        <p>{{ brand.name }} uses Twilio to send texts, your browser's push service (such as Google's, Mozilla's or Apple's) to deliver notifications, and Google Firebase to store accounts and orders. They handle your
            information only to provide those services to us.</p>

        <h2>Deleting your account</h2>
        <p>You can delete your account at any time: sign in, open your <router-link to="/profile">Profile</router-link>
            and choose "Delete account". That removes your name, email address, phone number, SMS opt-in,
            pending notifications and loyalty points. Orders you placed stay in our records without your name or any link to you.</p>
        <p>To stop texts without deleting your account, reply STOP to any text.</p>

        <h2>Questions</h2>
        <p>For questions about this policy or your information, <template v-if="brand.contact">contact us at
                <a v-if="contactHref" :href="contactHref">{{ brand.contact }}</a><template v-else>{{ brand.contact }}</template></template><template v-else>ask us
                at the counter</template>.</p>

        <p class="back"><router-link to="/terms">Terms &amp; Conditions</router-link> ·
            <router-link to="/">Back to ordering</router-link></p>
    </div>
</template>
