import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { installableWeb } from './mobile/web-install.mjs'
export default defineConfig({
  plugins: [react(), installableWeb()],
})
