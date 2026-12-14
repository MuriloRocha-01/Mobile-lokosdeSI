import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { AccountsScreen } from '../../src/screens/AccountsScreen'
import { deleteTransfer, getAccounts, getNetWorth, getTransfers } from '../../src/services/api'
import { account, renderScreen, transfer } from './helpers'

jest.mock('../../src/services/api', () => ({
  ...jest.requireActual('../../src/services/api'),
  getAccounts: jest.fn(),
  getTransfers: jest.fn(),
  getNetWorth: jest.fn(),
  deleteTransfer: jest.fn(),
}))

const onClose = jest.fn()
const onChanged = jest.fn()
const two = [account(1, 'Conta principal', 300), account(2, 'Nubank', 900.5)]
const open = () => renderScreen(<AccountsScreen onClose={onClose} onChanged={onChanged} />)

beforeEach(() => {
  jest.clearAllMocks()
  ;(getAccounts as jest.Mock).mockResolvedValue(two)
  ;(getTransfers as jest.Mock).mockResolvedValue([])
  ;(getNetWorth as jest.Mock).mockResolvedValue({ accounts_total: 1200.5, investments_total: 0, debts_total: 0, net_worth: 1200.5, accounts: [], debts: [] })
})

describe('AccountsScreen', () => {
  it('lista as contas com o saldo de cada uma e o total somado', async () => {
    await open()
    expect(await screen.findByText('Conta principal')).toBeOnTheScreen()
    expect(screen.getByText('Nubank')).toBeOnTheScreen()
    expect(screen.getByText('Padrão')).toBeOnTheScreen()
    expect(screen.getByText('R$ 300,00')).toBeOnTheScreen()
    expect(screen.getByText('R$ 900,50')).toBeOnTheScreen()
    expect(screen.getByText('R$ 1.200,50')).toBeOnTheScreen() // saldo somado
  })

  it('com uma conta só, não oferece transferir (não haveria para onde)', async () => {
    ;(getAccounts as jest.Mock).mockResolvedValue([account(1, 'Conta principal', 0)])
    await open()
    await screen.findByText('Conta principal')
    expect(screen.queryByText('Transferir entre contas')).not.toBeOnTheScreen()
  })

  it('com duas ou mais contas, oferece transferir e abre o formulário', async () => {
    await open()
    await fireEvent.press(await screen.findByText('Transferir entre contas'))
    expect(await screen.findByText('O dinheiro muda de conta. Não conta como receita nem como despesa.')).toBeOnTheScreen()
  })

  it('mostra as transferências recentes com os nomes das contas, a descrição e o valor', async () => {
    ;(getTransfers as jest.Mock).mockResolvedValue([
      transfer(1, 2, 1, 200, { description: 'Pix de teste' }),
      transfer(2, 2, 1, 50, { date: '2999-01-10', status: 'pending' }),
    ])
    await open()
    expect(await screen.findByText('Transferências recentes')).toBeOnTheScreen()
    expect(screen.getAllByText('Nubank → Conta principal')).toHaveLength(2)
    expect(screen.getByText(/Pix de teste/)).toBeOnTheScreen()
    expect(screen.getByText(/agendada/)).toBeOnTheScreen()
    expect(screen.getByText('R$ 200,00')).toBeOnTheScreen()
  })

  it('desfazer uma transferência chama a API, recarrega e avisa a tela de fora', async () => {
    ;(getTransfers as jest.Mock).mockResolvedValue([transfer(1, 2, 1, 200)])
    ;(deleteTransfer as jest.Mock).mockResolvedValue(undefined)
    await open()
    await screen.findByText('Transferências recentes')
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer transferência' }))
    await waitFor(() => expect(deleteTransfer).toHaveBeenCalledWith(1))
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(getAccounts).toHaveBeenCalledTimes(2) // carga inicial + recarga
  })

  it('tocar numa transferência abre a edição dela', async () => {
    ;(getTransfers as jest.Mock).mockResolvedValue([transfer(1, 2, 1, 200, { description: 'Pix de teste' })])
    await open()
    await fireEvent.press(await screen.findByRole('button', { name: /Editar transferência de Nubank para Conta principal/ }))
    expect(await screen.findByText('Editar transferência')).toBeOnTheScreen()
    expect(screen.getByDisplayValue('Pix de teste')).toBeOnTheScreen()
  })

  it('mostra o erro quando o servidor falha', async () => {
    ;(getAccounts as jest.Mock).mockRejectedValue(new Error('Não foi possível conectar ao servidor.'))
    await open()
    expect(await screen.findByText(/Não foi possível conectar/)).toBeOnTheScreen()
  })

  it('mostra o patrimônio líquido só quando há investimento ou dívida no cartão', async () => {
    await open()
    await screen.findByText('Conta principal')
    expect(screen.queryByText('Patrimônio líquido')).not.toBeOnTheScreen() // sem os dois, repetiria o saldo somado
  })

  it('patrimônio líquido: contas, investimentos e o que falta pagar em cada cartão', async () => {
    ;(getNetWorth as jest.Mock).mockResolvedValue({
      accounts_total: 1000, investments_total: 500, debts_total: 200, net_worth: 1300, accounts: [],
      debts: [{ card_id: 1, name: 'Roxinho', last_four: '1234', total: 200 }],
    })
    await open()
    expect(await screen.findByText('Patrimônio líquido')).toBeOnTheScreen()
    expect(screen.getByText('R$ 1.300,00')).toBeOnTheScreen()
    expect(screen.getByText('Investimentos')).toBeOnTheScreen()
    expect(screen.getByText('A pagar · Roxinho 1234')).toBeOnTheScreen()
    expect(screen.getByText('− R$ 200,00')).toBeOnTheScreen()
  })

  it('se o patrimônio falhar, o resto da tela continua', async () => {
    ;(getNetWorth as jest.Mock).mockRejectedValue(new Error('falhou'))
    await open()
    expect(await screen.findByText('Conta principal')).toBeOnTheScreen()
    expect(screen.queryByText('Patrimônio líquido')).not.toBeOnTheScreen()
  })

  it('Voltar fecha a tela', async () => {
    await open()
    await screen.findByText('Conta principal')
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
