// Testes acrescentados pelo QA na revisão do adendo v2 (entrada com a marca e visão geral), 15/12/2026.
// Mesmo padrão de tela.spec.js e qa.spec.js: Supabase simulado por page.route, dados fictícios, nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, armazenamento, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const copiaEm = (iso, alertas) => ({
  ultima_tentativa: { em: iso, resultado: 'aceita', motivo: null, commit: 'abcdef1234567890' },
  ultima_copia: { em: iso, commit: 'abcdef1234567890' }, dias_desde_ultima_copia: 0, alertas: alertas || []
});
const agoraIso = d => new Date(Date.now() - (d || 0) * 86400000).toISOString();
const projeto = (id, nome, extra) => Object.assign({ id, nome, vitrine_publica: false, ve_seguranca: false, copia: copiaEm(agoraIso(2)) }, extra || {});
const num = (abertos, p1, andamento, concl) => ({ abertos, prioridade_1: p1, andamento, concluidos_30_dias: concl });
const cartaoNum = (page, rotulo) => page.locator('dl.fileira > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });

let pagina, est;
async function abrir(page, cenario) {
  pagina = page;
  est = await montar(page, Object.assign({ fatores: [FATOR] }, cenario));
  await page.goto(PAGINA + (cenario.hash || ''));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
}
async function entrarCompleto(page) {
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  expect(await armazenamento(pagina)).toEqual({ local: [], sessao: [], idb: [], cookies: '' });
  expect(await pagina.evaluate(async () => [(await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length])).toEqual([0, 0]);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  pagina = null;
});

// contraste WCAG entre duas cores rgb
const CONTRASTE = `
  window.__lum = c => { const v = c.map(x => x / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  window.__cr = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  window.__rgb = s => { const m = /rgba?\\(([^)]+)\\)/.exec(s); return m ? m[1].split(',').slice(0, 3).map(Number) : null; };
  window.__fundo = el => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e).backgroundColor; const m = /rgba?\\(([^)]+)\\)/.exec(s); if (m) { const p = m[1].split(',').map(Number); if (p.length < 4 || p[3] > 0) return p.slice(0, 3); } } return __rgb(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255]; };
`;

for (const tema of ['light', 'dark']) {
  test('QA v2: nome "Realbem" da logo com contraste de 3:1 sobre o fundo real, entrada e barra do topo, tema ' + tema, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM', { numeros: num(1, 0, 0, 0) })] } } });
    await page.evaluate(CONTRASTE);
    // cor do nome (letras): pixels opacos da metade direita da imagem (o símbolo fica à esquerda)
    const medir = sel => page.evaluate(async s => {
      const img = document.querySelector(s);
      await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(Math.floor(c.width * 0.35), 0, Math.ceil(c.width * 0.65), c.height).data;
      const cont = {};
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 240) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; cont[k] = (cont[k] || 0) + 1; }
      const cor = Object.entries(cont).sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
      const fundo = __fundo(img.parentElement);
      return { arquivo: img.currentSrc.split('/').pop(), cor, fundo, cr: __cr(cor, fundo) };
    }, sel);
    const entrada = await medir('.cab-marca img');
    expect(entrada.arquivo).toBe(tema === 'light' ? 'realbem-claro.png' : 'realbem-escuro.png');
    expect(entrada.cr, JSON.stringify(entrada)).toBeGreaterThanOrEqual(3);
    await entrarCompleto(page);
    await page.evaluate(CONTRASTE);
    const topo = await medir('header.top img');
    expect(topo.cr, JSON.stringify(topo)).toBeGreaterThanOrEqual(3);
  });

  test('QA v2: teclado nos cartões de projeto, foco visível com 3:1 e Enter abre o backlog, tema ' + tema, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
      projeto('rudder-pm', 'Rudder PM', { numeros: num(3, 1, 1, 2) }), projeto('aferi', 'Aferi', { numeros: num(0, 0, 0, 0) })] },
      backlog: { projeto: { id: 'aferi', nome: 'Aferi', criterios: [], caminho: 'docs/backlog.md' }, ve_seguranca: false, copia: copiaEm(agoraIso(1)), itens: [], passos: [] } } });
    await entrarCompleto(page);
    await page.evaluate(CONTRASTE);
    // os cartões de número NÃO são focáveis (não clicáveis na fase 1); os de projeto são, na ordem
    const focados = [];
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => { const a = document.activeElement; return a ? (a.closest('.fileira') ? 'NUMERO' : (a.getAttribute('href') || a.textContent.trim().slice(0, 20))) : ''; });
      focados.push(f);
      if (f === '#/projeto/aferi') break;
    }
    expect(focados).not.toContain('NUMERO');
    expect(focados.indexOf('#/projeto/rudder-pm')).toBeGreaterThanOrEqual(0);
    expect(focados.indexOf('#/projeto/rudder-pm')).toBeLessThan(focados.indexOf('#/projeto/aferi'));
    const foco = await page.evaluate(() => {
      const a = document.activeElement, s = getComputedStyle(a);
      return { estilo: s.outlineStyle, largura: parseFloat(s.outlineWidth), cr: __cr(__rgb(s.outlineColor), __fundo(a.parentElement)) };
    });
    expect(foco.estilo).toBe('solid');
    expect(foco.largura).toBeGreaterThanOrEqual(2);
    expect(foco.cr).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Aferi', level: 1 })).toBeVisible();
  });
}

