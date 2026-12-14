const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const { simulateForecast } = require('../src/utils/whatIf.ts')
const forecast = [{ month: '2026-12', income: 1000, expense: 600, balance: 900 }, { month: '2027-01', income: 1000, expense: 700, balance: 1200 }]
// 0%: igual à previsão do servidor (saldo de hoje = 500)
assert.deepEqual(simulateForecast(500, forecast, 0).map(m => m.balance), [900, 1200])
// +10% nas saídas: 600→660 e 700→770
const more = simulateForecast(500, forecast, 10)
assert.deepEqual(more.map(m => m.expense), [660, 770])
assert.deepEqual(more.map(m => m.balance), [840, 1070])
assert.deepEqual(more.map(m => m.baseBalance), [900, 1200])
// -50%
assert.deepEqual(simulateForecast(500, forecast, -50).map(m => m.balance), [1200, 1850])
assert.deepEqual(simulateForecast(500, [], 30), [])
console.log('whatif: ok')
