// Local-only browser test with a synthetic microphone (see the HTML fixture). Start Vite before running; no accounts or cloud calls.
import { chromium, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
const base = process.env.ST_AUDIO_TEST_URL || 'http://127.0.0.1:5173'
for (const [engine, browserType, ext, type] of [['Chromium', chromium, 'webm', 'audio/webm'], ['WebKit', webkit, 'webm', 'audio/webm']]) {
const browser = await browserType.launch({ headless: true })
try {
  const page = await browser.newPage()
  page.on('pageerror', e => console.error('pageerror', e.message))
  // Synthetic microphone (440Hz tone), so the test does not depend on the host's media devices.
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = async function () {
      const ctx = new AudioContext(), osc = ctx.createOscillator(), dest = ctx.createMediaStreamDestination()
      osc.connect(dest); osc.start(); await ctx.resume().catch(() => undefined)
      return dest.stream
    }
  })
  await page.goto(base + '/tests/meetingRecorder.browser.html')

  // Finished recording → one file handed to the upload flow, backup kept until upload succeeds
  await page.getByRole('button', { name: 'התחלת הקלטה' }).click()
  await page.getByRole('button', { name: 'השהיה' }).waitFor()
  await page.waitForTimeout(6500)
  await page.getByRole('button', { name: 'סיום ושליחה לעיבוד' }).click()
  await page.waitForFunction(() => document.querySelector('#result').textContent.startsWith('{'))
  const finished = JSON.parse(await page.locator('#result').textContent())
  assert.match(finished.name, new RegExp('^הקלטה-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.' + ext + '$'))
  assert.equal(finished.type, type)
  assert(finished.size > 5_000 && finished.size < 60_000, 'size ' + finished.size)
  assert(finished.seconds > 5.5 && finished.seconds < 8, 'decoded seconds ' + finished.seconds)
  assert.equal(await page.evaluate(() => window.pending()), 1)
  console.log(JSON.stringify({ engine, finished }))

  // Reload mid-recording → recovery banner offers the backed-up chunks
  await page.reload()
  await page.getByRole('button', { name: 'מחיקה' }).first().waitFor()
  page.on('dialog', d => d.accept())
  await page.getByRole('button', { name: 'מחיקה' }).click()
  await page.waitForFunction(() => window.pending().then(n => n === 0))
  await page.getByRole('button', { name: 'התחלת הקלטה' }).click()
  await page.getByRole('button', { name: 'השהיה' }).waitFor()
  await page.waitForTimeout(6000)
  await page.reload()
  await page.getByRole('button', { name: 'העלאה לעיבוד' }).click()
  await page.waitForFunction(() => document.querySelector('#result').textContent.startsWith('{'))
  const recovered = JSON.parse(await page.locator('#result').textContent())
  assert(recovered.size > 1_000, 'recovered size ' + recovered.size)
  assert(recovered.seconds > 4, 'recovered chunks decode as one recording: ' + recovered.seconds)
  console.log(JSON.stringify({ engine, recovered }))
} finally { await browser.close() }
}
