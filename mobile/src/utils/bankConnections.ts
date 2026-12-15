import type { BankConnection } from '../@types/api'

export type ConnectionTone = 'ok' | 'busy' | 'warn' | 'bad' | 'muted'
export interface ConnectionStatusInfo { label: string; tone: ConnectionTone; needsAction: boolean }

/** "há 12 min", "há 3 h", "há 2 d". Sem data: "nunca". */
export function timeAgo(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'nunca'
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime())
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  return `há ${Math.floor(hours / 24)} d`
}

/** Traduz o estado da Pluggy para o texto, a cor e a necessidade de reconectar mostrados no cartão do banco. */
export function connectionStatus(connection: Pick<BankConnection, 'status' | 'last_updated_at'>, now: Date = new Date()): ConnectionStatusInfo {
  switch (connection.status) {
    case 'UPDATED': return { label: `Atualizado ${timeAgo(connection.last_updated_at, now)}`, tone: 'ok', needsAction: false }
    case 'CREATED': case 'UPDATING': case 'MERGING': return { label: 'Sincronizando…', tone: 'busy', needsAction: false }
    case 'WAITING_USER_INPUT': case 'WAITING_USER_ACTION': return { label: 'Confirme no app do banco', tone: 'warn', needsAction: true }
    case 'LOGIN_ERROR': return { label: 'Não conseguimos entrar. Reconecte', tone: 'bad', needsAction: true }
    case 'OUTDATED': return { label: 'Reconecte para atualizar', tone: 'warn', needsAction: true }
    default: return { label: 'Aguardando o banco', tone: 'muted', needsAction: false }
  }
}

export interface ConnectionTotals { assets: number; cards: number; net: number; hasData: boolean }

/** Soma entre os bancos: contas (corrente/poupança) de um lado, cartões (valor em aberto) do outro. */
export function connectionTotals(connections: BankConnection[]): ConnectionTotals {
  let assets = 0
  let cards = 0
  let hasData = false
  for (const connection of connections) {
    for (const account of connection.accounts) {
      if (account.balance === null || account.currency !== 'BRL') continue
      hasData = true
      if (account.type === 'CREDIT') cards += account.balance
      else assets += account.balance
    }
  }
  return { assets, cards, net: assets - cards, hasData }
}
