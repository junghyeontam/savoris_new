// Browser helper: real Chrome/Edge driven by Playwright against the Vite dev server.
import { createRequire } from 'node:module'
const require = createRequire('D:/SAVORIS/savoris_fe/package.json')
const { chromium } = require('@playwright/test')

export const WEB = 'http://localhost:5173'
let browsers = {}

export async function browser(channel = 'chrome') {
  browsers[channel] ??= await chromium.launch({ channel, headless: true })
  return browsers[channel]
}

export async function page(opts = {}) {
  const b = await browser(opts.channel)
  const ctx = await b.newContext({ viewport: opts.viewport ?? { width: 1366, height: 820 }, locale: 'vi-VN', ...(opts.context ?? {}) })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  return p
}

export async function staffLogin(p, username, password = 'savoris123') {
  await p.goto(WEB + '/nha-hang/dang-nhap')
  await p.locator('input[autocomplete="username"]').fill(username)
  await p.locator('input[autocomplete="current-password"]').fill(password)
  await p.locator('button.al-submit').click()
  await p.waitForURL((u) => !u.pathname.endsWith('/dang-nhap'), { timeout: 15000 })
}

export async function closeAll() {
  for (const b of Object.values(browsers)) await b.close()
  browsers = {}
}
