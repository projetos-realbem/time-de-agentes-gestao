// Time de agentes, fase 2: conferências da função ta-aviso, sem rede e sem Deno
// (testadas com node --test). O banco confere tudo de novo (receber_aviso).

/**
 * Formato do código do agente (contrato do catálogo, 2.2; O4 do parecer de Segurança).
 * Não há lista: código no formato que não está no catálogo vira "pendente" no banco.
 * O código vem sem o prefixo do plugin (agentes-realbem:, antes time-de-produto:);
 * com os dois-pontos, fica fora do formato.
 * O texto desta expressão é o MESMO de time_agentes._codigo_valido, na migration
 * 20261215f_time_agentes_catalogo.sql; o teste validar.test.ts compara os dois.
 */
export const CODIGO_AGENTE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
export const CODIGO_MIN = 2
export const CODIGO_MAX = 40

/** Código no formato: tamanho (2 a 40) conferido antes da expressão, como no banco. */
export function codigoValido(c: unknown): boolean {
  // fora do ASCII a expressão já recusa, então o tamanho em unidades UTF-16 é o tamanho em caracteres
  return typeof c === 'string' && c.length >= CODIGO_MIN && c.length <= CODIGO_MAX && CODIGO_AGENTE.test(c)
}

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
  if (tipo !== 'fim_sessao' && !codigoValido(a.agente)) return null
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

// Só os caracteres de um endereço IPv4 ou IPv6 (filtro rápido antes de decompor)
const IP = /^[0-9A-Fa-f:.]{2,45}$/

function ipv4(e: string): string | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(e)
  if (!m) return null
  const n = m.slice(1).map(Number)
  return n.every((x) => x <= 255) ? n.join('.') : null
}

/**
 * IPv6 reduzido ao bloco /64 ("2001:db8:a:b::/64"): um cliente IPv6 costuma
 * receber um /64 inteiro e trocar de endereço dentro dele à vontade, o que
 * escaparia do limite por origem (recomendação da Segurança, 16/12/2026).
 * IPv4 escrito como IPv6 (::ffff:a.b.c.d) volta a ser o IPv4.
 */
function ipv6Bloco(e: string): string | null {
  let s = e.toLowerCase()
  const fim4 = /^(.*:)([0-9.]+)$/.exec(s)
  if (fim4 && s.includes('.')) {
    const v4 = ipv4(fim4[2])
    if (!v4) return null
    const n = v4.split('.').map(Number)
    s = fim4[1] + ((n[0] << 8) | n[1]).toString(16) + ':' + ((n[2] << 8) | n[3]).toString(16)
  }
  const partes = s.split('::')
  if (partes.length > 2) return null
  const grupos = (t: string) => t === '' ? [] : t.split(':')
  const a = grupos(partes[0]), b = partes.length === 2 ? grupos(partes[1]) : []
  if (![...a, ...b].every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null
  if (partes.length === 1 ? a.length !== 8 : a.length + b.length > 7) return null
  const g = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b].map((x) => parseInt(x, 16))
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.')
  }
  return g.slice(0, 4).map((x) => x.toString(16)).join(':') + '::/64'
}

/** Endereço pronto para virar origem (IPv4 normalizado ou bloco /64 do IPv6), ou null se não for endereço. */
export function ipDe(v: string | null | undefined): string | null {
  const e = (v ?? '').trim()
  if (!IP.test(e)) return null
  return e.includes(':') ? ipv6Bloco(e) : ipv4(e)
}

/** Valores candidatos a origem, já normalizados (para o modo de conferência). */
export function candidatosDeOrigem(h: Headers) {
  const xff = (h.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '')
  return {
    xff_quantos: xff.length,
    xff_primeiro: ipDe(xff[0]),
    xff_ultimo: ipDe(xff.at(-1)),
    cf_connecting_ip: ipDe(h.get('cf-connecting-ip')),
    x_real_ip: ipDe(h.get('x-real-ip')),
  }
}

/**
 * Origem para o limite por origem (M1 do gate da fase 2): o cf-connecting-ip;
 * sem ele, o PRIMEIRO valor do x-forwarded-for.
 * Prova com chamada real em 16/12/2026 (modo de conferência, LEIAME): no
 * gateway das Edge Functions o cliente controla o ÚLTIMO valor do
 * x-forwarded-for; o cf-connecting-ip e o primeiro valor são o endereço real e
 * não mudam com cabeçalho forjado.
 */
export function enderecoDe(h: Headers): string {
  const c = candidatosDeOrigem(h)
  return c.cf_connecting_ip ?? c.xff_primeiro ?? 'sem-origem'
}
