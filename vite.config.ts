import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { localDbPlugin } from './server/plugin.ts'

export default defineConfig(({ command }) => ({
  plugins: [react(), localDbPlugin(), ...(command === 'build' ? [viteSingleFile()] : [])],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
}))
