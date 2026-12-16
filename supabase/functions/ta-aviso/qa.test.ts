// QA da função ta-aviso (fase 2): casos que o index.test.ts não cobre.
// Rodar: node --test supabase/functions/ta-aviso/
// Mesmo jeito do index.test.ts: Deno.serve, Deno.env e fetch simulados; nada vai à rede.
// Dados fictícios (QZ; endereços de documentação 198.51.100.0/24 e 203.0.113.0/24).
import { test } from 'node:test'
import assert from 'node:assert/strict'

const URL_F = 'https://exemplo.supabase.co/functions/v1/ta-aviso'
const CHAVE = 'chave-de-envio-FICTICIA-QZ-0123456789abcdef'
const SAL = 'sal-FICTICIO-QZ-0123456789abcdef0123456789'
const env: Record<string, string> = { SUPABASE_URL: 'https://exemplo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_FICTICIA',
  TA_AVISO_CHAVE: CHAVE, TA_AVISO_SAL: SAL }
let tratar: ((r: Request) => Promise<Response>) | null = null
;(globalThis as Record<string, unknown>).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof tratar) => { tratar = f } }
const chamadasBanco: { body: Record<string, unknown> }[] = []
let bancoFalha = false
globalThis.fetch = (async (_url: string, init?: RequestInit) => {
  if (bancoFalha) throw new Error('QZ tempo esgotado 198.51.100.77')
  chamadasBanco.push({ body: JSON.parse(String(init!.body)) })
  return new Response(JSON.stringify({ resultado: 'aceito' }), { status: 200 })
}) as typeof fetch
const logs: string[] = []
console.log = (...a: unknown[]) => { logs.push(a.join(' ')) }
console.error = (...a: unknown[]) => { logs.push(a.join(' ')) }

await import('./index.ts')

const valido = () => ({ tipo: 'inicio', agente: 'arquiteto', pasta: 'QZPasta', apelido: 'QZApelido', versao: '1.4.0',
  sessao: 'a'.repeat(32), execucao: 'b'.repeat(32) })
const req = (headers: Record<string, string>, body: BodyInit | null, extra: Record<string, unknown> = {}) =>
  tratar!(new Request(URL_F, { method: 'POST', headers, body, ...extra } as RequestInit))

test('origem: trocar o ÚLTIMO x-forwarded-for (que o cliente controla, prova real de 16/12/2026) não muda a origem', async () => {
  // No gateway das Edge Functions o cliente controla o último valor; o primeiro e o cf-connecting-ip são o
  // endereço real. Quem abusa da chave e troca o último a cada aviso não pode escapar do limite por origem (C6).
  await req({ 'x-ta-chave': CHAVE, 'x-forwarded-for': '198.51.100.7, 203.0.113.1' }, JSON.stringify(valido()))
  const a = chamadasBanco.at(-1)!.body.p_origem
  await req({ 'x-ta-chave': CHAVE, 'x-forwarded-for': '198.51.100.7, 203.0.113.2' }, JSON.stringify(valido()))
  const b = chamadasBanco.at(-1)!.body.p_origem
  assert.equal(a, b, 'mesmo endereço real (o primeiro), origem diferente: o limite por origem é contornável')
})

test('origem: com cf-connecting-ip, nada do x-forwarded-for muda a origem', async () => {
  await req({ 'x-ta-chave': CHAVE, 'cf-connecting-ip': '198.51.100.8', 'x-forwarded-for': '203.0.113.1' }, JSON.stringify(valido()))
  const a = chamadasBanco.at(-1)!.body.p_origem
  await req({ 'x-ta-chave': CHAVE, 'cf-connecting-ip': '198.51.100.8', 'x-forwarded-for': '203.0.113.2, 203.0.113.3' },
    JSON.stringify(valido()))
  assert.equal(chamadasBanco.at(-1)!.body.p_origem, a)
})

test('modo de conferência sem o segredo TA_AVISO_CONFERIR: não responde resumos (nem com a chave certa)', async () => {
  const r = await req({ 'x-ta-chave': CHAVE, 'x-ta-conferir': 'origem', 'x-forwarded-for': '198.51.100.9' }, 'QZ não é json')
  assert.equal(r.status, 400)
  const j = await r.json()
  assert.equal(j.resultado, 'recusado')
  assert.ok(!('origem' in j) && !('xff_primeiro' in j))
})

test('corpo sem content-length (em partes) e maior que 2 KB: 413 sem chamar o banco', async () => {
  const antes = chamadasBanco.length
  const grande = JSON.stringify({ ...valido(), pasta: 'p'.repeat(5000) })
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(grande)); c.close() } })
  const r = await req({ 'x-ta-chave': CHAVE }, stream, { duplex: 'half' })
  assert.equal(r.status, 413)
  assert.deepEqual(await r.json(), { resultado: 'recusado', motivo: 'tamanho' })
  assert.equal(chamadasBanco.length, antes)
})

test('chave errada com corpo enorme: 401 antes de ler o corpo', async () => {
  let lido = 0
  const stream = new ReadableStream({ pull(c) { lido++; c.enqueue(new Uint8Array(65536)); if (lido > 200) c.close() } })
  const r = await req({ 'x-ta-chave': 'errada-QZ' }, stream, { duplex: 'half' })
  assert.equal(r.status, 401)
  assert.ok(lido <= 2, `leu ${lido} pedaços do corpo antes de recusar a chave`)
})

// (espaço nas pontas não entra: o padrão fetch normaliza o valor do cabeçalho antes da função)
test('chave em outra caixa ou com um caractere trocado no meio não confere', async () => {
  for (const ch of [CHAVE.toUpperCase(), CHAVE.slice(0, 10) + 'X' + CHAVE.slice(11)]) {
    const r = await req({ 'x-ta-chave': ch }, JSON.stringify(valido()))
    assert.equal(r.status, 401, JSON.stringify(ch))
  }
})

test('campo trocado por __proto__ ou constructor: recusado por formato', async () => {
  const antes = chamadasBanco.length
  const base = JSON.stringify(valido())
  for (const bruto of [base.replace('"pasta"', '"__proto__"'), base.replace('"pasta"', '"constructor"'),
    base.replace('}', ',"__proto__":{"pedido":"QZPEDIDO"}}')]) {
    const r = await req({ 'x-ta-chave': CHAVE }, bruto)
    assert.equal(r.status, 400, bruto)
  }
  assert.equal(chamadasBanco.length, antes)
})

test('banco fora do ar (exceção com texto): erro genérico e o texto da exceção não vai ao registro', async () => {
  bancoFalha = true
  const r = await req({ 'x-ta-chave': CHAVE, 'x-forwarded-for': '198.51.100.77' }, JSON.stringify(valido()))
  bancoFalha = false
  assert.equal(r.status, 500)
  assert.deepEqual(await r.json(), { resultado: 'erro' })
  const tudo = logs.join('\n')
  for (const proibido of ['QZ', '198.51.100', CHAVE, SAL]) assert.ok(!tudo.includes(proibido), proibido)
})
