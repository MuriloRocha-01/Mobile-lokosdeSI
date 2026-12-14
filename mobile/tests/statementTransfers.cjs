const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const { isTransfer, searchTransfers, statementSections } = require('../src/utils/statementTransfers.ts')
const tx = (id, date, time = null) => ({ id, date, time, settled_at: date, description: 'Compra ' + id })
const tr = (id, date, extra = {}) => ({ id, from_account_id: 1, to_account_id: 2, amount: 300, date, time: null, description: '', status: 'settled', ...extra })
const names = { 1: 'Conta principal', 2: 'Nubank' }
const nameOf = id => names[id]

// mescla por dia, do mais novo ao mais antigo; transferência pode ter um dia só dela
let sections = statementSections([tx(1, '2026-12-10'), tx(2, '2026-12-08')], [tr(7, '2026-12-10'), tr(8, '2026-12-09')], false, true)
assert.deepEqual(sections.map(s => s.date), ['2026-12-10', '2026-12-09', '2026-12-08'])
assert.equal(sections[0].data.length, 2)
assert.deepEqual(sections[1].data.map(isTransfer), [true])

// no mesmo dia, mais tarde primeiro (e o horário vazio vai por último)
sections = statementSections([tx(1, '2026-12-10', '08:00')], [tr(7, '2026-12-10', { time: '20:00' }), tr(8, '2026-12-10')], false, true)
assert.deepEqual(sections[0].data.map(e => (isTransfer(e) ? 't' : 'x') + e.id), ['t7', 'x1', 't8'])

// faltando páginas de lançamentos: transferências mais antigas que o último lançamento carregado esperam
sections = statementSections([tx(1, '2026-12-10')], [tr(7, '2026-12-10'), tr(8, '2026-12-02')], false, false)
assert.deepEqual(sections.map(s => s.date), ['2026-12-10'])
assert.equal(sections[0].data.length, 2)
assert.deepEqual(statementSections([], [tr(7, '2026-12-10')], false, false), [])  // nada carregado ainda: nada de transferência solta
assert.equal(statementSections([], [tr(7, '2026-12-10')], false, true).length, 1)  // tudo carregado, só transferências

// busca: nome da conta, descrição e valor; sem acento
const list = [tr(1, '2026-12-10', { description: 'Pix do aluguel' }), tr(2, '2026-12-11', { amount: 12.5, from_account_id: 2, to_account_id: 1 })]
const ids = query => searchTransfers(list, query, nameOf).map(t => t.id)
assert.deepEqual(ids(''), [1, 2])
assert.deepEqual(ids('nubank'), [1, 2])
assert.deepEqual(ids('aluguel'), [1])
assert.deepEqual(ids('12,50'), [2])
assert.deepEqual(ids('transferencia principal 12,50'), [2])
assert.deepEqual(ids('cartao'), [])
console.log('statementTransfers: ok')
