// Executa o index.ts da função com Deno.serve, Deno.env e fetch simulados (Node).
// Rodar: node --test supabase/functions/ta-aviso/
// Confere: chave (ausente, errada, curta no servidor), lista fechada de campos,
// tamanho, origem embaralhada, cabeçalhos da chamada ao banco e que nada de
// conteúdo vaza no console nem na resposta.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'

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

test('aviso válido: chama receber_aviso no perfil time_agentes_api só com os 7 campos, a origem e o apelido embaralhados', async () => {
  const r = await chamar(valido())
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { resultado: 'aceito' })
  const c = chamadasBanco.at(-1)!
  assert.equal(c.url, 'https://exemplo.supabase.co/rest/v1/rpc/receber_aviso')
  assert.equal(c.headers['Content-Profile'], 'time_agentes_api')
  assert.equal(c.headers.apikey, 'sb_secret_FICTICIA')
  assert.equal(c.headers.Authorization, undefined)
  assert.deepEqual(Object.keys(c.body).sort(), ['p_aviso', 'p_origem', 'p_resumo_apelido'])
  assert.deepEqual(c.body.p_aviso, valido())
  // origem: o ÚLTIMO valor do x-forwarded-for (o que o gateway acrescenta)
  assert.equal(c.body.p_origem, createHmac('sha256', SAL).update('10.0.0.1').digest('hex'))
  // B2: apelido do contador com HMAC (mesmo sal), em minúsculas; nunca SHA-256 puro
  assert.equal(c.body.p_resumo_apelido, createHmac('sha256', SAL).update('apelido:zzapelido').digest('hex'))
  assert.notEqual(c.body.p_resumo_apelido, createHash('sha256').update('zzapelido').digest('hex'))
  assert.doesNotMatch(JSON.stringify(c.body), /203\.0\.113|10\.0\.0\.1/)
})

test('apelido do contador: mesmo apelido em outra caixa dá o mesmo resumo; outro apelido, outro', async () => {
  await chamar(valido({ apelido: 'ZZApelido' }))
  const a = chamadasBanco.at(-1)!.body.p_resumo_apelido
  await chamar(valido({ apelido: 'zzapelido' }))
  const b = chamadasBanco.at(-1)!.body.p_resumo_apelido
  await chamar(valido({ apelido: 'ZZOutro' }))
  const c = chamadasBanco.at(-1)!.body.p_resumo_apelido
  assert.equal(a, b)
  assert.notEqual(a, c)
  assert.match(String(a), /^[0-9a-f]{64}$/)
})

test('M1: origem não muda com x-forwarded-for forjado na frente; muda com o último', async () => {
  await chamar(valido(), { ip: '198.51.100.1, 203.0.113.50' })
  const a = chamadasBanco.at(-1)!.body.p_origem
  await chamar(valido(), { ip: '198.51.100.2, 198.51.100.3, 203.0.113.50' })
  const b = chamadasBanco.at(-1)!.body.p_origem
  await chamar(valido(), { ip: '203.0.113.50' })
  const c = chamadasBanco.at(-1)!.body.p_origem
  await chamar(valido(), { ip: '198.51.100.1, 203.0.113.51' })
  const d = chamadasBanco.at(-1)!.body.p_origem
  assert.equal(a, b)
  assert.equal(a, c)
  assert.notEqual(a, d)
})

test('M1: cf-connecting-ip e x-real-ip forjados não mudam a origem (só o último do x-forwarded-for vale)', async () => {
  const h = (extra: Record<string, string>) => tratar!(new Request(URL_F, { method: 'POST',
    headers: { 'x-ta-chave': CHAVE, 'x-forwarded-for': '203.0.113.60', ...extra }, body: JSON.stringify(valido()) }))
  await h({})
  const a = chamadasBanco.at(-1)!.body.p_origem
  await h({ 'cf-connecting-ip': '198.51.100.9', 'x-real-ip': '198.51.100.10' })
  assert.equal(chamadasBanco.at(-1)!.body.p_origem, a)
})

