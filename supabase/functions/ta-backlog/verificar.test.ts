// Testes da conferência do token do GitHub (N4), com chaves geradas na hora.
// Rodar: node --test supabase/functions/ta-backlog/verificar.test.ts   (Node 23.6 ou mais novo)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscadorDeChaves, type Jwk, Recusa, verificarTokenGithub } from './verificar.ts'

const AUD = 'https://exemplo.supabase.co/functions/v1/ta-backlog'
const AGORA = 1_800_000_000

function b64url(dados: Uint8Array | string): string {
  const bytes = typeof dados === 'string' ? new TextEncoder().encode(dados) : dados
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function parDeChaves() {
  return await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
}

const PAR = await parDeChaves()
const OUTRO_PAR = await parDeChaves()
const JWK = { ...(await crypto.subtle.exportKey('jwk', PAR.publicKey)), kid: 'chave-1' } as Jwk
const buscar = async (_f: boolean) => [JWK]

function claimsBase(): Record<string, unknown> {
  return {
    iss: 'https://token.actions.githubusercontent.com', aud: AUD, exp: AGORA + 300, iat: AGORA - 5, nbf: AGORA - 5,
    jti: '0f8fad5b-d9cb-469f-a165-70867728950e', repository_id: '123456', repository_owner_id: '654321',
    repository_visibility: 'private', ref: 'refs/heads/main', event_name: 'push',
    sha: 'a'.repeat(40), repository: 'dono-ficticio/repo-ficticio', job_workflow_ref: 'x',
  }
}

async function assinar(claims: Record<string, unknown>, opc: { kid?: string; alg?: string; chave?: CryptoKey } = {}) {
  const cab = b64url(JSON.stringify({ alg: opc.alg ?? 'RS256', kid: opc.kid ?? 'chave-1', typ: 'JWT' }))
  const corpo = b64url(JSON.stringify(claims))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', opc.chave ?? PAR.privateKey, new TextEncoder().encode(cab + '.' + corpo))
  return `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`
}

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'aceito'
  } catch (e) {
    return e instanceof Recusa ? e.codigo : 'erro:' + String(e)
  }
}

test('token válido: devolve só os campos da lista fechada', async () => {
  const c = await verificarTokenGithub(await assinar(claimsBase()), AUD, buscar, AGORA)
  assert.deepEqual(Object.keys(c).sort(), ['aud', 'event_name', 'exp', 'iat', 'iss', 'jti', 'ref', 'repository_id',
    'repository_owner_id', 'repository_visibility', 'sha'])
  assert.equal(c.repository_id, '123456')
  assert.equal((c as Record<string, unknown>).repository, undefined) // nome do repositório não segue
})

test('workflow_dispatch é aceito', async () => {
  assert.equal(await codigo(verificarTokenGithub(await assinar({ ...claimsBase(), event_name: 'workflow_dispatch' }), AUD, buscar, AGORA)), 'aceito')
})

const casos: [string, Record<string, unknown>, string][] = [
  ['aud de outro serviço', { aud: 'https://outro.invalid' }, 'destinatario_invalido'],
  ['aud padrão do GitHub (endereço do dono)', { aud: 'https://github.com/dono-ficticio' }, 'destinatario_invalido'],
  ['aud em lista', { aud: [AUD, 'x'] }, 'destinatario_invalido'],
  ['emissor diferente', { iss: 'https://emissor.invalid' }, 'emissor_invalido'],
  ['vencido', { exp: AGORA - 120 }, 'token_vencido'],
  ['emitido no futuro', { iat: AGORA + 600 }, 'token_do_futuro'],
  ['nbf no futuro', { nbf: AGORA + 600 }, 'token_do_futuro'],
  ['validade longa demais', { iat: AGORA - 10, exp: AGORA + 7200 }, 'token_longo_demais'],
  ['evento pull_request', { event_name: 'pull_request' }, 'evento_nao_permitido'],
  ['evento pull_request_target', { event_name: 'pull_request_target' }, 'evento_nao_permitido'],
  ['repositório por nome', { repository_id: 'dono/repo' }, 'repositorio_invalido'],
  ['dono não numérico', { repository_owner_id: 'dono-ficticio' }, 'repositorio_invalido'],
  ['etiqueta em vez de ramo', { ref: 'refs/tags/v1' }, 'ramo_invalido'],
  ['PR (refs/pull)', { ref: 'refs/pull/1/merge' }, 'ramo_invalido'],
  ['sem jti', { jti: undefined }, 'sem_jti'],
  ['sha fora do formato', { sha: 'xyz' }, 'token_malformado'],
]
for (const [nome, mud, esperado] of casos) {
  test(`recusa: ${nome}`, async () => {
    assert.equal(await codigo(verificarTokenGithub(await assinar({ ...claimsBase(), ...mud }), AUD, buscar, AGORA)), esperado)
  })
}

