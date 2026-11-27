import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { ensureWebFont } from './lib/font'
import { applyPrefs, loadPrefs } from './lib/prefs'
import './styles/tokens.css'
import './styles/global.css'

applyPrefs(loadPrefs())
ensureWebFont()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
