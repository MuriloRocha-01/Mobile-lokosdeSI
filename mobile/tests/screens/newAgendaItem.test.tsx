import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { NewAgendaItemScreen } from '../../src/screens/NewAgendaItemScreen'
import { createAgendaItem } from '../../src/services/api'
import { renderScreen } from './helpers'

jest.mock('../../src/services/api', () => ({
  ...jest.requireActual('../../src/services/api'),
  createAgendaItem: jest.fn(),
}))

const onClose = jest.fn()
const onSaved = jest.fn()
const open = (initialDate?: string) => renderScreen(<NewAgendaItemScreen onClose={onClose} onSaved={onSaved} initialDate={initialDate} />)

// Hoje = quinta, 17/12/2026.
beforeAll(() => { jest.useFakeTimers({ now: new Date(2026, 11, 17, 10, 0), advanceTimers: true }) })
afterAll(() => { jest.useRealTimers() })

beforeEach(() => {
  jest.clearAllMocks()
  ;(createAgendaItem as jest.Mock).mockResolvedValue({ id: 1 })
})

describe('NewAgendaItemScreen', () => {
  it('abre com hoje, dia todo, lembrete na hora e sem repetição', async () => {
    await open()
    expect(screen.getByLabelText('Data: Hoje')).toBeOnTheScreen()
    expect(screen.getByLabelText('Hora: Dia todo')).toBeOnTheScreen()
    expect(screen.getByLabelText('Lembrete: Na hora')).toBeOnTheScreen()
    expect(screen.getByLabelText('Repetir: Nenhum')).toBeOnTheScreen()
    expect(screen.getByLabelText('Tipo: Tarefa')).toBeOnTheScreen()
  })

  it('aberto pelo calendário, já vem com o dia que foi tocado', async () => {
    await open('2026-12-25')
    expect(screen.getByLabelText('Data: 25 dez. 2026')).toBeOnTheScreen()
  })

  it('sem nome, não salva e avisa', async () => {
    await open()
    await fireEvent.press(screen.getByText('Salvar'))
    expect(await screen.findByText('Dê um nome ao item.')).toBeOnTheScreen()
    expect(createAgendaItem).not.toHaveBeenCalled()
  })

  it('salva um item simples com o que está na tela', async () => {
    await open('2026-12-25')
    await fireEvent.changeText(screen.getByLabelText('Nome'), '  Ceia de Natal  ')
    await fireEvent.press(screen.getByText('Salvar'))
    await waitFor(() => expect(createAgendaItem).toHaveBeenCalledWith({
      title: 'Ceia de Natal', type: 'tarefa', date: '2026-12-25', time: null, recurrence: 'none', recurrence_days: [], reminder_minutes: 0,
    }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('“Ceia de Natal” adicionado à agenda'))
  })

  it('Repetir mostra as opções com o detalhe do dia e vira rotina ao escolher', async () => {
    await open('2026-12-15') // terça
    await fireEvent.press(screen.getByLabelText('Repetir: Nenhum'))
    expect(await screen.findByText('(ter.)')).toBeOnTheScreen()
    expect(screen.getByText('(No dia 15)')).toBeOnTheScreen()
    expect(screen.getByText('(em 15 de dez.)')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText(/^Mensalmente/))
    expect(screen.getByLabelText('Repetir: Mensalmente')).toBeOnTheScreen()
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Pagar conta da Vivo')
    expect(screen.getByText('Criar rotina')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Criar rotina'))
    await waitFor(() => expect(createAgendaItem).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pagar conta da Vivo', recurrence: 'monthly', recurrence_days: [], date: '2026-12-15' })))
  })

  it('"Semanalmente" repete no dia da semana da data escolhida', async () => {
    await open('2026-12-15') // terça = 1
    await fireEvent.press(screen.getByLabelText('Repetir: Nenhum'))
    await fireEvent.press(await screen.findByText(/^Semanalmente/))
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Academia')
    await fireEvent.press(screen.getByText('Criar rotina'))
    await waitFor(() => expect(createAgendaItem).toHaveBeenCalledWith(expect.objectContaining({ recurrence: 'weekly', recurrence_days: [1] })))
  })

  it('o lembrete pode ser removido pelo X', async () => {
    await open()
    await fireEvent.press(screen.getByLabelText('Remover lembrete'))
    expect(screen.getByLabelText('Lembrete: Nenhum')).toBeOnTheScreen()
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Sem aviso')
    await fireEvent.press(screen.getByText('Salvar'))
    await waitFor(() => expect(createAgendaItem).toHaveBeenCalledWith(expect.objectContaining({ reminder_minutes: null })))
  })

  it('mostra o erro do servidor e deixa tentar de novo', async () => {
    ;(createAgendaItem as jest.Mock).mockRejectedValueOnce(new Error('O servidor encontrou um problema.'))
    await open()
    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Teste')
    await fireEvent.press(screen.getByText('Salvar'))
    expect(await screen.findByText('O servidor encontrou um problema.')).toBeOnTheScreen()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
