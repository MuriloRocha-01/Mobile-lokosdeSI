const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const c = require('../src/utils/agendaCalendar.ts')

assert.deepEqual(c.monthRange(2026, 11), { from: '2026-12-01', to: '2026-12-31' })
assert.deepEqual(c.monthRange(2028, 1), { from: '2028-02-01', to: '2028-02-29' }) // bissexto
assert.deepEqual(c.monthRange(2026, 1), { from: '2026-02-01', to: '2026-02-28' })

const item = (id, date, time, title) => ({ id, title, type: 'tarefa', date, time, status: 'pendente', start_date: null, recurrence: 'none', recurrence_days: [], recurrence_until: null, reminder_minutes: null })
const days = c.groupByDay([item(1, '2026-12-17', '09:00', 'Vivo'), item(2, '2026-12-17', null, 'Natal'), item(3, '2026-12-05', '09:00', 'Faculdade'), item(4, '2026-12-17', '08:00', 'Academia')])
assert.deepEqual(Object.keys(days).sort(), ['2026-12-05', '2026-12-17'])
// dia todo primeiro, depois por hora
assert.deepEqual(days['2026-12-17'].map((i) => i.id), [2, 4, 1])

// cabe tudo: sem "+N"; passou: a última vaga vira "+N" e nada some sem aviso
assert.deepEqual(c.chipLayout(0, 3), { shown: 0, extra: 0 })
assert.deepEqual(c.chipLayout(3, 3), { shown: 3, extra: 0 })
assert.deepEqual(c.chipLayout(5, 3), { shown: 2, extra: 3 })
assert.deepEqual(c.chipLayout(2, 1), { shown: 0, extra: 2 })
assert.deepEqual(c.chipLayout(1, 1), { shown: 1, extra: 0 })
assert.deepEqual(c.chipLayout(4, 0), { shown: 0, extra: 4 })

assert.equal(c.dayTitle('2026-12-17', '2026-12-17'), 'Hoje · Quinta-feira, 17 de dezembro')
assert.equal(c.dayTitle('2026-12-25', '2026-12-17'), 'Sexta-feira, 25 de dezembro')
assert.equal(c.dayTitle('2027-01-01', '2026-12-17'), 'Sexta-feira, 1 de janeiro de 2027')

assert.equal(c.describeRepeat({ recurrence: 'none', recurrence_days: [] }), '')
assert.equal(c.describeRepeat({ recurrence: 'weekly', recurrence_days: [4, 0, 2] }), 'Seg, Qua e Sex')
assert.equal(c.describeRepeat({ recurrence: 'weekly', recurrence_days: [0, 1, 2, 3, 4] }), 'Dias úteis')
assert.equal(c.describeRepeat({ recurrence: 'yearly', recurrence_days: [] }), 'Todo ano')
console.log('agendaCalendar ok')
