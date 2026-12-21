import { render } from 'solid-js/web'
import './styles/index.css'
import './styles/defaults.css'
import './styles/messagelist.css'
import './styles/reuse.css'
import './styles/mobile.css'
import { initStorage } from './core/storage/kv.js'
import { migrateLegacyStorage } from './core/storage/migrateLegacy.js'

const root = document.getElementById('root')

async function boot() {
  try {
    await migrateLegacyStorage()
  } catch (err) {
    console.warn('[boot] legacy storage migration failed', err)
  }

  await initStorage()

  const { default: App } = await import('./App.jsx')
  render(() => <App />, root)
}

boot()
