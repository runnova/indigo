import { render } from 'solid-js/web'
import './styles/index.css'
import './styles/settings.css'
import './styles/defaults.css'
import './styles/messagelist.css'
import './styles/reuse.css'
import './styles/mobile.css'
import { initStorage } from './core/storage/kv.js'
import { loadBootData } from './core/storage/bootData.js'
import { migrateLegacyStorage } from './core/storage/migrateLegacy.js'

const root = document.getElementById('root')
const SDK_STORAGE_KEY = 'rotur:app_8e2233f6e4b5a577'

function activeAccount() {
  try {
    const raw = window.localStorage.getItem(SDK_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

async function boot() {
  try {
    await migrateLegacyStorage()
  } catch (err) {
    console.warn('[boot] legacy storage migration failed', err)
  }

  await initStorage()

  const account = activeAccount()
  const token = account?.access_token ?? null
  const owner = account?.user?.id ?? null
  await loadBootData({
    keys: [
      'state',
      owner != null ? `indigo_user_state:${owner}` : null,
      token ? `indigo_user_state:${token}` : null,
      'themes',
      'workspace',
      'indigo_accounts',
    ],
    prefixes: ['voice_'],
  })

  const { default: App } = await import('./App.jsx')
  render(() => <App />, root)
}

boot()
