const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const f = require('../src/utils/agendaForm.ts')

assert.equal(f.daysInMonth(2026, 2), 28)
assert.equal(f.daysInMonth(2028, 2), 29)
assert.equal(f.daysInMonth(2026, 12), 31)
assert.deepEqual(f.splitIso('2026-12-15'), { year: 2026, month: 12, day: 15 })
// 31 em um mês curto vira o último dia (a roda de data não deixa criar 31/02)
assert.equal(f.joinIso(2026, 2, 31), '2026-02-28')
assert.equal(f.joinIso(2026, 12, 5), '2026-12-05')

assert.equal(f.describeDate('2026-12-15', '2026-12-15'), 'Hoje')
assert.equal(f.describeDate('2026-12-16', '2026-12-15'), 'Amanhã')
assert.equal(f.describeDate('2027-01-01', '2026-12-31'), 'Amanhã') // virada de ano
assert.equal(f.describeDate('2026-12-25', '2026-12-15'), '25 dez. 2026')

// 15/12/2026 é uma terça-feira
const options = f.repeatOptions('2026-12-15')
assert.deepEqual(options.map((o) => o.id), ['none', 'daily', 'weekly', 'monthly', 'yearly'])
assert.equal(options.find((o) => o.id === 'weekly').hint, '(ter.)')
assert.equal(options.find((o) => o.id === 'monthly').hint, '(No dia 15)')
assert.equal(options.find((o) => o.id === 'yearly').hint, '(em 15 de dez.)')

assert.equal(f.describeRepeatKind('none', []), 'Nenhum')
assert.equal(f.describeRepeatKind('custom', [4, 0, 2, 1, 3]), 'Dias úteis')
assert.equal(f.describeRepeatKind('custom', [0, 2, 4]), 'seg, qua, sex')
assert.equal(f.describeRepeatKind('custom', [0, 1, 2, 3, 4, 5, 6]), 'Diariamente')

assert.deepEqual(f.repeatToApi('none', [], '2026-12-15'), { recurrence: 'none', recurrence_days: [] })
assert.deepEqual(f.repeatToApi('weekly', [], '2026-12-15'), { recurrence: 'weekly', recurrence_days: [1] })
assert.deepEqual(f.repeatToApi('custom', [4, 0], '2026-12-15'), { recurrence: 'weekly', recurrence_days: [0, 4] })
assert.deepEqual(f.repeatToApi('yearly', [], '2026-12-15'), { recurrence: 'yearly', recurrence_days: [] })
console.log('agendaForm ok')
