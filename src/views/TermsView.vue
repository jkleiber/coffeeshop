<script setup>
import { brand, contactHref } from '../brand'
</script>

<template>
    <div class="legal">
        <h1>Terms &amp; Conditions</h1>
        <p class="updated">Last updated December 26, 2026</p>
        <p v-if="brand.operator" class="operator">{{ brand.name }} is run by {{ brand.operator }}.</p>

        <p>These terms cover using the {{ brand.name }} website to order, keep a loyalty account and get texts from
            {{ brand.name }}.</p>

        <h2>Ordering</h2>
        <p>{{ brand.name }} lets you order drinks on this website for pickup at the counter. Menu items, prices and
            availability can change at any time, and an item can sell out after you order it. If we can't make
            your order, staff will let you know at the counter.</p>

        <h2>Accounts and loyalty</h2>
        <p>You're responsible for keeping your sign-in details to yourself. Loyalty drinks have no cash value, and
            we may change or end the loyalty program at any time.</p>

        <h2>SMS Terms</h2>
        <p><strong>{{ brand.name }} order notifications.</strong> If you check "Text me when it's ready" when you place
            an order, we send one text to your mobile number when that order is ready for pickup. We also text you a
            one-time code when you sign in or add a phone number. We don't send marketing texts.</p>
        <ul>
            <li>Message frequency: one text per order you opt in for, plus sign-in codes you request.</li>
            <li>Message and data rates may apply.</li>
            <li>Reply <strong>STOP</strong> to any text to stop getting them. Reply <strong>HELP</strong> for help,
                or <template v-if="brand.contact">contact us at
                <a v-if="contactHref" :href="contactHref">{{ brand.contact }}</a><template v-else>{{ brand.contact }}</template></template><template v-else>ask us
                at the counter</template>.</li>
            <li>Carriers are not liable for delayed or undelivered messages.</li>
            <li>You don't have to agree to texts to order. Leave the box unchecked and pick up your order as
                usual.</li>
        </ul>

        <h2>Privacy</h2>
        <p>How {{ brand.name }} handles your information is described in our <router-link to="/privacy">Privacy
                Policy</router-link>.</p>

        <h2>Changes</h2>
        <p>We may update these terms. The date at the top shows when they last changed.</p>

        <p class="back"><router-link to="/privacy">Privacy Policy</router-link> ·
            <router-link to="/">Back to ordering</router-link></p>
    </div>
</template>
