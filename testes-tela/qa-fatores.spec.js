// QA do BL-029 (fator por tipo de entrega; "Como calculamos"): casos que o atividade.spec.js não cobre.
// Mesmo padrão: Supabase simulado por page.route, dados fictícios (apelidos QZ, e-mails em example.com), nada vai à rede.
//   1. CA-102 / conflito 18: o parágrafo 3 da janela e a tabela batem com o ARQUIVO do catálogo de verdade
//      (time_agentes/catalogo_agentes.sql), e não com uma cópia escrita no teste. Se alguém trocar o valor de uma
//      família no arquivo (e no teste de banco) e esquecer o texto fixo do app.js, este teste falha.
//   2. CA-111: a janela mostra os dados de quando foi aberta e não se atualiza sozinha enquanto aberta.
//   3. CA-114: com administrador e faixa de pendentes, o rótulo do tipo não aparece fora da janela, nem em atributo.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { montar, CATALOGO, entrarComSenha, conferirArmazenamento, instalarRelogio, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const T0 = Date.now();
const H = 3600000, D = 86400000;
const iso = ms => new Date(T0 - ms).toISOString();
const GESTOR = { admin_painel: false, ve_atividade: true, atividade_alerta: false, projetos: [] };
const ADMIN = { admin_painel: true, ve_atividade: true, atividade_alerta: true, projetos: [] };
const agente = (codigo, o) => Object.assign({ agente: codigo, execucoes: 1, ok: 1, falhou: 0, interrompido: 0, sem_sinal: 0, rodando: 0,
  duracao_seg: 60, com_duracao: 1, duracao_ok_seg: 60, ultima_inicio: iso(3 * H) }, o);
const resumo = o => Object.assign({
  periodo: { dias: 30, desde: iso(30 * D), ate: iso(0) }, gerado_em: iso(0), agora: [], agentes: [agente('qa-revisor')],
  projetos: [{ projeto: '(outro)', projeto_nome: null, execucoes: 3, ok: 3, nao_concluidas: 0, rodando: 0, duracao_seg: 100, ultima_inicio: iso(H) }],
  projetos_90_dias: [], envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(H) }, alertas: { limite: [], dias_sem_aviso: 0 }
}, o || {});
const ROTULO = { documento: 'Documento', codigo: 'Código', misto: 'Misto' };

// a lista do arquivo do catálogo, lida do disco
function catalogoDoArquivo() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'time_agentes', 'catalogo_agentes.sql'), 'utf8');
  const m = sql.match(/_catalogo_gravar\(\$\$(\[[\s\S]*\])\$\$::jsonb\)/);
  if (!m) throw new Error('não achei a lista JSON em time_agentes/catalogo_agentes.sql');
  return JSON.parse(m[1]);
}

let pagina, est;
async function entrar(page, meus, rpc, extra) {
  pagina = page;
  est = await montar(page, { fatores: [FATOR], rpc: Object.assign({ meus_projetos: meus, vitrine: { projetos: [] } }, rpc) });
  if (extra && extra.relogio) await instalarRelogio(page, { time: T0 });
  await page.goto(PAGINA + '#/fluxo');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}
const cartaoNum = (page, rotulo) => page.locator('dl.fileira.f7 > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });
async function abrirComo(page) {
  await cartaoNum(page, 'Horas de uma squad humana (estimativa)').getByRole('button', { name: 'Como calculamos a estimativa de horas de uma squad humana' }).click();
  const jan = page.getByRole('dialog', { name: 'Como calculamos as horas de uma squad humana' });
  await expect(jan).toBeVisible();
  return jan;
}
const linhasComo = jan => jan.locator('tbody tr').evaluateAll(trs => trs.map(t => [...t.children].map(c => c.textContent).join(' = ')));

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await pagina.locator('body').innerText()).not.toMatch(/\bnull\b|\bundefined\b|\bNaN\b/);
  pagina = null;
});

test('CA-102: o parágrafo 3 e a tabela batem com o arquivo do catálogo (um fator por família, os mesmos números do texto)', async ({ page }) => {
  const lista = catalogoDoArquivo();
  // o arquivo: um fator por família (D30)
  const porFamilia = {};
  for (const a of lista) if (a.familia !== null) (porFamilia[a.familia] = porFamilia[a.familia] || new Set()).add(a.fator);
  expect(Object.keys(porFamilia).sort()).toEqual(['codigo', 'documento', 'misto']);
  for (const f of Object.keys(porFamilia)) expect([...porFamilia[f]], 'família ' + f + ' com mais de um fator no arquivo').toHaveLength(1);
  const v = f => [...porFamilia[f]][0];
  // a tela, com o catálogo como o banco manda depois de aplicar o arquivo
  const catalogo = lista.map(a => ({ codigo: a.codigo, nome: a.nome, apoio: a.apoio, fator: a.fator, familia: a.familia,
    ativo: a.ciclo !== 'aposentado', ciclo: a.ciclo, dono: a.dono, versao: a.versao }));
  await entrar(page, GESTOR, { atividade_resumo: resumo({ catalogo }) });
  const jan = await abrirComo(page);
  await expect(jan.locator('p').nth(2), 'atualizar o parágrafo 3 de "Como calculamos" (docs/app.js) e o ADR 0005')
    .toContainText('Depende do tipo de entrega do papel: documento × ' + v('documento') + ', misto × ' + v('misto') + ', código × ' + v('codigo') + '.');
  expect(await linhasComo(jan)).toEqual(lista.map(a => a.nome + ' = ' + (a.fator ? ROTULO[a.familia] : '—sem tipo') + ' = ' + (a.fator ? '× ' + a.fator : 'Sem fator: fora da soma')));
});

