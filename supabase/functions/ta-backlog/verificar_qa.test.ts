// Casos da revisão do QA (15/12/2026). Rodar: node --test supabase/functions/ta-backlog/verificar_qa.test.ts
// Chaves geradas na hora; nenhum token real. Casos [DEFEITO] falham enquanto o defeito existir.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscadorDeChaves, type Jwk, Recusa, verificarTokenGithub } from './verificar.ts'

const AUD = 'https://exemplo.supabase.co/functions/v1/ta-backlog'
const AGORA = 1_800_000_000
const b64url = (s: string | Uint8Array) => {
  const bytes = typeof s === 'string' ? new TextEncoder().encode(s) : s
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const PAR = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const JWK = { ...(await crypto.subtle.exportKey('jwk', PAR.publicKey)), kid: 'chave-1' } as Jwk
const base = () => ({ iss: 'https://token.actions.githubusercontent.com', aud: AUD, exp: AGORA + 300, iat: AGORA - 5,
  jti: '0f8fad5b-d9cb-469f-a165-70867728950e', repository_id: '123456', repository_owner_id: '654321',
  repository_visibility: 'private', ref: 'refs/heads/main', event_name: 'push', sha: 'a'.repeat(40) })
async function assinar(c: Record<string, unknown>, kid = 'chave-1', alg = 'RS256') {
  const cab = b64url(JSON.stringify({ alg, kid, typ: 'JWT' })), corpo = b64url(JSON.stringify(c))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', PAR.privateKey, new TextEncoder().encode(cab + '.' + corpo))
  return `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`
}
const codigo = async (p: Promise<unknown>) => { try { await p; return 'aceito' } catch (e) { return e instanceof Recusa ? e.codigo : 'erro' } }

test('sem repository_visibility: recusado na função', async () => {
  const c: Record<string, unknown> = base(); delete c.repository_visibility
  assert.equal(await codigo(verificarTokenGithub(await assinar(c), AUD, async () => [JWK], AGORA)), 'token_malformado')
})

test('relógio: vencido há 30 s passa na função (folga de 60 s); o banco recusa exp <= now()', async () => {
  assert.equal(await codigo(verificarTokenGithub(await assinar({ ...base(), exp: AGORA - 30 }), AUD, async () => [JWK], AGORA)), 'aceito')
})

test('chave HMAC (oct) publicada com o mesmo kid não é usada', async () => {
  const oct = { kty: 'oct', kid: 'chave-1', k: 'c2VncmVkbw' } as Jwk
  assert.equal(await codigo(verificarTokenGithub(await assinar(base()), AUD, async () => [oct], AGORA)), 'chave_desconhecida')
})

test('[DEFEITO baixo] kid inventado não pode forçar uma busca ao GitHub a cada chamada', async () => {
  let n = 0
  const b = buscadorDeChaves(async () => { n++; return { keys: [JWK] } })
  for (let i = 0; i < 20; i++) await codigo(verificarTokenGithub(await assinar(base(), 'kid-inventado-' + i), AUD, b, AGORA))
  assert.ok(n <= 3, `buscas ao GitHub: ${n}`)
})
