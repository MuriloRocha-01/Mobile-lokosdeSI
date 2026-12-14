export interface ForecastMonth { month: string; income: number; expense: number; balance: number }
export interface SimulatedMonth extends ForecastMonth { baseBalance: number }

const cents = (value: number) => Math.round(value * 100) / 100

/**
 * "E se eu gastasse X% a mais ou a menos?": refaz o saldo projetado mês a mês com as saídas previstas multiplicadas por (1 + percentual / 100).
 * As entradas ficam como estão; o ponto de partida é o saldo realizado de hoje (`opening`), como na previsão do servidor.
 */
export function simulateForecast(opening: number, forecast: ForecastMonth[], percent: number): SimulatedMonth[] {
  const factor = 1 + percent / 100
  let balance = opening
  return forecast.map(item => {
    const expense = cents(item.expense * factor)
    balance = cents(balance + item.income - expense)
    return { month: item.month, income: item.income, expense, balance, baseBalance: item.balance }
  })
}
