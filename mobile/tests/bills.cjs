const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
for (const ext of ['.ts','.tsx']) require.extensions[ext] = (module, path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,path)
const { collectBills, fixedBillDates } = require('../src/services/reminders/bills.ts')
const { planBillReminders } = require('../src/services/reminders/plan.ts')

// conta fixa mensal no dia 31: mês curto usa o último dia
assert.deepEqual(fixedBillDates({ id: 1, name: 'x', amount: 1, recurrence: 'monthly', starts: '2026-01-31', until: null }, '2027-02-01', '2027-04-30'), ['2027-02-28', '2027-03-31', '2027-04-30'])
// anual só no mês certo, e respeita o fim
assert.deepEqual(fixedBillDates({ id: 2, name: 'y', amount: 1, recurrence: 'yearly', starts: '2026-03-10', until: null }, '2026-12-14', '2027-03-31'), ['2027-03-10'])
assert.deepEqual(fixedBillDates({ id: 3, name: 'z', amount: 1, recurrence: 'monthly', starts: '2026-01-05', until: '2027-01-05' }, '2026-12-14', '2027-02-28'), ['2027-01-05'])

const bills = collectBills({
  today: '2026-12-14', windowDays: 45,
  pending: [
    { id: 10, description: 'Boleto internet', amount: 99.9, date: '2026-12-20', type: 'expense', status: 'pending', recurrence_parent_id: 7 },
    { id: 11, description: 'Atrasado', amount: 5, date: '2026-12-01', type: 'expense', status: 'pending' }, // vencido: não avisa
    { id: 12, description: 'Receita', amount: 5, date: '2026-12-21', type: 'income', status: 'pending' },
    { id: 13, description: 'Já paga', amount: 5, date: '2026-12-22', type: 'expense', status: 'settled' },
  ],
  fixed: [{ id: 7, name: 'Boleto internet', amount: 99.9, recurrence: 'monthly', starts: '2026-06-20', until: null }],
  invoices: [{ card_id: 1, month: '2026-12', due: '2026-12-25', total: 800, items: [{ status: 'pending' }] }, { card_id: 2, month: '2026-12', due: '2026-12-26', total: 300, items: [{ status: 'settled' }] }],
})
// dezembro/20 vem do lançamento pendente (sem duplicar pela conta fixa); janeiro/20 vem da projeção; fevereiro/20 está fora dos 45 dias
assert.deepEqual(bills.map(b => b.key), ['tx10|2026-12-20', 'inv1|2026-12', 'fix7|2027-01-20'])

const now = new Date(2026, 11, 14, 10, 0)
const plan = planBillReminders(bills, now, new Date(2027, 0, 28))
assert.deepEqual(plan.map(p => p.title), ['Conta vence amanhã', 'Conta vence hoje', 'Fatura vence amanhã', 'Fatura vence hoje', 'Conta vence amanhã', 'Conta vence hoje'])
assert.equal(plan[0].at.getTime(), new Date(2026, 11, 19, 9).getTime())
assert.equal(plan[1].at.getTime(), new Date(2026, 11, 20, 8).getTime())
assert.equal(plan[0].body, 'Boleto internet · R$ 99,90')
assert.ok(plan.every(p => p.key.startsWith('finance|')))
// o que já passou não entra
assert.equal(planBillReminders([{ key: 'a', title: 'a', amount: 1, date: '2026-12-14', kind: 'bill' }], now, new Date(2027, 0, 28)).length, 0)
console.log('bills: ok')
