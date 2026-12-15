import { File, Paths } from 'expo-file-system'
import { Platform } from 'react-native'

// Última resposta de cada tela, guardada no aparelho: o app abre mostrando o que já sabia e atualiza por trás.
// Assim o servidor "acordando" (o plano gratuito do Render dorme e leva até um minuto) não deixa a tela vazia.
// Só vale para o usuário logado: ao sair ou trocar de conta tudo é apagado, e sem usuário nada é lido nem gravado.

const FILE_NAME = 'lokos-cache.json'
const WEB_KEY = 'ecossistema.cache'
const SAVE_DELAY_MS = 600

let owner: number | null = null
let entries: Record<string, unknown> = {}
let loaded: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | null = null

const cacheFile = () => new File(Paths.document, FILE_NAME)

async function readStore(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(WEB_KEY) ?? null
    const file = cacheFile()
    return file.exists ? await file.text() : null
  } catch {
    return null
  }
}

function writeStore(text: string | null): void {
  try {
    if (Platform.OS === 'web') {
      if (text === null) globalThis.localStorage?.removeItem(WEB_KEY)
      else globalThis.localStorage?.setItem(WEB_KEY, text)
      return
    }
    const file = cacheFile()
    if (text === null) {
      if (file.exists) file.delete()
      return
    }
    if (!file.exists) file.create()
    file.write(text)
  } catch {
    /* sem espaço ou sem permissão: o app só perde o atalho, nada mais */
  }
}

function load(): Promise<void> {
  if (!loaded) {
    loaded = readStore().then((text) => {
      try {
        const parsed = text ? JSON.parse(text) : null
        entries = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      } catch {
        entries = {}
      }
    })
  }
  return loaded
}

/** Diz de quem é o cache. Outro usuário (ou nenhum) = o que havia é descartado. */
export function setCacheOwner(userId: number | null): void {
  if (userId === owner) return
  const hadOwner = owner !== null
  owner = userId
  if (hadOwner) void clearCache() // saiu ou trocou de conta; ao abrir o app (sem dono antes) o que está guardado vale
}

/** Apaga tudo (ao sair da conta). */
export async function clearCache(): Promise<void> {
  if (timer) clearTimeout(timer)
  timer = null
  entries = {}
  loaded = Promise.resolve()
  writeStore(null)
}

/** A última resposta guardada para esta chave, ou undefined. */
export async function readCache<T>(key: string): Promise<T | undefined> {
  if (owner === null) return undefined
  const current = owner
  await load()
  return current === owner ? (entries[`${owner}:${key}`] as T | undefined) : undefined
}

/** Guarda a resposta (grava no disco depois de um instante, juntando várias de uma vez). */
export function writeCache(key: string, value: unknown): void {
  if (owner === null) return
  entries[`${owner}:${key}`] = value
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    writeStore(JSON.stringify(entries))
  }, SAVE_DELAY_MS)
}
