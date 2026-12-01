import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import path from 'path'

export default defineConfig({
  resolve: { alias: { '@': path.resolve(process.cwd()) } },
  test: {
    env: loadEnv('test', process.cwd(), ''),
    testTimeout: 30000,
  },
})