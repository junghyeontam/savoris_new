// Merge case definitions (for order) with recorded results into one file for the Excel builder.
import fs from 'node:fs'
const files = ['m1_tam', 'm2_dat', 'm3_duong', 'm4_tuan', 'm5_cuong']
const out = []
for (const f of files) {
  const { cases } = await import(`./${f}.mjs`)
  const res = JSON.parse(fs.readFileSync(`./results/${f}.json`, 'utf8'))
  for (const c of cases) {
    const r = res[c.id]
    if (!r) throw new Error('no result for ' + c.id)
    const d = new Date(r.at)
    const p = (n) => String(n).padStart(2, '0')
    out.push({
      member: c.member,
      mod: c.mod.replace(/^26\./, '25.'),
      sub: c.sub, id: c.id, kind: c.kind, type: c.type,
      desc: c.desc,
      steps: c.steps.map((s, i) => `Bước ${i + 1}: ${s}`).join('\n'),
      data: c.data || '',
      expected: c.expected,
      actual: r.actual,
      result: r.result,
      date: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`,
      note: `Loại: ${c.type}. Cách kiểm thử: ${c.how}.`,
      dep: c.dep ? `Chạy sau ${c.dep}` : '',
    })
  }
}
fs.writeFileSync('./final.json', JSON.stringify(out, null, 1))
const by = {}
for (const c of out) { by[c.member] ??= {}; by[c.member][c.result] = (by[c.member][c.result] ?? 0) + 1 }
console.log(out.length, JSON.stringify(by))
console.log([...new Set(out.map(c => c.mod))].join(' | '))
