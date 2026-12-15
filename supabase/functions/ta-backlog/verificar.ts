// Conferência do token OIDC do GitHub Actions (condição N4 do parecer de Segurança).
//
// Sem dependências e sem APIs do Deno, para rodar igual no Deno (Edge Function) e
// no Node (testes: node --test supabase/functions/ta-backlog/verificar.test.ts).
//
// Confere: assinatura RS256 pelas chaves públicas do GitHub (kid), iss, aud igual ao
// valor próprio (o endereço da função), exp/iat/nbf, evento (push ou
// workflow_dispatch), ref de ramo, ids NUMÉRICOS de repositório e dono, jti e sha.
// O cadastro do projeto (qual repositório e qual ramo) e o jti não reaproveitado são
// conferidos no banco (time_agentes_api.receber_backlog), na mesma transação da gravação.

export const EMISSOR = 'https://token.actions.githubusercontent.com'
export const JWKS_URL = 'https://token.actions.githubusercontent.com/.well-known/jwks'

/** Só os campos que seguem para o banco (lista fechada). */
export type Claims = {
  iss: string
  aud: string
  exp: number
  iat: number
  jti: string
  repository_id: string
  repository_owner_id: string
  repository_visibility: string
  ref: string
  event_name: string
  sha: string
}

export type Jwk = { kty: string; kid?: string; n?: string; e?: string; alg?: string; use?: string }
export type BuscarChaves = (forcar: boolean) => Promise<Jwk[]>

/** Erro com um código curto. Nunca carrega o token nem o conteúdo. */
export class Recusa extends Error {
  codigo: string
  constructor(codigo: string) {
    super(codigo)
    this.codigo = codigo
  }
}

const FOLGA_S = 60 // diferença de relógio aceita
const VIDA_MAX_S = 3600 // token do GitHub vale minutos; mais que 1 hora é suspeito

function b64urlParaBytes(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Recusa('token_malformado')
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function lerJson(parte: string): Record<string, unknown> {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlParaBytes(parte)))
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  } catch (_e) {
    // cai na recusa abaixo
  }
  throw new Recusa('token_malformado')
}

function texto(v: unknown, re: RegExp, codigo: string): string {
  if (typeof v !== 'string' || !re.test(v)) throw new Recusa(codigo)
  return v
}

function inteiro(v: unknown, codigo: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Recusa(codigo)
  return v
}

async function chavePublica(kid: string, buscar: BuscarChaves): Promise<CryptoKey> {
  for (const forcar of [false, true]) {
    const jwk = (await buscar(forcar)).find((k) => k.kid === kid && k.kty === 'RSA')
    if (jwk) {
      return await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    }
  }
  throw new Recusa('chave_desconhecida')
}

/**
 * Confere o token e devolve só os campos da lista fechada. Lança Recusa(código).
 * `aud` é o valor próprio esperado (o endereço da função), definido no workflow.
 */
export async function verificarTokenGithub(token: string, aud: string, buscar: BuscarChaves,
  agora: number = Math.floor(Date.now() / 1000)): Promise<Claims> {
  if (!aud || aud.length < 8) throw new Recusa('configuracao_ausente')
  if (typeof token !== 'string' || token.length > 8000) throw new Recusa('token_malformado')
  const partes = token.split('.')
  if (partes.length !== 3) throw new Recusa('token_malformado')
  const cab = lerJson(partes[0])
  if (cab.alg !== 'RS256') throw new Recusa('algoritmo_invalido') // nada de "none" nem HS256
  const kid = texto(cab.kid, /^[A-Za-z0-9_.:-]{1,200}$/, 'token_malformado')
  const chave = await chavePublica(kid, buscar)
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64urlParaBytes(partes[2]),
    new TextEncoder().encode(partes[0] + '.' + partes[1]))
  if (!ok) throw new Recusa('assinatura_invalida')

  const c = lerJson(partes[1])
  if (c.iss !== EMISSOR) throw new Recusa('emissor_invalido')
  // aud precisa ser exatamente o nosso (string única; lista não é aceita)
  if (c.aud !== aud) throw new Recusa('destinatario_invalido')
  const exp = inteiro(c.exp, 'token_malformado')
  const iat = inteiro(c.iat, 'token_malformado')
  if (exp <= agora - FOLGA_S) throw new Recusa('token_vencido')
  if (iat > agora + FOLGA_S) throw new Recusa('token_do_futuro')
  if (c.nbf !== undefined && inteiro(c.nbf, 'token_malformado') > agora + FOLGA_S) throw new Recusa('token_do_futuro')
  if (exp - iat > VIDA_MAX_S) throw new Recusa('token_longo_demais')
  const evento = texto(c.event_name, /^[a-z_]{1,40}$/, 'token_malformado')
  if (evento !== 'push' && evento !== 'workflow_dispatch') throw new Recusa('evento_nao_permitido')
  return {
    iss: EMISSOR,
    aud,
    exp,
    iat,
    jti: texto(c.jti, /^[A-Za-z0-9._:-]{8,200}$/, 'sem_jti'),
    repository_id: texto(c.repository_id, /^[0-9]{1,18}$/, 'repositorio_invalido'),
    repository_owner_id: texto(c.repository_owner_id, /^[0-9]{1,18}$/, 'repositorio_invalido'),
    repository_visibility: texto(c.repository_visibility, /^(public|private|internal)$/, 'token_malformado'),
    ref: texto(c.ref, /^refs\/heads\/[A-Za-z0-9._\/-]{1,100}$/, 'ramo_invalido'),
    event_name: evento,
    sha: texto(c.sha, /^[0-9a-f]{40}$/, 'token_malformado'),
  }
}

/**
 * Busca das chaves do GitHub com cache de 10 minutos. Um kid desconhecido força nova
 * busca (o GitHub troca as chaves), mas no máximo uma por minuto: um token com kid
 * inventado, que qualquer um pode mandar, não vira uma chamada ao GitHub (gate, M1).
 */
export function buscadorDeChaves(baixar: (url: string) => Promise<unknown> = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' } })
  if (!r.ok) throw new Recusa('chaves_indisponiveis')
  return await r.json()
}, agora: () => number = Date.now): BuscarChaves {
  let cache: Jwk[] = []
  let em = 0
  let ultimaForcada = -Infinity
  return async (forcar: boolean) => {
    const t = agora()
    const podeForcar = forcar && t - ultimaForcada >= 60_000
    if (podeForcar) ultimaForcada = t
    if (podeForcar || !cache.length || t - em > 600_000) {
      const corpo = (await baixar(JWKS_URL)) as { keys?: Jwk[] }
      cache = Array.isArray(corpo?.keys) ? corpo.keys : []
      em = t
    }
    return cache
  }
}
