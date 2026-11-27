import { page, staffLogin, closeAll } from './gui.mjs'
const p = await page()
await staffLogin(p, 'admin')
console.log('after login url:', p.url())
console.log((await p.locator('body').innerText()).slice(0, 400))
await closeAll()
