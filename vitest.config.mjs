import { defineConfig } from 'vitest/config'

// בדיקות שרת העיבוד (server/ ו-api/) — נפרדות מבדיקות ה-node:test של האפליקציה
export default defineConfig({
  test: { include: ['tests/server/**/*.test.ts'], environment: 'node' },
})
