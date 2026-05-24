import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

const demo = !import.meta.env.DEV && document.querySelector('meta[name="desk-mode"]')?.getAttribute('content') === 'demo'
createApp(App, { demo }).mount('#app')
