import { createApp } from 'vue'
import { initLanguage } from './language.ts'
import App from './App.vue'
import './style.css'

const demo = !import.meta.env.DEV && document.querySelector('meta[name="desk-mode"]')?.getAttribute('content') === 'demo'
initLanguage(demo)
createApp(App, { demo }).mount('#app')
