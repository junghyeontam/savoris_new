import { page, staffLogin, closeAll, WEB } from './gui.mjs'
import * as fx from './fx.mjs'
import { sql } from './lib.mjs'
const t = await fx.table(1)
const p = await page({ viewport: { width: 1920, height: 1080 } })
await staffLogin(p, 'staff1.cn01'); await p.goto(WEB + '/nha-hang/ban-hang'); await p.locator('input[aria-label="Tìm bàn"]').waitFor()
await p.locator('.pos-floor-tabs button', { hasText: t.area.name }).first().click()
await p.locator('button.table-tile', { hasText: t.name }).first().click(); await p.waitForTimeout(800)
const b = p.locator('.pos-add-dish')
console.log('count', await b.count(), 'visible', await b.isVisible(), 'enabled', await b.isEnabled(), 'box', JSON.stringify(await b.boundingBox()))
await p.screenshot({ path: 'C:/Users/nguye/AppData/Local/Temp/claude/456ae7076713e28d/9b56e886-4a25-4d61-b624-9ca89cef7a70/scratchpad/pos1920.png' })
console.log((await p.locator('.pos-order').innerText()).slice(0, 400))
await closeAll()
