const fs = require('fs')
const dir = 'D:/SAVORIS/savoris_be/src/main/java/com/savoris/controller'
for (const f of fs.readdirSync(dir)) {
  const s = fs.readFileSync(dir + '/' + f, 'utf8')
  const base = (s.match(/@RequestMapping\(\s*"([^"]*)"/) || [, ''])[1]
  const parts = s.split(/(?=\n\s*@(?:Get|Post|Put|Patch|Delete)Mapping)/).slice(1)
  for (const p of parts) {
    const m = p.match(/@(Get|Post|Put|Patch|Delete)Mapping(\(\s*(value\s*=\s*|path\s*=\s*)?"([^"]*)")?/)
    if (!m) continue
    const pre = (p.match(/@PreAuthorize\((.*)\)\s*\n/) || [])[1]
    console.log(`${m[1].toUpperCase().padEnd(6)} ${base}${m[4] || ''}  ${(pre || '-').replace(/Roles\./, '')}`)
  }
}
