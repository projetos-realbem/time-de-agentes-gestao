// Tabela de itens da aba Backlog (ajuste de docs/design/backlog-tabela/ajuste.md).
// Quem decide tabela ou cartão é a largura do grupo (container query de 860px), não a janela.
// Mesmo padrão de tela.spec.js: Supabase simulado por page.route, dados fictícios, nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, conferirArmazenamento, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const agoraIso = d => new Date(Date.now() - (d || 0) * 86400000).toISOString();
const copia = { ultima_tentativa: { em: agoraIso(1), resultado: 'aceita', motivo: null, commit: 'abcdef1234567890' },
  ultima_copia: { em: agoraIso(1), commit: 'abcdef1234567890' }, dias_desde_ultima_copia: 1, alertas: [] };
const item = (id, extra) => Object.assign({ id, grupo: 'Pendências do produto', titulo: 'Item ' + id, descricao: null, origem: null, depende_de: null,
  prioridade: 2, prioridade_motivo: null, prazo: null, situacao_texto: 'Aberto', situacao: 'aberto', concluido_em: null, referencia: null, classe: 'normal', sumiu: false }, extra || {});
const LONGO = 'Revisar a política de retenção dos registros de acesso e documentar o prazo de guarda de cada tipo de dado';
const ITENS = [
  item('BL-012', { titulo: LONGO, prioridade: 1, situacao: 'andamento', prazo: '20/12/2026', depende_de: 'BL-003, SEG-03' }),
  item('SEG-03', { titulo: 'Item de segurança', classe: 'seguranca', prioridade: 1 }),
  item('BL-020', { titulo: 'Exportar o relatório mensal', sumiu: true, prioridade: null }),
  item('BL-007', { titulo: 'Ajustar a ajuda', situacao: 'concluido', concluido_em: '10/12/2026' }),
  item('BL-030', { grupo: 'Melhorias', titulo: 'Filtro por responsável', prioridade: 3 }),
];
const RESP = { projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [], atualizado_no_arquivo: '14/12/2026', caminho: 'docs/backlog.md' },
  ve_seguranca: true, copia, itens: ITENS, passos: [] };

let pagina, est;
test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  pagina = null;
});

