// Time de agentes, fase 2: conferências da função ta-aviso, sem rede e sem Deno
// (testadas com node --test). O banco confere tudo de novo (receber_aviso).

/** Códigos dos agentes do plugin time-de-produto (nome no frontmatter, sem o prefixo). */
export const AGENTES = new Set([
  'product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops',
  'qa-revisor', 'seguranca-lgpd', 'go-to-market', 'cientista-de-dados',
])

/** Lista fechada: exatamente estes campos, todos texto. */
export const CAMPOS = ['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao'] as const
export type Aviso = Record<(typeof CAMPOS)[number], string>

export const TAMANHO_MAX = 2048
export const CHAVE_MIN = 32

const ID = /^[0-9a-f]{32}$/
const APELIDO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/
const VERSAO = /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/
// pasta: só o nome final, já sem acento (o gancho tira); nada de barra nem controle
const PASTA = /^[A-Za-z0-9()][A-Za-z0-9._ ()-]{0,99}$/

/** Devolve o aviso só com os campos da lista, ou null se algo estiver fora do formato. */
export function validarAviso(dado: unknown): Aviso | null {
  if (!dado || typeof dado !== 'object' || Array.isArray(dado)) return null
  const o = dado as Record<string, unknown>
  const chaves = Object.keys(o)
  if (chaves.length !== CAMPOS.length || !CAMPOS.every((c) => typeof o[c] === 'string')) return null
  const a = Object.fromEntries(CAMPOS.map((c) => [c, o[c] as string])) as Aviso
  if (a.tipo !== 'inicio' && a.tipo !== 'fim') return null
  if (!AGENTES.has(a.agente)) return null
  if (!APELIDO.test(a.apelido) || !VERSAO.test(a.versao)) return null
  if (!ID.test(a.sessao) || !ID.test(a.execucao)) return null
  if (!PASTA.test(a.pasta)) return null
  return a
}

const te = new TextEncoder()

/** Compara a chave recebida com a guardada sem vazar, pelo tempo, onde elas diferem. */
export async function chaveConfere(recebida: string, guardada: string): Promise<boolean> {
  if (guardada.length < CHAVE_MIN) return false
  // resumo dos dois lados: mesmo tamanho sempre, e o laço não para na primeira diferença
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', te.encode(recebida)),
    crypto.subtle.digest('SHA-256', te.encode(guardada)),
  ])
  const a = new Uint8Array(x), b = new Uint8Array(y)
  let dif = 0
  for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i]
  return dif === 0
}

/** Endereço de origem embaralhado com o sal (HMAC-SHA256, 64 hex). O endereço em claro não sai daqui. */
export async function origemEmbaralhada(endereco: string, sal: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', te.encode(sal), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const m = await crypto.subtle.sign('HMAC', k, te.encode(endereco))
  return Array.from(new Uint8Array(m), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Primeiro endereço do x-forwarded-for (o que o gateway do Supabase acrescenta), ou "sem-origem". */
export function enderecoDe(cabecalho: string | null): string {
  const e = (cabecalho ?? '').split(',')[0].trim()
  return e.length > 0 && e.length <= 64 ? e : 'sem-origem'
}
