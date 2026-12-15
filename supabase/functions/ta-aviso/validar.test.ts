// Rodar: node --test supabase/functions/ta-aviso/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENTES, chaveConfere, enderecoDe, validarAviso } from './validar.ts'

test('lista de agentes igual à do banco (time_agentes._agentes)', () => {
  assert.deepEqual([...AGENTES].sort(), ['arquiteto', 'cientista-de-dados', 'dev-backend', 'dev-frontend', 'devops',
    'go-to-market', 'product-owner', 'qa-revisor', 'seguranca-lgpd', 'ux-ui'])
})

test('validarAviso devolve só os campos da lista (objeto novo)', () => {
  const o = { tipo: 'fim', agente: 'devops', pasta: 'x', apelido: 'Usuario.1', versao: '1.4.0', sessao: '0'.repeat(32),
    execucao: 'f'.repeat(32) }
  const v = validarAviso(o)
  assert.deepEqual(v, o)
  assert.notEqual(v, o)
})

test('chaveConfere: só a igual exata; guardada curta nunca confere', async () => {
  const g = 'k'.repeat(40)
  assert.equal(await chaveConfere(g, g), true)
  assert.equal(await chaveConfere(g + ' ', g), false)
  assert.equal(await chaveConfere('', g), false)
  assert.equal(await chaveConfere('k'.repeat(10), 'k'.repeat(10)), false)
})

test('enderecoDe: primeiro do x-forwarded-for; vazio ou estranho vira "sem-origem"', () => {
  assert.equal(enderecoDe('203.0.113.1, 10.0.0.1'), '203.0.113.1')
  assert.equal(enderecoDe(null), 'sem-origem')
  assert.equal(enderecoDe(''), 'sem-origem')
  assert.equal(enderecoDe('x'.repeat(65)), 'sem-origem')
})
