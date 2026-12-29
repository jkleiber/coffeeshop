// Regression tests (npm test). Two groups:
//   unit       plain logic: pricing, reports, modifiers, brand, phone numbers
//   emulators  the Firestore rules and the /api functions, against the local
//              Firebase emulators (npm run test:emulators starts them)
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.js'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'emulators',
          include: ['tests/rules/**/*.test.js', 'tests/api/**/*.test.js'],
          environment: 'node',
          // One emulator for every file: run them one at a time
          fileParallelism: false,
          testTimeout: 20000,
          hookTimeout: 30000,
          env: {
            FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
            FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
            GCLOUD_PROJECT: 'demo-coffeeshop',
            SMS_DEV_MODE: 'true',
          },
        },
      },
    ],
  },
})
