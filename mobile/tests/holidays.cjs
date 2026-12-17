const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const h = require('../src/utils/holidays.ts')

// Páscoa de anos conhecidos (calendário oficial)
assert.deepEqual(h.easterSunday(2024), { month0: 2, day: 31 })
assert.deepEqual(h.easterSunday(2025), { month0: 3, day: 20 })
assert.deepEqual(h.easterSunday(2026), { month0: 3, day: 5 })
assert.deepEqual(h.easterSunday(2027), { month0: 2, day: 28 })

const y26 = h.holidaysOfYear(2026)
assert.equal(y26.length, 14)
// 2026: Carnaval 16 e 17/02, Sexta-feira Santa 03/04, Corpus Christi 04/06
assert.deepEqual(y26.filter((x) => x.name === 'Carnaval').map((x) => x.date), ['2026-02-16', '2026-02-17'])
assert.equal(y26.find((x) => x.name === 'Sexta-feira Santa').date, '2026-04-03')
assert.equal(y26.find((x) => x.name === 'Corpus Christi').date, '2026-06-04')
assert.equal(y26.find((x) => x.name === 'Natal').date, '2026-12-25')
// 2028 é bissexto: Páscoa em 16/04, Carnaval em 28 e 29/02
assert.deepEqual(h.holidaysOfYear(2028).filter((x) => x.name === 'Carnaval').map((x) => x.date), ['2028-02-28', '2028-02-29'])
// em ordem de data, sem datas repetidas por engano
assert.deepEqual(y26.map((x) => x.date), [...y26.map((x) => x.date)].sort())
// Consciência Negra: nacional só desde 2024
assert.equal(h.holidaysOfYear(2024).find((x) => x.name === 'Consciência Negra').kind, 'nacional')
assert.equal(h.holidaysOfYear(2023).find((x) => x.name === 'Consciência Negra').kind, 'comemorativo')
// só a Páscoa e o Carnaval/Corpus Christi não são feriado nacional "de lei"
assert.equal(y26.find((x) => x.name === 'Páscoa').kind, 'comemorativo')

// período: atravessa a virada do ano
const range = h.holidaysByDay('2026-12-20', '2027-01-05')
assert.deepEqual(Object.keys(range).sort(), ['2026-12-25', '2027-01-01'])
assert.equal(range['2026-12-25'][0].name, 'Natal')
assert.deepEqual(h.holidaysByDay('2026-12-02', '2026-12-10'), {})
console.log('holidays ok')