test('recusa: assinado por outra chave com o mesmo kid', async () => {
  assert.equal(await codigo(verificarTokenGithub(await assinar(claimsBase(), { chave: OUTRO_PAR.privateKey }), AUD, buscar, AGORA)),
    'assinatura_invalida')
})

test('recusa: corpo trocado depois de assinado', async () => {
  const [c, , s] = (await assinar(claimsBase())).split('.')
  const corpo = b64url(JSON.stringify({ ...claimsBase(), repository_id: '999' }))
  assert.equal(await codigo(verificarTokenGithub(`${c}.${corpo}.${s}`, AUD, buscar, AGORA)), 'assinatura_invalida')
})

test('recusa: alg none e HS256', async () => {
  const corpo = b64url(JSON.stringify(claimsBase()))
  assert.equal(await codigo(verificarTokenGithub(`${b64url('{"alg":"none","kid":"chave-1"}')}.${corpo}.`, AUD, buscar, AGORA)),
    'algoritmo_invalido')
  assert.equal(await codigo(verificarTokenGithub(`${b64url('{"alg":"HS256","kid":"chave-1"}')}.${corpo}.abc`, AUD, buscar, AGORA)),
    'algoritmo_invalido')
})

test('recusa: kid desconhecido (busca de novo uma vez e desiste)', async () => {
  let buscas = 0
  const b = async (_f: boolean) => { buscas++; return [JWK] }
  assert.equal(await codigo(verificarTokenGithub(await assinar(claimsBase(), { kid: 'outra' }), AUD, b, AGORA)), 'chave_desconhecida')
  assert.equal(buscas, 2)
})

test('recusa: token malformado e sem aud configurado', async () => {
  assert.equal(await codigo(verificarTokenGithub('a.b', AUD, buscar, AGORA)), 'token_malformado')
  assert.equal(await codigo(verificarTokenGithub('###.###.###', AUD, buscar, AGORA)), 'token_malformado')
  assert.equal(await codigo(verificarTokenGithub(await assinar(claimsBase()), '', buscar, AGORA)), 'configuracao_ausente')
})

test('a mensagem da recusa não carrega o token nem o conteúdo', async () => {
  const t = await assinar({ ...claimsBase(), aud: 'https://outro.invalid' })
  try {
    await verificarTokenGithub(t, AUD, buscar, AGORA)
    assert.fail('deveria recusar')
  } catch (e) {
    assert.ok(e instanceof Recusa)
    assert.ok(!String((e as Error).message).includes('outro.invalid'))
    assert.ok(!String((e as Error).message).includes(t.slice(0, 20)))
  }
})

test('buscador de chaves: usa o cache; busca forçada no máximo uma por minuto', async () => {
  let n = 0
  let relogio = 1_000_000
  const b = buscadorDeChaves(async () => { n++; return { keys: [JWK] } }, () => relogio)
  await b(false)
  await b(false)
  assert.equal(n, 1)
  await b(true)
  assert.equal(n, 2)
  await b(true)
  relogio += 59_000
  await b(true)
  assert.equal(n, 2)
  relogio += 2_000
  await b(true)
  assert.equal(n, 3)
})
