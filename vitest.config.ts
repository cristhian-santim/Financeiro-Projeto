import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'node:path'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: { include: ['tests/**/*.test.{ts,tsx}'], exclude: process.env.PARITY ? [] : ['tests/e2e/**', '**/node_modules/**'], environment: 'node', testTimeout: 20000, hookTimeout: 20000 },
})
