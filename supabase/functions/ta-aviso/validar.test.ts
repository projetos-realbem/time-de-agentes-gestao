// Rodar: node --test supabase/functions/ta-aviso/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENTES, CAMPOS_POR_TIPO, chaveConfere, enderecoDe, ipDe, validarAviso } from './validar.ts'

test('lista de agentes igual à do banco (time_agentes._agentes)', () => {
  assert.deepEqual([...AGENTES].sort(), ['arquiteto', 'cientista-de-dados', 'dev-backend', 'dev-frontend', 'devops',
    'go-to-market', 'product-owner', 'qa-revisor', 'seguranca-lgpd', 'ux-ui'])
})

test('listas fechadas por tipo iguais às do banco (receber_aviso)', () => {
  assert.deepEqual(CAMPOS_POR_TIPO, {
    inicio: ['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao'],
    fim: ['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao', 'resultado'],
    falha: ['tipo', 'agente', 'apelido', 'versao', 'sessao', 'resultado'],
    fim_sessao: ['tipo', 'apelido', 'versao', 'sessao'],
  })
})

test('validarAviso devolve só os campos da lista (objeto novo)', () => {
  const o = { tipo: 'fim', agente: 'devops', pasta: 'x', apelido: 'Usuario.1', versao: '1.4.0', sessao: '0'.repeat(32),
    execucao: 'f'.repeat(32), resultado: 'ok' }
  const v = validarAviso(o)
  assert.deepEqual(v, o)
  assert.notEqual(v, o)
})

test('apelidos que o plugin 1.5.0 gera sozinho são aceitos: "sem-apelido" e a parte do e-mail antes do @ normalizada', () => {
  const base = { tipo: 'fim_sessao', versao: '1.5.0', sessao: '0'.repeat(32) }
  for (const apelido of ['sem-apelido', 'zz.fulano-tag', 'x-', 'jos-.-vila', 'a'.repeat(40), 'a_b']) {
    assert.ok(validarAviso({ ...base, apelido }), apelido)
  }
  assert.equal(validarAviso({ ...base, apelido: 'a'.repeat(41) }), null)
})

test('chaveConfere: só a igual exata; guardada curta nunca confere', async () => {
  const g = 'k'.repeat(40)
  assert.equal(await chaveConfere(g, g), true)
  assert.equal(await chaveConfere(g + ' ', g), false)
  assert.equal(await chaveConfere('', g), false)
  assert.equal(await chaveConfere('k'.repeat(10), 'k'.repeat(10)), false)
})

const cab = (o: Record<string, string>) => new Headers(o)

test('enderecoDe: cf-connecting-ip; sem ele, o PRIMEIRO do x-forwarded-for (prova real de 16/12/2026); estranho vira "sem-origem"', () => {
  assert.equal(enderecoDe(cab({ 'cf-connecting-ip': '203.0.113.1', 'x-forwarded-for': '198.51.100.1, 198.51.100.2' })), '203.0.113.1')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': '203.0.113.1, 10.0.0.1' })), '203.0.113.1')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': '203.0.113.1' })), '203.0.113.1')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': ' 203.0.113.1 ,' })), '203.0.113.1')
  // cf-connecting-ip estranho: vale o primeiro do x-forwarded-for
  assert.equal(enderecoDe(cab({ 'cf-connecting-ip': 'ZZtexto', 'x-forwarded-for': '203.0.113.2, 198.51.100.1' })), '203.0.113.2')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': 'ZZtexto livre, 198.51.100.1' })), 'sem-origem')
  assert.equal(enderecoDe(cab({ 'x-real-ip': '203.0.113.3' })), 'sem-origem')
  assert.equal(enderecoDe(cab({})), 'sem-origem')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': '' })), 'sem-origem')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': 'x'.repeat(65) })), 'sem-origem')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': '203.0.113.256' })), 'sem-origem')
  assert.equal(enderecoDe(cab({ 'x-forwarded-for': '203.0.113' })), 'sem-origem')
})

test('ipDe: IPv6 vira o bloco /64; IPv4 normalizado; IPv4 escrito como IPv6 volta a ser IPv4', () => {
  assert.equal(ipDe('2001:db8:a:b:1:2:3:4'), '2001:db8:a:b::/64')
  assert.equal(ipDe('2001:DB8:A:B:ffff:ffff:ffff:ffff'), '2001:db8:a:b::/64')
  assert.equal(ipDe('2001:0db8:000a:000b::1'), '2001:db8:a:b::/64')
  assert.equal(ipDe('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(ipDe('2001:db8::'), '2001:db8:0:0::/64')
  assert.equal(ipDe('::1'), '0:0:0:0::/64')
  assert.equal(ipDe('::ffff:203.0.113.9'), '203.0.113.9')
  assert.equal(ipDe('::ffff:cb00:7109'), '203.0.113.9')
  assert.equal(ipDe('64:ff9b::203.0.113.9'), '64:ff9b:0:0::/64')
  assert.equal(ipDe('203.0.113.009'), '203.0.113.9')
  for (const ruim of ['2001:db8::1::2', '2001:db8:1:2:3:4:5:6:7', '2001:db8:1:2:3:4:5', '12345::1', '::ffff:203.0.113.300',
    '2001:db8:::1', ':', '1.2.3.4.5', null, undefined, '']) {
    assert.equal(ipDe(ruim), null, String(ruim))
  }
  // dois endereços do mesmo /64 dão a mesma origem; de outro /64, outra
  assert.equal(enderecoDe(cab({ 'cf-connecting-ip': '2001:db8:a:b::1' })), enderecoDe(cab({ 'cf-connecting-ip': '2001:db8:a:b:9::9' })))
  assert.notEqual(enderecoDe(cab({ 'cf-connecting-ip': '2001:db8:a:b::1' })), enderecoDe(cab({ 'cf-connecting-ip': '2001:db8:a:c::1' })))
})
