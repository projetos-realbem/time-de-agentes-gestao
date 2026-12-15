// Executa o index.ts da função com Deno.serve, Deno.env e fetch simulados (Node).
// Rodar: node --test supabase/functions/ta-aviso/
// Confere: chave (ausente, errada, curta no servidor), lista fechada de campos,
// tamanho, origem embaralhada, cabeçalhos da chamada ao banco e que nada de
// conteúdo vaza no console nem na resposta.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

const URL_F = 'https://exemplo.supabase.co/functions/v1/ta-aviso'
const CHAVE = 'chave-de-envio-FICTICIA-0123456789abcdef'
const SAL = 'sal-FICTICIO-0123456789abcdef0123456789'
const env: Record<string, string> = { SUPABASE_URL: 'https://exemplo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_FICTICIA',
  TA_AVISO_CHAVE: CHAVE, TA_AVISO_SAL: SAL }
let tratar: ((r: Request) => Promise<Response>) | null = null
;(globalThis as Record<string, unknown>).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof tratar) => { tratar = f } }
const chamadasBanco: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
let respostaBanco: unknown = { resultado: 'aceito' }
let statusBanco = 200
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  chamadasBanco.push({ url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) })
  return new Response(JSON.stringify(respostaBanco), { status: statusBanco })
}) as typeof fetch
const logs: string[] = []
console.log = (...a: unknown[]) => { logs.push(a.join(' ')) }

await import('./index.ts')

const ID1 = 'a'.repeat(32), ID2 = 'b'.repeat(32)
const valido = (extra: Record<string, unknown> = {}) => ({ tipo: 'inicio', agente: 'arquiteto', pasta: 'ZZPastaSecreta',
  apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1, execucao: ID2, ...extra })
const chamar = (corpo: unknown, opcoes: { chave?: string | null; metodo?: string; ip?: string; bruto?: string } = {}) => {
  const h: Record<string, string> = { 'x-forwarded-for': opcoes.ip ?? '203.0.113.9, 10.0.0.1' }
  const ch = opcoes.chave === undefined ? CHAVE : opcoes.chave
  if (ch !== null) h['x-ta-chave'] = ch
  const metodo = opcoes.metodo ?? 'POST'
  return tratar!(new Request(URL_F, { method: metodo, headers: h,
    body: metodo === 'POST' ? (opcoes.bruto ?? JSON.stringify(corpo)) : undefined }))
}

test('aviso válido: chama receber_aviso no perfil time_agentes_api só com os 7 campos e a origem embaralhada', async () => {
  const r = await chamar(valido())
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { resultado: 'aceito' })
  const c = chamadasBanco.at(-1)!
  assert.equal(c.url, 'https://exemplo.supabase.co/rest/v1/rpc/receber_aviso')
  assert.equal(c.headers['Content-Profile'], 'time_agentes_api')
  assert.equal(c.headers.apikey, 'sb_secret_FICTICIA')
  assert.equal(c.headers.Authorization, undefined)
  assert.deepEqual(Object.keys(c.body).sort(), ['p_aviso', 'p_origem'])
  assert.deepEqual(c.body.p_aviso, valido())
  const esperado = createHmac('sha256', SAL).update('203.0.113.9').digest('hex')
  assert.equal(c.body.p_origem, esperado)
  assert.doesNotMatch(JSON.stringify(c.body), /203\.0\.113|10\.0\.0\.1/)
})

test('origem: mesmo endereço dá o mesmo valor; outro endereço, outro valor; sem cabeçalho, valor fixo', async () => {
  await chamar(valido(), { ip: '198.51.100.1' })
  const a = chamadasBanco.at(-1)!.body.p_origem
  await chamar(valido(), { ip: '198.51.100.1' })
  const b = chamadasBanco.at(-1)!.body.p_origem
  await chamar(valido(), { ip: '198.51.100.2' })
  const c = chamadasBanco.at(-1)!.body.p_origem
  assert.equal(a, b)
  assert.notEqual(a, c)
  assert.match(String(a), /^[0-9a-f]{64}$/)
})

test('chave ausente, errada, quase igual ou longa demais: 401 sem chamar o banco', async () => {
  const antes = chamadasBanco.length
  for (const chave of [null, '', 'errada', CHAVE.slice(0, -1), CHAVE + 'x', CHAVE.toUpperCase(), 'x'.repeat(500)]) {
    const r = await chamar(valido(), { chave })
    assert.equal(r.status, 401)
    assert.deepEqual(await r.json(), { resultado: 'recusado', motivo: 'chave' })
  }
  assert.equal(chamadasBanco.length, antes)
})

