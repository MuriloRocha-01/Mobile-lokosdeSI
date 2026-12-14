import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { TransferFormModal } from '../../src/components/TransferFormModal'
import { createTransfer, updateTransfer } from '../../src/services/api'
import { todayIso } from '../../src/utils/format'
import { account, renderScreen, transfer } from './helpers'

jest.mock('../../src/services/api', () => ({
  ...jest.requireActual('../../src/services/api'),
  createTransfer: jest.fn(),
  updateTransfer: jest.fn(),
}))

const accounts = [account(1, 'Conta principal', 300), account(2, 'Nubank', 900.5)]
const onClose = jest.fn()
const onSaved = jest.fn()
const open = (extra: { transfer?: ReturnType<typeof transfer> } = {}) =>
  renderScreen(<TransferFormModal visible accounts={accounts} onClose={onClose} onSaved={onSaved} {...extra} />)
const radio = (name: string, group: 0 | 1) => screen.getAllByRole('radio', { name })[group]

beforeEach(() => jest.clearAllMocks())

describe('TransferFormModal', () => {
  it('abre com a conta padrão como origem, a outra como destino e o saldo da origem à vista', async () => {
    await open()
    expect(screen.getByText('Transferir entre contas')).toBeOnTheScreen()
    expect(screen.getByText('Saldo de Conta principal: R$ 300,00')).toBeOnTheScreen()
    expect(radio('Conta principal', 0)).toBeChecked()
    expect(radio('Nubank', 1)).toBeChecked()
  })

  it('escolher no "Para" a conta de origem troca as duas, em vez de recusar', async () => {
    await open()
    await fireEvent.press(radio('Conta principal', 1))
    expect(radio('Nubank', 0)).toBeChecked()
    expect(radio('Conta principal', 1)).toBeChecked()
    expect(screen.getByText('Saldo de Nubank: R$ 900,50')).toBeOnTheScreen()
  })

  it('não envia sem valor e mostra o aviso', async () => {
    await open()
    await fireEvent.press(screen.getByRole('button', { name: 'Transferir' }))
    expect(await screen.findByText('Informe o valor da transferência.')).toBeOnTheScreen()
    expect(createTransfer).not.toHaveBeenCalled()
  })

  it('envia contas, valor, descrição e a data de hoje como realizada', async () => {
    ;(createTransfer as jest.Mock).mockResolvedValue(transfer(9, 1, 2, 120.5))
    await open()
    await fireEvent.changeText(screen.getByLabelText('Valor da transferência'), '120,50')
    await fireEvent.changeText(screen.getByLabelText('Descrição da transferência'), '  Pix do aluguel ')
    expect(screen.getByRole('button', { name: 'Transferir R$ 120,50' })).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole('button', { name: 'Transferir R$ 120,50' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(createTransfer).toHaveBeenCalledWith({ from_account_id: 1, to_account_id: 2, amount: 120.5, description: 'Pix do aluguel', date: todayIso(), status: 'settled' })
  })

  it('mostra o erro do servidor e não fecha o formulário', async () => {
    ;(createTransfer as jest.Mock).mockRejectedValue(new Error('Saldo inicial acima do limite.'))
    await open()
    await fireEvent.changeText(screen.getByLabelText('Valor da transferência'), '10')
    await fireEvent.press(screen.getByRole('button', { name: 'Transferir R$ 10,00' }))
    expect(await screen.findByText(/acima do limite/)).toBeOnTheScreen()
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Transferir R$ 10,00' })).toBeOnTheScreen() // dá para tentar de novo
  })

  it('edita: vem preenchido e salva pela rota de atualização, agendando se a data é futura', async () => {
    ;(updateTransfer as jest.Mock).mockResolvedValue(transfer(5, 2, 1, 50))
    await open({ transfer: transfer(5, 2, 1, 50, { date: '2999-01-10', status: 'pending', description: 'Agendada' }) })
    expect(screen.getByText('Editar transferência')).toBeOnTheScreen()
    expect(screen.getByLabelText('Valor da transferência').props.value).toBe('50')
    expect(screen.getByDisplayValue('Agendada')).toBeOnTheScreen()
    expect(screen.getByText(/Data futura: a transferência fica agendada/)).toBeOnTheScreen()
    expect(radio('Nubank', 0)).toBeChecked() // origem = a da transferência, não a padrão
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar R$ 50,00' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(createTransfer).not.toHaveBeenCalled()
    expect(updateTransfer).toHaveBeenCalledWith(5, { from_account_id: 2, to_account_id: 1, amount: 50, description: 'Agendada', date: '2999-01-10', status: 'pending' })
  })

  it('Cancelar fecha sem enviar nada', async () => {
    await open()
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(createTransfer).not.toHaveBeenCalled()
  })
})
