import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { InvoicePayModal } from '../../src/components/InvoicePayModal'
import type { InvoiceToPay } from '../../src/components/InvoicePayModal'
import { payInvoice, setCardAccount } from '../../src/services/api'
import { account, renderScreen } from './helpers'

jest.mock('../../src/services/api', () => ({
  ...jest.requireActual('../../src/services/api'),
  payInvoice: jest.fn(),
  setCardAccount: jest.fn(),
}))

const accounts = [account(1, 'Conta principal', 300), account(2, 'Nubank', 900.5)]
const invoice: InvoiceToPay = { cardId: 7, cardName: 'Roxinho', cardAccountId: 2, month: '2029-12', count: 2, total: 150 }
const onClose = jest.fn()
const onPaid = jest.fn()
const open = (extra: Partial<InvoiceToPay> = {}) => renderScreen(<InvoicePayModal invoice={{ ...invoice, ...extra }} accounts={accounts} onClose={onClose} onPaid={onPaid} />)

beforeEach(() => {
  jest.clearAllMocks()
  ;(payInvoice as jest.Mock).mockResolvedValue({ card_id: 7, month: '2029-12', paid: 2, total: 150, account_id: 2, date: '2030-01-01' })
  ;(setCardAccount as jest.Mock).mockResolvedValue({})
})

describe('InvoicePayModal', () => {
  it('mostra o cartão, o valor e quantas compras serão baixadas, com a conta do cartão já escolhida', async () => {
    await open()
    expect(screen.getByText('Pagar fatura')).toBeOnTheScreen()
    expect(screen.getByText(/Roxinho · vencimento em/)).toBeOnTheScreen()
    expect(screen.getByText('R$ 150,00')).toBeOnTheScreen()
    expect(screen.getByText(/2 compras pendentes viram pagas/)).toBeOnTheScreen()
    expect(screen.getByRole('radio', { name: 'Nubank' })).toBeChecked()
    expect(screen.getByText('Saldo de Nubank: R$ 900,50')).toBeOnTheScreen()
  })

  it('paga com a conta do cartão, sem mexer no vínculo', async () => {
    await open()
    expect(screen.queryByLabelText('Lembrar a conta deste cartão')).not.toBeOnTheScreen() // mesma conta: nada a lembrar
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 150,00' }))
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1))
    expect(payInvoice).toHaveBeenCalledWith(7, { month: '2029-12', account_id: 2 })
    expect(setCardAccount).not.toHaveBeenCalled()
  })

  it('sem conta no cartão, começa pela conta padrão', async () => {
    await open({ cardAccountId: null })
    expect(screen.getByRole('radio', { name: 'Conta principal' })).toBeChecked()
  })

  it('avisa quando o saldo da conta é menor que a fatura', async () => {
    await open({ total: 1000 })
    expect(screen.getByText(/menor que a fatura/)).toBeOnTheScreen()
  })

  it('escolher outra conta e marcar "sempre" também guarda a conta do cartão', async () => {
    await open()
    await fireEvent.press(screen.getByRole('radio', { name: 'Conta principal' }))
    await fireEvent(screen.getByLabelText('Lembrar a conta deste cartão'), 'valueChange', true)
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 150,00' }))
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1))
    expect(payInvoice).toHaveBeenCalledWith(7, { month: '2029-12', account_id: 1 })
    expect(setCardAccount).toHaveBeenCalledWith(7, 1)
  })

  it('outra conta sem marcar "sempre" paga só desta vez', async () => {
    await open()
    await fireEvent.press(screen.getByRole('radio', { name: 'Conta principal' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 150,00' }))
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1))
    expect(setCardAccount).not.toHaveBeenCalled()
  })

  it('erro do servidor aparece e a fatura não é dada como paga', async () => {
    ;(payInvoice as jest.Mock).mockRejectedValue(new Error('Não há compras pendentes nesta fatura.'))
    await open()
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 150,00' }))
    expect(await screen.findByText('Não há compras pendentes nesta fatura.')).toBeOnTheScreen()
    expect(onPaid).not.toHaveBeenCalled()
    expect(setCardAccount).not.toHaveBeenCalled()
  })

  it('falha ao guardar a conta do cartão não desfaz o pagamento', async () => {
    ;(setCardAccount as jest.Mock).mockRejectedValue(new Error('falhou'))
    await open()
    await fireEvent.press(screen.getByRole('radio', { name: 'Conta principal' }))
    await fireEvent(screen.getByLabelText('Lembrar a conta deste cartão'), 'valueChange', true)
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 150,00' }))
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1))
  })

  it('uma compra só usa o singular; Cancelar fecha sem pagar', async () => {
    await open({ count: 1 })
    expect(screen.getByText(/1 compra pendente vira paga/)).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(payInvoice).not.toHaveBeenCalled()
  })
})