test('segredos ausentes ou curtos no servidor: erro genérico, nunca aceita', async () => {
  const antes = chamadasBanco.length
  for (const [k, v] of [['TA_AVISO_CHAVE', ''], ['TA_AVISO_CHAVE', 'curta'], ['TA_AVISO_SAL', '']]) {
    const guardado = env[k]
    env[k] = v
    const r = await chamar(valido(), { chave: v || null })
    assert.equal(r.status, 500)
    assert.deepEqual(await r.json(), { resultado: 'erro' })
    env[k] = guardado
  }
  assert.equal(chamadasBanco.length, antes)
})

test('método, tamanho e formato: recusa sem chamar o banco', async () => {
  const antes = chamadasBanco.length
  assert.equal((await chamar(null, { metodo: 'GET' })).status, 405)
  assert.equal((await chamar(null, { metodo: 'OPTIONS' })).status, 405)
  assert.equal((await chamar(null, { bruto: JSON.stringify(valido({ pasta: 'p' })).padEnd(3000, ' ') })).status, 413)
  assert.equal((await chamar(null, { bruto: '{nao e json' })).status, 400)
  const ruins = [
    valido({ pedido: 'ZZPEDIDO' }),                         // campo a mais (texto do pedido)
    valido({ resposta: 'ZZRESPOSTA' }),                     // campo a mais (resposta do agente)
    (({ pasta: _p, ...r }) => r)(valido()),                 // campo a menos
    valido({ agente: 'general-purpose' }), valido({ agente: 'qa' }), valido({ agente: 'time-de-produto:arquiteto' }),
    valido({ tipo: 'rodando' }), valido({ apelido: 'alguem@example.com' }), valido({ apelido: 'ZZ João' }),
    valido({ apelido: '=1+1' }), valido({ versao: 1 }), valido({ sessao: 'agent-abc' }), valido({ execucao: ID1.toUpperCase() }),
    valido({ pasta: '/Users/usuario/projeto' }), valido({ pasta: 'C:\\Users\\usuario' }), valido({ pasta: 'Relatório' }),
    valido({ pasta: '' }), [valido()], 'texto', null,
  ]
  for (const c of ruins) {
    const r = await chamar(c)
    assert.equal(r.status, 400, JSON.stringify(c))
    assert.deepEqual(await r.json(), { resultado: 'recusado', motivo: 'formato' })
  }
  assert.equal(chamadasBanco.length, antes)
})

test('pastas aceitas: nome simples, com espaço, "(sem projeto)" e "(outro)"', async () => {
  for (const pasta of ['meu-projeto', 'Meus Projetos', 'app.v2_final', '(sem projeto)', '(outro)']) {
    assert.equal((await chamar(valido({ pasta }))).status, 200, pasta)
  }
})

test('respostas do banco: ignorado, limite (429), formato (400), erro e motivo estranho viram códigos fixos', async () => {
  respostaBanco = { resultado: 'ignorado' }
  assert.deepEqual(await (await chamar(valido())).json(), { resultado: 'ignorado' })
  respostaBanco = { resultado: 'recusado', motivo: 'limite' }
  const l = await chamar(valido())
  assert.equal(l.status, 429)
  assert.deepEqual(await l.json(), { resultado: 'recusado', motivo: 'limite' })
  respostaBanco = { resultado: 'recusado', motivo: 'ZZQUALQUER coisa' }
  assert.deepEqual(await (await chamar(valido())).json(), { resultado: 'recusado', motivo: 'formato' })
  respostaBanco = { resultado: 'aceito', extra: 'ZZEXTRA' }
  assert.deepEqual(await (await chamar(valido())).json(), { resultado: 'aceito' })
  respostaBanco = []
  const e = await chamar(valido())
  assert.equal(e.status, 500)
  assert.deepEqual(await e.json(), { resultado: 'erro' })
  respostaBanco = { resultado: 'aceito' }
  statusBanco = 503
  assert.equal((await chamar(valido())).status, 500)
  statusBanco = 200
})

test('chave antiga (JWT) vai também no Authorization', async () => {
  env.SUPABASE_SERVICE_ROLE_KEY = 'eyJFICTICIO.x.y'
  await chamar(valido())
  assert.equal(chamadasBanco.at(-1)!.headers.Authorization, 'Bearer eyJFICTICIO.x.y')
  env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_FICTICIA'
})

test('nada de conteúdo no console: nem chave, corpo, apelido, pasta, endereço ou o que veio a mais', async () => {
  const tudo = logs.join('\n')
  assert.ok(logs.length > 0)
  for (const proibido of [CHAVE, SAL, 'ZZApelido', 'ZZPastaSecreta', 'ZZPEDIDO', 'ZZRESPOSTA', '203.0.113', '198.51.100',
    'example.com', 'Users', 'ZZQUALQUER', 'sb_secret']) {
    assert.ok(!tudo.includes(proibido), proibido)
  }
  for (const l of logs) assert.match(l, /^ta-aviso: (recusado \((chave|formato|limite)\)|erro ao gravar|segredos ausentes)$/)
})
