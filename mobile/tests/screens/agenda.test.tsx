import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { AgendaScreen } from '../../src/screens/AgendaScreen'
import { listAgenda, setAgendaStatus } from '../../src/services/api'
import type { AgendaItem } from '../../src/@types/api'
import { renderScreen } from './helpers'

jest.mock('../../src/services/api', () => ({
  ...jest.requireActual('../../src/services/api'),
  listAgenda: jest.fn(),
  setAgendaStatus: jest.fn(),
  setOccurrenceDone: jest.fn(),
}))

const item = (id: number, date: string, title: string, extra: Partial<AgendaItem> = {}): AgendaItem => ({
  id, title, type: 'compromisso', date, time: '09:00', status: 'pendente', start_date: date, recurrence: 'none', recurrence_days: [], recurrence_until: null, reminder_minutes: null, ...extra,
})

const onNew = jest.fn()
const onChanged = jest.fn()
const open = () => renderScreen(<AgendaScreen refreshKey={0} notice="" onNew={onNew} onChanged={onChanged} />)

// Hoje = quinta, 17/12/2026 (o relógio anda de verdade; só o "agora" é fixo).
beforeAll(() => { jest.useFakeTimers({ now: new Date(2026, 11, 17, 10, 0), advanceTimers: true }) })
afterAll(() => { jest.useRealTimers() })

beforeEach(() => {
  jest.clearAllMocks()
  ;(listAgenda as jest.Mock).mockResolvedValue([item(1, '2026-12-17', 'Pagar conta da Vivo'), item(2, '2026-12-05', 'Pagar a faculdade')])
})

describe('AgendaScreen — calendário do mês', () => {
  it('abre no mês de hoje e pede ao servidor só os dias do mês', async () => {
    await open()
    expect(await screen.findByText('Dezembro de 2026')).toBeOnTheScreen()
    await waitFor(() => expect(listAgenda).toHaveBeenCalledWith('2026-12-01', '2026-12-31'))
  })

  it('marca cada compromisso no seu dia e destaca hoje', async () => {
    await open()
    expect(await screen.findByLabelText('17 de dezembro, hoje, 1 compromisso')).toBeOnTheScreen()
    expect(screen.getByLabelText('5 de dezembro, 1 compromisso')).toBeOnTheScreen()
    expect(screen.getByLabelText('6 de dezembro, nada marcado')).toBeOnTheScreen()
    expect(screen.getByText('Pagar conta da Vivo')).toBeOnTheScreen()
  })

  it('marca os feriados já de início (Natal em 25 de dezembro)', async () => {
    await open()
    expect(await screen.findByLabelText('25 de dezembro, Natal, nada marcado')).toBeOnTheScreen()
  })

  it('o botão da bandeira liga e desliga os feriados', async () => {
    await open()
    await screen.findByLabelText('25 de dezembro, Natal, nada marcado')
    await fireEvent.press(screen.getByLabelText('Mostrar feriados'))
    expect(screen.getByLabelText('25 de dezembro, nada marcado')).toBeOnTheScreen()
    expect(screen.queryByLabelText('25 de dezembro, Natal, nada marcado')).not.toBeOnTheScreen()
  })

  it('o mês seguinte pede janeiro e mostra o Ano Novo', async () => {
    await open()
    await screen.findByText('Dezembro de 2026')
    await fireEvent.press(screen.getByLabelText('Próximo mês'))
    expect(await screen.findByText('Janeiro de 2027')).toBeOnTheScreen()
    await waitFor(() => expect(listAgenda).toHaveBeenLastCalledWith('2027-01-01', '2027-01-31'))
    expect(screen.getByLabelText('1 de janeiro, Confraternização Universal, nada marcado')).toBeOnTheScreen()
  })

  it('tocar no dia abre a folha com o feriado e o que está marcado; "Adicionar neste dia" leva o dia junto', async () => {
    await open()
    await fireEvent.press(await screen.findByLabelText('25 de dezembro, Natal, nada marcado'))
    expect(await screen.findByText('Sexta-feira, 25 de dezembro')).toBeOnTheScreen()
    expect(screen.getByText('Feriado nacional')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Adicionar neste dia'))
    expect(onNew).toHaveBeenCalledWith('2026-12-25')
  })

  it('na folha de um dia vazio avisa que não há nada marcado', async () => {
    await open()
    await fireEvent.press(await screen.findByLabelText('6 de dezembro, nada marcado'))
    expect(await screen.findByText('Nada marcado para este dia.')).toBeOnTheScreen()
  })

  it('marcar como feito pela folha do dia chama o servidor e avisa o app', async () => {
    ;(setAgendaStatus as jest.Mock).mockResolvedValue({ status: 'concluido' })
    await open()
    await fireEvent.press(await screen.findByLabelText('17 de dezembro, hoje, 1 compromisso'))
    await fireEvent.press(await screen.findByLabelText('Concluir Pagar conta da Vivo'))
    await waitFor(() => expect(setAgendaStatus).toHaveBeenCalledWith(1, 'concluido'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it('o botão da lista mostra os próximos 14 dias, com os feriados no meio', async () => {
    await open()
    await fireEvent.press(await screen.findByLabelText('Ver como lista'))
    expect(await screen.findByText('Próximos 14 dias')).toBeOnTheScreen()
    expect(await screen.findByText('Natal')).toBeOnTheScreen()
    expect(screen.getByText('Pagar conta da Vivo')).toBeOnTheScreen()
  })

  it('se o servidor falhar, mostra o erro e deixa tentar de novo', async () => {
    ;(listAgenda as jest.Mock).mockRejectedValueOnce(new Error('O servidor demorou demais para responder.'))
    await open()
    expect(await screen.findByText('O servidor demorou demais para responder.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByText('Tocar para tentar de novo'))
    expect(await screen.findByLabelText('17 de dezembro, hoje, 1 compromisso')).toBeOnTheScreen()
  })
})
