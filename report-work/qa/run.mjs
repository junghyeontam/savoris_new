// usage: node run.mjs m1_tam [ID ...]
import fs from 'node:fs'
import { closeAll } from './gui.mjs'

const file = process.argv[2]
const only = process.argv.slice(3)
const { cases } = await import(`./${file}.mjs`)
const out = `./results/${file}.json`
fs.mkdirSync('./results', { recursive: true })
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {}

let pass = 0, fail = 0, err = 0
for (const c of cases) {
  if (only.length && !only.includes(c.id)) continue
  const started = new Date()
  let res
  try {
    res = await Promise.race([c.run(), new Promise((_, rej) => setTimeout(() => rej(new Error('quá thời gian 60 giây')), 60000))])
  } catch (e) {
    res = { pass: null, actual: 'LỖI KHI CHẠY: ' + (e.message ?? e) }
  }
  const { run, ...meta } = c
  prev[c.id] = { ...meta, actual: res.actual, result: res.na ? 'N/A' : res.pass === true ? 'Pass' : res.pass === false ? 'Fail' : 'Error', at: started.toISOString() }
  if (res.na) {} else if (res.pass === true) pass++; else if (res.pass === false) fail++; else err++
  console.log(`${prev[c.id].result.padEnd(5)} ${c.id.padEnd(7)} ${String(res.actual).slice(0, 170)}`)
  fs.writeFileSync(out, JSON.stringify(prev, null, 1))
}
await closeAll()
console.log(`\n== ${file}: Pass ${pass}, Fail ${fail}, Error ${err}`)
