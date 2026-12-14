const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const { searchTransactions } = require('../src/utils/searchTransactions.ts')
const t = (id, description, category, amount, payment_method, card) => ({ id, description, category: { name: category }, amount, payment_method, card: card ? { name: card } : null })
const items = [t(1, 'Almoço com a equipe', 'Alimentação', 32.5, 'pix'), t(2, 'Uber', 'Transporte', 18, 'credit_card', 'Nubank'), t(3, 'Salário', 'Salário', 3000, 'pix')]
const ids = query => searchTransactions(items, query).map(item => item.id)
assert.deepEqual(ids(''), [1, 2, 3])
assert.deepEqual(ids('almoco'), [1])        // sem acento
assert.deepEqual(ids('ALIMENTAÇÃO'), [1])   // maiúsculas e acento
assert.deepEqual(ids('nubank'), [2])        // cartão
assert.deepEqual(ids('32,50'), [1])         // valor
assert.deepEqual(ids('pix salario'), [3])   // todas as palavras
assert.deepEqual(ids('xyz'), [])
console.log('search: ok')