test('CA-111: a janela aberta não se atualiza sozinha; ao reabrir, mostra o resumo novo', async ({ page }) => {
  let n = 0;
  // 1ª carga: sem não cadastrado; nas seguintes, um não cadastrado com execução concluída
  await entrar(page, GESTOR, {
    atividade_resumo: () => (++n === 1 ? resumo() : resumo({ agentes: [agente('qa-revisor'), agente('qz-suporte')],
      pendentes: [{ agente: 'qz-suporte', apareceu_em: iso(H), execucoes: 1 }] })),
    atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0 }
  }, { relogio: true });
  const jan = await abrirComo(page);
  expect(await linhasComo(jan)).toHaveLength(10);
  await expect(jan.locator('.nota-fora')).toHaveCount(0);
  // passa o ciclo de 30 s com a janela aberta
  await page.clock.runFor(31000);
  // a atualização acontece por baixo da janela: o cartão já cita o não cadastrado...
  await expect.poll(() => est.chamadas.filter(c => c.nome === 'atividade_resumo').length).toBeGreaterThan(1);
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.bloco')).toContainText('qz-suporte');
  // ...e a janela continua com os dados de quando abriu
  await expect(jan).toBeVisible();
  expect(await linhasComo(jan)).toHaveLength(10);
  await expect(jan.locator('.nota-fora')).toHaveCount(0);
  await expect(jan).not.toContainText('qz-suporte');
  // fecha e reabre: com o resumo que está na tela agora
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  const jan2 = await abrirComo(page);
  const linhas = await linhasComo(jan2);
  expect(linhas).toHaveLength(11);
  expect(linhas[10]).toBe('qz-suporte⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma');
});

// Defeito apontado pelo QA em 21/12/2026 (anterior ao BL-029), já corrigido: se o Fluxo se atualiza (ciclo de 30 s) com
// a janela aberta, o botão "Como calculamos" é redesenhado; ao fechar com Esc, o foco tem de ir ao botão novo (CA-113),
// achado pelo mesmo data-foco, e não ao corpo da página.
test('CA-113: Esc devolve o foco ao botão "Como calculamos" mesmo se o Fluxo se atualizou com a janela aberta', async ({ page }) => {
  let n = 0;
  await entrar(page, GESTOR, { atividade_resumo: () => resumo({ agentes: [agente('qa-revisor', { execucoes: ++n })] }),
    atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0 } }, { relogio: true });
  await abrirComo(page);
  await page.clock.runFor(31000);
  await expect.poll(() => est.chamadas.filter(c => c.nome === 'atividade_resumo').length).toBeGreaterThan(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Como calculamos a estimativa de horas de uma squad humana' })).toBeFocused({ timeout: 2000 });
});

test('CA-114: administrador com faixa de pendente: o tipo de cada papel só aparece dentro da janela, nunca em atributo', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ agentes: [agente('qa-revisor'), agente('qz-suporte')],
    pendentes: [{ agente: 'qz-suporte', apareceu_em: iso(H), execucoes: 1 }] }) });
  await expect(page.getByText(/Agente ainda não cadastrado:/)).toBeVisible();
  // fora da janela: nenhum rótulo de tipo, nem a chave familia, em texto ou atributo
  const fora = await page.evaluate(() => document.documentElement.outerHTML);
  expect(fora).not.toMatch(/familia|Tipo de entrega|\bDocumento\b|\bMisto\b|>Código</);
  const jan = await abrirComo(page);
  await expect(jan.getByRole('columnheader', { name: 'Tipo de entrega' })).toBeVisible();
  // só a janela tem os rótulos; nenhum atributo (title, aria-label, data-*) carrega a família
  const attrs = await jan.evaluate(d => [...d.querySelectorAll('*')].flatMap(e => [...e.attributes].map(a => a.name + '=' + a.value)).join(' '));
  expect(attrs).not.toMatch(/familia|documento|misto|codigo|Documento|Misto|Código/);
  await page.keyboard.press('Escape');
  // o catálogo de teste tem família em todo item (controle: o que foi procurado existia nos dados)
  expect(CATALOGO.every(a => typeof a.familia === 'string')).toBe(true);
});
