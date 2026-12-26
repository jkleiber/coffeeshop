import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router' // Import the router file we created earlier
import './assets/main.css'
import { useToastStore, describeError } from './stores/toastStore'
import { listenToBrand } from './brand'

const app = createApp(App)

app.use(createPinia())
app.use(router) // Tell Vue to use the router

// Surface any error nothing else caught, so failures are never silent
const toast = useToastStore()
const reportError = (err) => {
  console.error(err)
  const { message, detail } = describeError(err)
  toast.error(message, detail)
}
app.config.errorHandler = (err) => reportError(err)
window.addEventListener('unhandledrejection', (event) => reportError(event.reason))

listenToBrand()
app.mount('#app')