test('QA v2: quem não lê segurança em nenhum projeto não vê palavra nenhuma sobre segurança na visão geral', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
    projeto('rudder-pm', 'Rudder PM', { numeros: num(4, 1, 1, 2) }), projeto('aferi', 'Aferi', { numeros: num(0, 0, 0, 0) })] } } });
  await entrarCompleto(page);
  const texto = await page.locator('main').innerText();
  expect(texto).not.toMatch(/segurança|🔒/i);
  // somas exatamente do que veio em numeros
  await expect(cartaoNum(page, 'Itens em aberto').locator('.valor')).toHaveText('4');
  await expect(cartaoNum(page, 'Concluídos em 30 dias').locator('.valor')).toHaveText('2');
});

test('QA v2: segurança num projeto só: nota aparece, selo só no cartão desse projeto', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
    projeto('rudder-pm', 'Rudder PM', { ve_seguranca: true, numeros: num(4, 2, 1, 2) }), projeto('aferi', 'Aferi', { numeros: num(1, 0, 0, 0) })] } } });
  await entrarCompleto(page);
  await expect(page.getByText('Os números incluem os itens de segurança dos projetos em que você os vê.')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Rudder PM/ })).toContainText('Você vê itens de segurança');
  await expect(page.getByRole('link', { name: /Aferi/ })).not.toContainText('segurança');
});

test('QA v2: "Concluídos em 30 dias" mostra a data de hoje menos 30 dias, e a última cópia na virada do dia', async ({ page }) => {
  // 15/12/2026 00:20 em São Paulo; cópia às 23:50 do dia 14 é "ontem"; a outra, às 00:05 de hoje, é "hoje"
  await page.clock.setFixedTime(new Date('2026-12-15T00:20:00-03:00'));
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
    projeto('a', 'Projeto A', { numeros: num(1, 0, 0, 3), copia: copiaEm('2026-12-14T23:50:00-03:00') }),
    projeto('b', 'Projeto B', { numeros: num(1, 0, 0, 0), copia: copiaEm('2026-12-15T00:05:00-03:00') })] } } });
  await entrarCompleto(page);
  await expect(cartaoNum(page, 'Concluídos em 30 dias').locator('.compl')).toHaveText('Desde 15/11/2026');
  await expect(cartaoNum(page, 'Concluídos em 30 dias').locator('.valor')).toHaveText('3');
  await expect(cartaoNum(page, 'Última cópia').locator('.valor')).toHaveText('hoje, 00:05');
  await expect(cartaoNum(page, 'Última cópia').locator('.compl')).toHaveText('A mais antiga: ontem, 23:50, Projeto A');
});

test('QA v2: fileira com 3 colunas de 600 a 1023 px e 6 a partir de 1024 px, sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('a', 'Projeto A', { numeros: num(9999, 9999, 9999, 9999) })] } } });
  await entrarCompleto(page);
  const cols = () => page.locator('dl.fileira').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  expect(await cols()).toBe(3);
  await page.setViewportSize({ width: 1024, height: 900 });
  expect(await cols()).toBe(6);
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await cols()).toBe(2);
  const l = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(l[0]).toBeLessThanOrEqual(l[1]);
  // números de 4 dígitos cabem no cartão do projeto em 360 px
  const vazou = await page.locator('dl.num-proj dd').evaluateAll(ds => ds.filter(d => d.scrollWidth > d.clientWidth + 1).length);
  expect(vazou).toBe(0);
});

test('QA v2: marcação dos cartões de número: dl com um div por cartão (dt, dd valor, dd complemento) e traço com nome para leitor de tela', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('a', 'Projeto A')] } } }); // contrato sem numeros
  await entrarCompleto(page);
  const est2 = await page.locator('dl.fileira > div').evaluateAll(ds => ds.map(d => [...d.children].map(c => c.tagName).join(',')));
  expect(est2).toHaveLength(6);
  for (const e of est2) expect(e).toMatch(/^DT,DD(,DD)?$/);
  const traco = cartaoNum(page, 'Itens em aberto').locator('.valor');
  await expect(traco).toHaveText('—sem informação');
});
