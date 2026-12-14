const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const { parseQuickEntry } = require('../src/utils/quickEntry.ts')
const categories = [
  { id: 1, name: 'Salário', type: 'income', icon: 'salary', color: '#000', is_default: true },
  { id: 2, name: 'Freelance', type: 'income', icon: 'freelance', color: '#000', is_default: true },
  { id: 3, name: 'Alimentação', type: 'expense', icon: 'food', color: '#000', is_default: true },
  { id: 4, name: 'Locomoção/Transporte', type: 'expense', icon: 'transport', color: '#000', is_default: true },
  { id: 5, name: 'Lazer', type: 'expense', icon: 'leisure', color: '#000', is_default: true },
]
const p = text => parseQuickEntry(text, categories)

let r = p('almoço 32 pix')
assert.deepEqual([r.amount, r.type, r.method, r.categoryId, r.description, r.dayOffset], [32, 'expense', 'pix', 3, 'almoço', null])
r = p('Uber 18,50 ontem')
assert.deepEqual([r.amount, r.categoryId, r.dayOffset, r.description], [18.5, 4, 1, 'Uber'])
r = p('recebi 1.500 salário')
assert.deepEqual([r.amount, r.type, r.categoryId], [1500, 'income', 1])
r = p('R$ 12,90 cinema no débito')
assert.deepEqual([r.amount, r.method, r.categoryId], [12.9, 'debit_card', 5])
r = p('32 reais no mercado dinheiro')
assert.deepEqual([r.amount, r.method, r.categoryId], [32, 'cash', 3])
r = p('+200 freela')
assert.deepEqual([r.amount, r.type, r.categoryId], [200, 'income', 2])
r = p('algo sem valor')
assert.equal(r.amount, null)
r = p('pizza 45 crédito hoje')
assert.deepEqual([r.amount, r.method, r.dayOffset, r.categoryId], [45, 'credit_card', 0, 3])
r = p('café 7')
assert.deepEqual([r.amount, r.categoryId], [7, 3])
console.log('quickEntry: ok')