async function abrirBacklog(page, largura) {
  pagina = page;
  await page.setViewportSize({ width: largura, height: 600 });
  est = await montar(page, { fatores: [FATOR], rpc: { meus_projetos: { admin_painel: false, projetos: [{ id: 'rudder-pm', nome: 'Rudder PM', vitrine_publica: false, ve_seguranca: true, copia }] }, backlog: RESP } });
  await page.goto(PAGINA);
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  // mostrar também os concluídos ("Concluído em …"); no celular os filtros começam recolhidos
  const botFiltros = page.getByRole('button', { name: /^Filtros \(/ });
  if (await botFiltros.isVisible()) await botFiltros.click();
  await page.getByText('Concluído', { exact: true }).click();
  await expect(page.getByText('Mostrando 5 de 5 itens')).toBeVisible();
}

// medidas de cada grupo: largura, modo, alinhamento de colunas, altura do cabeçalho, selos abaixo do título
const medir = page => page.evaluate(() => [...document.querySelectorAll('section.grupo-itens')].map(sec => {
  const cab = sec.querySelector('.cab-tab');
  const tabela = getComputedStyle(cab).display === 'grid';
  const cabCols = [...cab.children].map(s => s.getBoundingClientRect());
  const linhaH = parseFloat(getComputedStyle(cab).lineHeight) || 20;
  const itens = [...sec.querySelectorAll('button.item')].map(b => {
    const cols = [...b.children].map(c => c.getBoundingClientRect());
    const t = b.querySelector('.c-t .t').getBoundingClientRect();
    const selos = b.querySelector('.c-t .selos-t');
    const sr = selos && selos.getBoundingClientRect();
    return { id: b.children[0].textContent, display: getComputedStyle(b).display, lefts: cols.map(r => r.left), largT: cols[1].width,
      seloAbaixo: sr ? sr.top >= t.bottom - 0.5 : null, depVisivel: getComputedStyle(b.querySelector('.col-dep')).display !== 'none',
      largura: b.getBoundingClientRect().width };
  });
  return { largura: sec.getBoundingClientRect().width, tabela, cabLefts: cabCols.map(r => r.left), cabAltMax: Math.max(...cabCols.map(r => r.height)), linhaH, itens };
}));
const semRolagem = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

function conferirTabela(grupos) {
  for (const g of grupos) {
    expect(g.largura).toBeGreaterThanOrEqual(860);
    expect(g.tabela).toBe(true);
    // cabeçalho numa linha só: nenhuma coluna com altura de várias linhas
    expect(g.cabAltMax).toBeLessThan(g.linhaH * 1.5);
    for (const it of g.itens) {
      expect(it.display).toBe('grid');
      expect(it.lefts).toHaveLength(6);
      it.lefts.forEach((l, k) => expect(Math.abs(l - g.cabLefts[k]), it.id + ' coluna ' + k).toBeLessThanOrEqual(1));
      expect(it.largT).toBeGreaterThanOrEqual(240);
      expect(it.depVisivel).toBe(true);
      if (it.seloAbaixo !== null) expect(it.seloAbaixo, it.id + ' selo abaixo do título').toBe(true);
    }
  }
}
function conferirCartao(grupos) {
  for (const g of grupos) {
    expect(g.largura).toBeLessThan(860);
    expect(g.tabela).toBe(false);
    for (const it of g.itens) {
      expect(it.display).toBe('flex');
      expect(it.depVisivel).toBe(false);
      expect(it.largura).toBeLessThanOrEqual(g.largura + 0.5);
      if (it.seloAbaixo !== null) expect(it.seloAbaixo).toBe(true);
    }
  }
}

test('backlog: lista larga vira tabela alinhada; com o painel aberto vira cartão e volta ao fechar, sem recarregar', async ({ page }) => {
  await abrirBacklog(page, 1316);
  const largo = await medir(page);
  expect(largo).toHaveLength(2);
  conferirTabela(largo);
  // há linha com selo de segurança e com "Sumiu do arquivo", ambos abaixo do título
  const todos = largo.flatMap(g => g.itens);
  expect(todos.find(i => i.id === 'SEG-03').seloAbaixo).toBe(true);
  expect(todos.find(i => i.id === 'BL-020').seloAbaixo).toBe(true);
  await expect(page.locator('.cab-tab').first()).toBeVisible();
  expect(await semRolagem(page)).toBe(true);

  // painel lateral aberto: a lista fica com cerca de 685px e passa a cartão
  await page.getByRole('button', { name: /Exportar o relatório mensal/ }).click();
  await expect(page.locator('#painel-item')).toBeVisible();
  const estreito = await medir(page);
  expect(estreito[0].largura).toBeGreaterThan(600);
  expect(estreito[0].largura).toBeLessThan(760);
  conferirCartao(estreito);
  await expect(page.locator('.cab-tab').first()).toBeHidden();
  expect(await semRolagem(page)).toBe(true);
  // título longo quebra só entre palavras: cada linha do texto termina em fim de palavra
  const quebraPorPalavra = await page.locator('button.item .t').first().evaluate(el => {
    const r = document.createRange(); const txt = el.firstChild; const s = txt.nodeValue; let topo = null; const fins = [];
    for (let k = 0; k < s.length; k++) { r.setStart(txt, k); r.setEnd(txt, k + 1); const y = Math.round(r.getBoundingClientRect().top); if (topo !== null && y > topo + 2) fins.push(k); topo = y; }
    return { linhas: fins.length + 1, ok: fins.every(k => s[k - 1] === ' ' || s[k] === ' ') };
  });
  expect(quebraPorPalavra.ok).toBe(true);

  // fechar o painel volta à tabela, sem recarregar
  await page.keyboard.press('Escape');
  await expect(page.locator('#painel-item')).toHaveCount(0);
  conferirTabela(await medir(page));
});

test('backlog: limite do contêiner em 860px (tabela) e 850px (cartão)', async ({ page }) => {
  await abrirBacklog(page, 1000);
  const folga = 1000 - (await medir(page))[0].largura;
  await page.setViewportSize({ width: Math.round(860 + folga), height: 600 });
  const g860 = await medir(page);
  expect(Math.round(g860[0].largura)).toBe(860);
  conferirTabela(g860);
  expect(await semRolagem(page)).toBe(true);
  await page.setViewportSize({ width: Math.round(850 + folga), height: 600 });
  const g850 = await medir(page);
  expect(Math.round(g850[0].largura)).toBe(850);
  conferirCartao(g850);
});

test('backlog: celular de 375px mostra cartões sem rolagem horizontal, na ordem id, título, selos, prioridade/situação/prazo', async ({ page }) => {
  await abrirBacklog(page, 375);
  const g = await medir(page);
  conferirCartao(g);
  expect(await semRolagem(page)).toBe(true);
  await expect(page.locator('.cab-tab').first()).toBeHidden();
  const seg = page.locator('button.item').filter({ has: page.locator('.c-id', { hasText: /^SEG-03$/ }) });
  await expect(seg.locator('.rot-m')).toBeVisible();
  await expect(seg.locator('.rot-m')).toHaveText('Prazo:');
  const ordem = await seg.evaluate(b => {
    const top = s => b.querySelector(s).getBoundingClientRect().top;
    return [top('.c-id'), top('.c-t .t'), top('.c-t .selos-t'), top('.c-sel')];
  });
  for (let k = 1; k < ordem.length; k++) expect(ordem[k]).toBeGreaterThan(ordem[k - 1]);
});