test('tipos: fim com resultado, falha e fim_sessao aceitos com a lista deles; fora da lista, recusa', async () => {
  const base = { agente: 'arquiteto', apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1 }
  const bons = [
    valido({ tipo: 'fim', resultado: 'ok' }), valido({ tipo: 'fim', resultado: 'falhou' }),
    valido({ tipo: 'fim', resultado: 'interrompido' }),
    { tipo: 'falha', ...base, resultado: 'falhou' }, { tipo: 'falha', ...base, resultado: 'interrompido' },
    { tipo: 'fim_sessao', apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1 },
  ]
  for (const b of bons) {
    const r = await chamar(b)
    assert.equal(r.status, 200, JSON.stringify(b))
    assert.deepEqual(chamadasBanco.at(-1)!.body.p_aviso, b)
  }
  const antes = chamadasBanco.length
  const ruins = [
    valido({ tipo: 'fim' }),                                  // fim sem resultado
    valido({ tipo: 'fim', resultado: 'sem_sinal' }), valido({ tipo: 'fim', resultado: 'OK' }),
    valido({ resultado: 'ok' }),                              // início com resultado
    { tipo: 'falha', ...base, resultado: 'ok' },              // falha com ok
    { tipo: 'falha', ...base },                               // falha sem resultado
    { tipo: 'falha', ...base, resultado: 'falhou', execucao: ID2 },
    { tipo: 'falha', ...base, resultado: 'falhou', pasta: 'ZZPastaSecreta' },
    { tipo: 'falha', ...base, agente: 'general-purpose', resultado: 'falhou' },
    { tipo: 'fim_sessao', ...base },                          // fim_sessao com agente
    { tipo: 'fim_sessao', apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1, motivo: 'ZZMOTIVO' },
    { tipo: 'fim_sessao', apelido: 'ZZApelido', versao: '1.4.0' },
    { tipo: 'constructor', apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1 },
    { tipo: '__proto__', apelido: 'ZZApelido', versao: '1.4.0', sessao: ID1 },
  ]
  for (const c of ruins) {
    const r = await chamar(c)
    assert.equal(r.status, 400, JSON.stringify(c))
  }
  assert.equal(chamadasBanco.length, antes)
})

test('modo de conferência: com a chave, responde resumos curtos dos candidatos, sem ler o corpo nem chamar o banco', async () => {
  const antes = chamadasBanco.length
  const conf = (h: Record<string, string>) => tratar!(new Request(URL_F, { method: 'POST',
    headers: { 'x-ta-chave': CHAVE, 'x-ta-conferir': 'origem', ...h }, body: 'ZZCORPO não é json' }))
  const r1 = await conf({ 'x-forwarded-for': '198.51.100.1, 203.0.113.70', 'cf-connecting-ip': '198.51.100.20' })
  assert.equal(r1.status, 200)
  const j1 = await r1.json()
  assert.deepEqual(Object.keys(j1).sort(), ['cf_connecting_ip', 'origem', 'resultado', 'usado', 'x_real_ip', 'xff_primeiro',
    'xff_quantos', 'xff_ultimo'])
  assert.equal(j1.resultado, 'conferencia')
  assert.equal(j1.usado, 'xff_ultimo')
  assert.equal(j1.xff_quantos, 2)
  assert.equal(j1.x_real_ip, null)
  assert.equal(j1.origem, j1.xff_ultimo)
  assert.equal(j1.origem, createHmac('sha256', SAL).update('203.0.113.70').digest('hex').slice(0, 12))
  for (const k of ['origem', 'xff_primeiro', 'xff_ultimo', 'cf_connecting_ip']) assert.match(j1[k], /^[0-9a-f]{12}$/)
  const r2 = await (await conf({ 'x-forwarded-for': '198.51.100.2, 203.0.113.70', 'cf-connecting-ip': '198.51.100.21' })).json()
  assert.notEqual(r2.xff_primeiro, j1.xff_primeiro)
  assert.notEqual(r2.cf_connecting_ip, j1.cf_connecting_ip)
  assert.equal(r2.origem, j1.origem)
  assert.doesNotMatch(JSON.stringify([j1, r2]), /198\.51|203\.0/)
  // sem a chave: 401 como sempre
  const r3 = await tratar!(new Request(URL_F, { method: 'POST', headers: { 'x-ta-conferir': 'origem' }, body: '{}' }))
  assert.equal(r3.status, 401)
  assert.equal(chamadasBanco.length, antes)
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
    'example.com', 'Users', 'ZZQUALQUER', 'sb_secret', 'ZZCORPO', 'ZZMOTIVO']) {
    assert.ok(!tudo.includes(proibido), proibido)
  }
  for (const l of logs) assert.match(l, /^ta-aviso: (recusado \((chave|formato|limite)\)|erro ao gravar|segredos ausentes|conferencia)$/)
})
