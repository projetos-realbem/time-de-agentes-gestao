// Time de agentes, fase 2: conferências da função ta-aviso, sem rede e sem Deno
// (testadas com node --test). O banco confere tudo de novo (receber_aviso).

/** Códigos dos agentes do plugin time-de-produto (nome no frontmatter, sem o prefixo). */
export const AGENTES = new Set([
  'product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops',
  'qa-revisor', 'seguranca-lgpd', 'go-to-market', 'cientista-de-dados',
])

/**
 * Lista fechada por tipo: exatamente estes campos, todos texto.
 *   inicio      SubagentStart
 *   fim         SubagentStop (resultado ok)
 *   falha       PostToolUseFailure da ferramenta de agente: falhou ou interrompido;
 *               não traz o identificador da execução (o evento não tem)
 *   fim_sessao  SessionEnd: o que ainda roda na sessão foi interrompido
 */
export const CAMPOS_POR_TIPO: Record<string, readonly string[]> = {
  inicio: ['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao'],
  fim: ['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao', 'resultado'],
  falha: ['tipo', 'agente', 'apelido', 'versao', 'sessao', 'resultado'],
  fim_sessao: ['tipo', 'apelido', 'versao', 'sessao'],
}
export type Aviso = Record<string, string>

export const TAMANHO_MAX = 2048
export const CHAVE_MIN = 32

const ID = /^[0-9a-f]{32}$/
const APELIDO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/
const VERSAO = /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/
// pasta: só o nome final, já sem acento (o gancho tira); nada de barra nem controle
const PASTA = /^[A-Za-z0-9()][A-Za-z0-9._ ()-]{0,99}$/

/** Devolve o aviso só com os campos da lista do tipo, ou null se algo estiver fora do formato. */
export function validarAviso(dado: unknown): Aviso | null {
  if (!dado || typeof dado !== 'object' || Array.isArray(dado)) return null
  const o = dado as Record<string, unknown>
  const tipo = Object.hasOwn(o, 'tipo') ? o.tipo : undefined
  if (typeof tipo !== 'string' || !Object.hasOwn(CAMPOS_POR_TIPO, tipo)) return null
  const campos = CAMPOS_POR_TIPO[tipo]
  const chaves = Object.keys(o)
  if (chaves.length !== campos.length || !campos.every((c) => Object.hasOwn(o, c) && typeof o[c] === 'string')) return null
  const a: Aviso = Object.fromEntries(campos.map((c) => [c, o[c] as string]))
  if (!APELIDO.test(a.apelido) || !VERSAO.test(a.versao) || !ID.test(a.sessao)) return null
  if (tipo !== 'fim_sessao' && !AGENTES.has(a.agente)) return null
  if ((tipo === 'inicio' || tipo === 'fim') && (!ID.test(a.execucao) || !PASTA.test(a.pasta))) return null
  if (tipo === 'fim' && !['ok', 'falhou', 'interrompido'].includes(a.resultado)) return null
  if (tipo === 'falha' && !['falhou', 'interrompido'].includes(a.resultado)) return null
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

/** HMAC-SHA256 com o sal, em hexadecimal (64). */
async function hmac(texto: string, sal: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', te.encode(sal), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const m = await crypto.subtle.sign('HMAC', k, te.encode(texto))
  return Array.from(new Uint8Array(m), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Endereço de origem embaralhado com o sal (HMAC-SHA256, 64 hex). O endereço em claro não sai daqui. */
export function origemEmbaralhada(endereco: string, sal: string): Promise<string> {
  return hmac(endereco, sal)
}

/**
 * Apelido embaralhado para o contador do limite por apelido (B2): HMAC com o
 * mesmo sal, sobre o apelido em minúsculas (o banco compara sem diferença de
 * maiúsculas). O prefixo separa do resumo da origem.
 */
export function apelidoEmbaralhado(apelido: string, sal: string): Promise<string> {
  return hmac('apelido:' + apelido.toLowerCase(), sal)
}

// endereço IPv4 ou IPv6 (só os caracteres; não precisa ser perfeito, só não
// deixar texto livre virar origem)
const IP = /^[0-9A-Fa-f:.]{2,45}$/
const ip = (v: string | null | undefined): string | null => {
  const e = (v ?? '').trim()
  return IP.test(e) ? e : null
}

/** Valores candidatos a origem, como chegaram (para o modo de conferência). */
export function candidatosDeOrigem(h: Headers) {
  const xff = (h.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '')
  return {
    xff_quantos: xff.length,
    xff_primeiro: ip(xff[0]),
    xff_ultimo: ip(xff.at(-1)),
    cf_connecting_ip: ip(h.get('cf-connecting-ip')),
    x_real_ip: ip(h.get('x-real-ip')),
  }
}

/**
 * Origem para o limite por origem (M1 do gate da fase 2): o ÚLTIMO valor do
 * x-forwarded-for, o que o gateway do Supabase acrescenta. O primeiro (ou
 * qualquer um antes do último) pode ter sido escrito por quem chama.
 * A CONFERIR com uma chamada real depois da publicação (modo de conferência,
 * ver LEIAME): se o último for o endereço de um intermediário (o mesmo para
 * todos), trocar aqui pelo cf-connecting-ip, desde que ele não mude com um
 * cabeçalho forjado.
 */
export function enderecoDe(cabecalho: string | null): string {
  const lista = (cabecalho ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '')
  return ip(lista.at(-1)) ?? 'sem-origem'
}
