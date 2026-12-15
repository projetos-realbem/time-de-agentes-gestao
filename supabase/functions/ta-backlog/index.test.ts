// Executa o index.ts da função com Deno.serve, Deno.env e fetch simulados (Node).
// Rodar: node --test supabase/functions/ta-backlog/index.test.ts
// Confere o caminho inteiro: token -> corpo -> chamada ao banco, os cabeçalhos da
// chamada (perfil time_agentes_api, chave só no servidor) e que nada de conteúdo vaza
// no console nem na resposta.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const AUD = 'https://exemplo.supabase.co/functions/v1/ta-backlog'
const b64url = (s: string | Uint8Array) => {
  const bytes = typeof s === 'string' ? new TextEncoder().encode(s) : s
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const PAR = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const JWK = { ...(await crypto.subtle.exportKey('jwk', PAR.publicKey)), kid: 'chave-1' }
const agora = () => Math.floor(Date.now() / 1000)
async function token(extra: Record<string, unknown> = {}) {
  const c = { iss: 'https://token.actions.githubusercontent.com', aud: AUD, exp: agora() + 300, iat: agora() - 5,
    jti: crypto.randomUUID(), repository_id: '123456', repository_owner_id: '654321', repository_visibility: 'private',
    ref: 'refs/heads/main', event_name: 'push', sha: 'a'.repeat(40), ...extra }
  const cab = b64url(JSON.stringify({ alg: 'RS256', kid: 'chave-1' })), corpo = b64url(JSON.stringify(c))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', PAR.privateKey, new TextEncoder().encode(cab + '.' + corpo))
  return `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`
}

// ---- simulações ----
const env: Record<string, string> = { SUPABASE_URL: 'https://exemplo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_FICTICIA',
  TA_BACKLOG_AUD: AUD }
let tratar: ((r: Request) => Promise<Response>) | null = null
;(globalThis as Record<string, unknown>).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof tratar) => { tratar = f } }
const chamadasBanco: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
let respostaBanco: unknown = { resultado: 'aceita', lidos: 1 }
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (String(url).includes('token.actions.githubusercontent.com')) return new Response(JSON.stringify({ keys: [JWK] }))
  chamadasBanco.push({ url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) })
  return new Response(JSON.stringify(respostaBanco), { status: 200 })
}) as typeof fetch
const logs: string[] = []
console.log = (...a: unknown[]) => { logs.push(a.join(' ')) }

await import('./index.ts')
const chamar = (corpo: unknown, auth?: string, metodo = 'POST') => tratar!(new Request(AUD, {
  method: metodo, headers: auth ? { authorization: auth } : {}, body: metodo === 'POST' ? JSON.stringify(corpo) : undefined }))

test('cópia válida: chama receber_backlog no perfil time_agentes_api, só com as claims da lista', async () => {
  const r = await chamar({ commit: 'a'.repeat(40), itens: ['ZZCONTEUDO'] }, 'Bearer ' + await token({ repository: 'dono/repo' }))
  assert.equal(r.status, 200)
  const c = chamadasBanco.at(-1)!
  assert.equal(c.url, 'https://exemplo.supabase.co/rest/v1/rpc/receber_backlog')
  assert.equal(c.headers['Content-Profile'], 'time_agentes_api')
  assert.equal(c.headers.apikey, 'sb_secret_FICTICIA')
  assert.equal(c.headers.Authorization, undefined) // chave nova só no apikey
  assert.equal((c.body.p_claims as Record<string, unknown>).repository, undefined)
})

test('sem token, token de outro aud, GET e commit diferente: recusa sem chamar o banco', async () => {
  const antes = chamadasBanco.length
  assert.equal((await chamar({}, undefined)).status, 401)
  assert.equal((await chamar({ commit: 'a'.repeat(40) }, 'Bearer ' + await token({ aud: 'https://outro.invalid' }))).status, 401)
  assert.equal((await chamar(null, 'Bearer x', 'GET')).status, 405)
  assert.equal((await chamar({ commit: 'b'.repeat(40) }, 'Bearer ' + await token())).status, 400)
  assert.equal(chamadasBanco.length, antes)
})

test('recusa do banco vira 422 só com o código; erro do banco vira 500 genérico', async () => {
  respostaBanco = { resultado: 'recusada', motivo: 'dado_sensivel item 2' }
  const r = await chamar({ commit: 'a'.repeat(40), itens: ['ZZCONTEUDO'] }, 'Bearer ' + await token())
  assert.equal(r.status, 422)
  assert.deepEqual(await r.json(), { resultado: 'recusada', motivo: 'dado_sensivel item 2' })
  respostaBanco = []
  const e = await chamar({ commit: 'a'.repeat(40) }, 'Bearer ' + await token())
  assert.equal(e.status, 500)
  assert.deepEqual(await e.json(), { resultado: 'erro' })
  respostaBanco = { resultado: 'aceita' }
})

test('chave antiga (JWT) vai também no Authorization', async () => {
  env.SUPABASE_SERVICE_ROLE_KEY = 'eyJficticia'
  await chamar({ commit: 'a'.repeat(40) }, 'Bearer ' + await token())
  assert.equal(chamadasBanco.at(-1)!.headers.Authorization, 'Bearer eyJficticia')
  env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_FICTICIA'
})

test('o console nunca mostra token, conteúdo nem repositório', async () => {
  const t = await token()
  await chamar({ commit: 'a'.repeat(40), itens: ['ZZCONTEUDO'] }, 'Bearer ' + t.slice(0, -4) + 'AAAA')
  const tudo = logs.join('\n')
  assert.ok(!tudo.includes('ZZCONTEUDO') && !tudo.includes(t.slice(0, 30)) && !tudo.includes('123456'), tudo)
  assert.ok(logs.every((l) => /^ta-backlog: (recusado \([a-z_ 0-9]+\)|erro ao gravar)$/.test(l)), tudo)
})
