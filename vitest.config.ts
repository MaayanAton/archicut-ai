import { defineConfig, mergeConfig } from 'vitest/config'
import app from './vite.config.ts'

// Some tests build whole houses, or look at every blanket of the library. On a busy computer (the one that publishes the
// site is one) they may take longer than the usual five seconds.
export default mergeConfig(app, defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } }))
