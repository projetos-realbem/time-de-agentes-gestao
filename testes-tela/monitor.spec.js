// Testes de tela do modo monitor (docs/monitor.html): página pública, sem login, que só lê a
// função pública time_agentes_api.vitrine(). Banco simulado (simulador.js); relógio controlado;
// dados fictícios (nomes de projeto inventados, nenhuma pessoa).
// Estados da seção 8.7 de painel-monitor-spec.md, os dois tamanhos de monitor, a tela estreita,
// o tema claro, e as regras de segurança: nada gravado no navegador, nada lido da sessão da
// gestão (ta-gestao), só a vitrine chamada, nenhum dado do banco como HTML, CSP sem violação.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { montar, armazenamento, catalogoVitrine, PAGINA, CHAVE } = require('./simulador');

const MONITOR = PAGINA + 'monitor.html';
const SUPA = 'https://gcdrjkqexfbuenpkvovo.supabase.co';
const DOCS = path.join(__dirname, '..', 'docs');
const T = s => new Date(s);
const MIN = 60000;

// atividade de um dia típico: 4 rodando em 3 agentes, 24 execuções em 7 agentes
const ATIV = () => ({
  agora: [{ agente: 'arquiteto', rodando: 1 }, { agente: 'dev-backend', rodando: 1 }, { agente: 'dev-frontend', rodando: 2 }],
  hoje: [{ agente: 'product-owner', execucoes: 3 }, { agente: 'arquiteto', execucoes: 2 }, { agente: 'ux-ui', execucoes: 4 },
    { agente: 'dev-backend', execucoes: 5 }, { agente: 'dev-frontend', execucoes: 7 }, { agente: 'qa-revisor', execucoes: 1 }, { agente: 'devops', execucoes: 2 }]
});
const projeto = (nome, copiaEm, numeros) => ({ id: nome.toLowerCase().replace(/[^a-z]+/g, '-'), nome, copia_em: copiaEm,
  numeros: Object.assign({ abertos: 0, prioridade_1: 0, prioridade_2: 0, prioridade_3: 0, com_prazo: 0, concluidos: 0 }, numeros || {}),
  itens: [{ grupo: 'G', titulo: 'ITEM-NAO-DEVE-APARECER', prioridade: 1, prazo: null, situacao: 'aberto' }] });

let pagina, est, extraSessao, reqs;
const semNulo = pg => pg.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t === 'null' || t === 'undefined' || t === 'NaN') r.push(n.parentElement.tagName); } return r; });

// opc: { agora (Date, relógio parado nesse instante), viewport, tema, wake ('ok' | 'recusa'), espera (texto esperado depois da 1a leitura) }
async function abrir(page, vitrine, opc) {
  opc = opc || {};
  pagina = page;
  reqs = [];
  if (opc.viewport) await page.setViewportSize(opc.viewport);
  est = await montar(page, { rpc: { vitrine } });
  if (opc.rotas) await opc.rotas(page); // depois do simulador: a rota mais nova vale primeiro
  if (opc.reduz) await page.emulateMedia({ reducedMotion: 'reduce' });
  page.on('request', r => { if (r.url().startsWith(SUPA)) reqs.push({ url: r.url(), metodo: r.method(), cab: r.headers() }); });
  // tela ligada e tela cheia simuladas (o Chrome sem janela não concede de verdade)
  await page.addInitScript(modo => {
    window.__wake = 0; window.__cheia = 0;
    if (modo !== 'nativo') {
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => {
        window.__wake++;
        return modo === 'recusa' ? Promise.reject(new DOMException('negado', 'NotAllowedError')) : Promise.resolve({ release() { return Promise.resolve(); } });
      } } });
    }
    Element.prototype.requestFullscreen = function () { window.__cheia++; return Promise.resolve(); };
  }, opc.wake || 'ok');
  if (opc.agora) {
    await page.clock.install({ time: new Date(opc.agora.getTime() - 5000) });
    await page.clock.pauseAt(opc.agora);
  }
  await page.goto(MONITOR + (opc.tema ? '?tema=' + opc.tema : ''));
  await expect(page.getByRole('heading', { name: 'Time de agentes', level: 1 })).toBeVisible();
  if (opc.espera !== false) await expect(page.locator('#situ')).not.toHaveText('Carregando...');
}
const cartao = (page, codigo) => page.locator('li.ag[data-agente="' + codigo + '"]');
const grupo = (page, rotulo) => page.locator('.grupo').filter({ has: page.getByRole('heading', { name: rotulo }) });
const total = (page, rotulo) => page.locator('.tot').filter({ has: page.locator('dt', { hasText: rotulo }) });
const vitrines = () => est.chamadas.filter(c => c.nome === 'vitrine').length;

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // nada gravado no navegador: nem localStorage, nem cookies, nem IndexedDB, nem cache; no
  // sessionStorage só o que o próprio teste pôs (a sessão simulada da gestão)
  const a = await armazenamento(pagina);
  expect(a.local).toEqual([]);
  expect(a.sessao).toEqual(extraSessao || []);
  expect(a.idb).toEqual([]);
  expect(a.cookies).toBe('');
  expect(a.caches).toBe(0);
  expect(a.sw).toBe(0);
  // nenhuma violação da política de conteúdo e nenhum erro na página
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await semNulo(pagina)).toEqual([]);
  // só a vitrine, no schema da API, com a chave publicável; nada de login
  for (const c of est.chamadas) { expect(c.nome).toBe('vitrine'); expect(c.perfil).toBe('time_agentes_api'); expect(c.args).toEqual({}); }
  for (const r of reqs) { expect(r.url).toBe(SUPA + '/rest/v1/rpc/vitrine'); expect(r.metodo).toBe('POST'); }
  // nenhum texto do item do backlog: o monitor é de números
  await expect(pagina.getByText('ITEM-NAO-DEVE-APARECER')).toHaveCount(0);
  pagina = null; extraSessao = null;
});

// Cabe na tela sem rolagem, com os dez cartões, os totais e o rodapé inteiros dentro da janela.
// opc.nomesLongos: nome de 40 caracteres e apoio de 60 terminam em "…" (não confere as duas linhas sem corte)
async function conferirLayout16x9(page, opc) {
  opc = opc || {};
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const caixa = el => el.getBoundingClientRect();
    const dentro = (r, c) => r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= c.left - 1 && r.right <= c.right + 1;
    const vp = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    const cartoes = [...document.querySelectorAll('li.ag')];
    return {
      rolaV: de.scrollHeight > innerHeight, rolaH: de.scrollWidth > innerWidth,
      n: cartoes.length,
      cartoesNaTela: cartoes.every(li => dentro(caixa(li), vp)),
      // situação e número inteiros dentro do cartão (o cartão corta o que passar)
      conteudoNoCartao: cartoes.every(li => [...li.querySelectorAll('.sit, .num')].every(x => dentro(caixa(x), caixa(li)))),
      // nome em até duas linhas (sem reticências)
      nomesInteiros: cartoes.every(li => { const nm = li.querySelector('.nm'); return Math.round(nm.scrollHeight / parseFloat(getComputedStyle(nm).lineHeight)) <= 2; }),
      totaisNaTela: [...document.querySelectorAll('.tot')].every(t => dentro(caixa(t), vp)),
      // número de total sem invadir o vizinho
      totaisInteiros: [...document.querySelectorAll('.tot .v')].every(v => v.scrollWidth <= v.clientWidth + 1),
      // nome que quebra, quebra entre palavras ou depois da barra, nunca no meio ("LGP" / "D")
      quebraNoMeio: [...document.querySelectorAll('li.ag .nm')].filter(nm => {
        const r = document.createRange(); const linhas = new Map();
        const nos = []; const w = document.createTreeWalker(nm, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) nos.push(n);
        for (const t of nos) for (let i = 0; i < t.length; i++) { r.setStart(t, i); r.setEnd(t, i + 1); const top = Math.round(r.getBoundingClientRect().top); if (!linhas.has(top)) linhas.set(top, []); linhas.get(top).push(t.data[i]); }
        const partes = [...linhas.values()].map(c => c.join(''));
        return partes.slice(0, -1).some(p => !/[\s/]$/.test(p));
      }).map(nm => nm.textContent),
      rodapeNaTela: dentro(caixa(document.getElementById('rodape')), vp),
      // faixa "Últimos 30 dias": na tela, com os cinco blocos e o conteúdo de cada um inteiro dentro dele
      faixaNaTela: dentro(caixa(document.getElementById('trinta')), vp),
      blocos: document.querySelectorAll('#trinta .bl').length,
      blocosInteiros: [...document.querySelectorAll('#trinta .bl')].every(b => [...b.querySelectorAll('dt, .v, .c')].every(x => dentro(caixa(x), caixa(b)))),
      // nenhum texto visível menor que 13 px
      menorFonte: Math.min(...[...document.querySelectorAll('#tela *')].filter(el => el.offsetParent && [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && !el.closest('.sr'))
        .map(el => parseFloat(getComputedStyle(el).fontSize))),
      numeroAgente: parseFloat(getComputedStyle(document.querySelector('li.ag .n')).fontSize)
    };
  });
  expect(m.rolaV).toBe(false);
  expect(m.rolaH).toBe(false);
  expect(m.n).toBe(10);
  expect(m.cartoesNaTela).toBe(true);
  expect(m.conteudoNoCartao).toBe(true);
  if (!opc.nomesLongos) { expect(m.nomesInteiros).toBe(true); expect(m.quebraNoMeio).toEqual([]); }
  expect(m.totaisNaTela).toBe(true);
  expect(m.totaisInteiros).toBe(true);
  expect(m.rodapeNaTela).toBe(true);
  expect(m.faixaNaTela).toBe(true);
  expect(m.blocos).toBe(5);
  expect(m.blocosInteiros).toBe(true);
  expect(m.menorFonte).toBeGreaterThanOrEqual(13);
  return m;
}

// ---------------------------------------------------------------------------------------------

test('política de conteúdo igual à da gestão, com os arquivos do monitor e sem nada em linha', async () => {
  const csp = arq => {
    const txt = fs.readFileSync(path.join(DOCS, arq), 'utf8');
    const v = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(txt)[1];
    return Object.fromEntries(v.split(';').map(s => s.trim().split(/\s+/)).map(([k, ...r]) => [k, r.join(' ')]));
  };
  const g = csp('index.html'), m = csp('monitor.html');
  const base = 'https://projetos-realbem.github.io/time-de-agentes-gestao/';
  expect(m['script-src']).toBe(base + 'config.js ' + base + 'monitor.js');
  expect(m['style-src']).toBe(base + 'monitor.css');
  expect(m['img-src']).toBe(base + 'marca/realbem-claro.png ' + base + 'marca/realbem-escuro.png');
  expect(m['connect-src']).toBe('https://gcdrjkqexfbuenpkvovo.supabase.co');
  expect(m['trusted-types']).toBe("'none'");
  for (const k of Object.keys(g)) if (!['script-src', 'style-src', 'img-src'].includes(k)) expect([k, m[k]]).toEqual([k, g[k]]);
  expect(Object.keys(m).sort()).toEqual(Object.keys(g).sort());
  const html = fs.readFileSync(path.join(DOCS, 'monitor.html'), 'utf8');
  expect(html).not.toMatch(/<style|style=|<script>|<script(?![^>]*\ssrc=)|\son[a-z]+=/i);
});

test('com dados, 1920×1080: agentes em cima, totais embaixo, nenhum projeto na vitrine', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page).toHaveTitle('Monitor · Time de agentes');
  await expect(page.locator('#data')).toHaveText('Quarta, 16/12');
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:00');
  await expect(page.locator('#situ-anuncio')).toHaveText('Dados em dia.');
  // tema escuro padrão, com a logo para fundo escuro
  await expect(page.locator('html')).not.toHaveClass(/claro/);
  await expect(page.getByRole('img', { name: 'Realbem' })).toHaveAttribute('src', 'marca/realbem-escuro.png');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 17, 20)');

  // os dez na ordem do fluxo
  const ordem = await page.locator('li.ag').evaluateAll(l => l.map(x => x.getAttribute('data-agente')));
  expect(ordem).toEqual(['product-owner', 'cientista-de-dados', 'go-to-market', 'arquiteto', 'ux-ui', 'dev-backend', 'dev-frontend', 'qa-revisor', 'seguranca-lgpd', 'devops']);
  await expect(page.getByRole('list')).toHaveAttribute('class', 'grade');
  await expect(cartao(page, 'dev-frontend')).toHaveAttribute('aria-label', 'Dev Frontend: rodando agora, 2 execuções ao mesmo tempo, 7 execuções hoje.');
  await expect(cartao(page, 'dev-frontend')).toHaveClass(/\brun\b/);
  await expect(cartao(page, 'dev-frontend').locator('.sit')).toHaveText('●RODANDO · 2');
  await expect(cartao(page, 'arquiteto')).toHaveAttribute('aria-label', 'Arquiteto: rodando agora, 2 execuções hoje.');
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('●RODANDO');
  await expect(cartao(page, 'product-owner')).toHaveAttribute('aria-label', 'Product Owner: parado, 3 execuções hoje.');
  await expect(cartao(page, 'product-owner').locator('.sit')).toHaveText('Parado');
  await expect(cartao(page, 'product-owner').locator('.num')).toHaveText('3hoje');
  await expect(cartao(page, 'qa-revisor')).toHaveAttribute('aria-label', 'QA: parado, 1 execução hoje.');
  await expect(cartao(page, 'seguranca-lgpd')).toHaveClass(/\bzero\b/);
  await expect(cartao(page, 'seguranca-lgpd').locator('.num')).toHaveText('0hoje');
  // nenhuma faixa sobre a grade; linha de apoio visível
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await expect(cartao(page, 'ux-ui').getByText('Desenha as telas e o visual')).toBeVisible();

  // totais: só "Hoje", na largura toda
  await expect(page.getByRole('heading', { name: 'Hoje · Quarta, 16/12' })).toBeVisible();
  await expect(page.locator('#totais')).toHaveClass(/\bum\b/);
  // sem o cartão "Rodando agora" (o cartão do agente já acende)
  await expect(total(page, 'Rodando agora')).toHaveCount(0);
  await expect(page.locator('#totais .tot')).toHaveCount(2);
  await expect(total(page, 'Execuções hoje').locator('dd')).toHaveText('24desde 0h, de todos os agentes');
  await expect(total(page, 'Agentes usados hoje').locator('dd')).toHaveText('7 de 10dos agentes desta tela');
  await expect(page.getByRole('heading', { name: /^Backlog/ })).toHaveCount(0);
  await expect(page.locator('#rodape')).toContainText('Backlog: nenhum projeto na vitrine pública.');
  await expect(page.locator('#rodape')).toContainText('Só números, sem nomes de pessoas.');
  await expect(page.locator('#rodape')).not.toContainText('agente que não está no catálogo');
  await expect(page.locator('#rodape')).toContainText('Squad humana: estimativa, duração × fator de cada papel.');
  // sem número no canto do cartão
  await expect(page.locator('li.ag .ord')).toHaveCount(0);
  await expect(cartao(page, 'product-owner').locator('.nome')).toHaveText('Product Owner');

  // um só elemento com foco: o botão "Tela cheia"
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Tela cheia' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Tela cheia' })).not.toBeFocused();
  await page.getByRole('button', { name: 'Tela cheia' }).click();
  expect(await page.evaluate(() => window.__cheia)).toBe(1);

  const m = await conferirLayout16x9(page);
  expect(Math.round(m.numeroAgente)).toBe(76); // 7u com 1u = 10,8 px
  // a chave publicável vai no apikey; o pedido não leva cookie
  expect(reqs.length).toBeGreaterThan(0);
  const cfg = fs.readFileSync(path.join(DOCS, 'config.js'), 'utf8');
  const chave = /chave: '([^']+)'/.exec(cfg)[1];
  for (const r of reqs) {
    expect(r.cab['apikey']).toBe(chave);
    expect(r.cab['content-profile']).toBe('time_agentes_api');
    expect(r.cab['cookie']).toBeUndefined();
  }
});

test('com projetos na vitrine, 1366×768, tema claro: "Hoje" e "Backlog" lado a lado, nomes do banco como texto', async ({ page }) => {
  const agora = T('2026-12-16T14:32:00-03:00');
  const nomeHtml = '<img src=x onerror="window.__xss=1">Projeto Alfa';
  await abrir(page, { projetos: [projeto(nomeHtml, '2026-12-16T12:12:00Z', { abertos: 41, prioridade_1: 6, concluidos: 132 })], atividade: ATIV() },
    { agora, viewport: { width: 1366, height: 768 }, tema: 'claro' });
  await expect(page.locator('html')).toHaveClass(/\bclaro\b/);
  await expect(page.getByRole('img', { name: 'Realbem' })).toHaveAttribute('src', 'marca/realbem-claro.png');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(243, 245, 248)');
  await expect(page.getByRole('heading', { name: 'Backlog · ' + nomeHtml })).toBeVisible();
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('img').count()).toBe(1);
  await expect(page.locator('#totais')).not.toHaveClass(/\bum\b/);
  const bl = grupo(page, /^Backlog/);
  await expect(bl.locator('.tot').nth(0)).toHaveText('Abertos41aberto, andamento ou aguardando');
  await expect(bl.locator('.tot').nth(1)).toHaveText('Prioridade 16dos abertos');
  await expect(bl.locator('.tot').nth(2)).toHaveText('Concluídos132no total');
  await expect(bl.locator('.copia')).toHaveText('Cópia do backlog: hoje, 09:12');
  await expect(page.locator('#rodape')).not.toContainText('nenhum projeto na vitrine');
  const m = await conferirLayout16x9(page);
  expect(Math.round(m.numeroAgente)).toBe(54); // 7u com 1u = 7,68 px
});

test('backlog de vários projetos: soma só os que têm cópia, avisa cópia antiga e projeto sem cópia', async ({ page }) => {
  await abrir(page, { atividade: ATIV(), projetos: [
    projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 41, prioridade_1: 6, concluidos: 132 }),
    projeto('Projeto Beta', '2026-12-07T12:00:00Z', { abertos: 7, prioridade_1: 1, concluidos: 31 }),
    projeto('Projeto Gama', null, { abertos: 99, prioridade_1: 99, concluidos: 99 })
  ] }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  const bl = grupo(page, 'Backlog · 3 projetos');
  await expect(bl).toBeVisible();
  await expect(bl).toHaveAttribute('aria-label', 'Backlog: Projeto Alfa, Projeto Beta, Projeto Gama');
  await expect(total(page, 'Abertos').locator('.v')).toHaveText('48');
  await expect(total(page, 'Prioridade 1').locator('.v')).toHaveText('7');
  await expect(total(page, 'Concluídos').locator('.v')).toHaveText('163');
  await expect(bl.locator('.copia')).toHaveText('⚠ Cópia de 07/12: os números podem estar desatualizados. · Projeto Alfa, Projeto Beta e mais 1 · Projeto Gama: sem cópia ainda');

});

test('backlog com dois projetos sem cópia: "—" e "Nenhuma cópia do backlog recebida ainda."', async ({ page }) => {
  await abrir(page, { atividade: ATIV(), projetos: [projeto('Projeto Alfa', null), projeto('Projeto Beta', null)] },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  const bl = grupo(page, 'Backlog · Projeto Alfa e Projeto Beta');
  await expect(bl.locator('.v')).toHaveText(['—', '—', '—']);
  await expect(bl.locator('.copia')).toHaveText('Nenhuma cópia do backlog recebida ainda.');
});

test('nenhum agente rodando e nada hoje: os dez "Parado", "0 hoje" e totais zerados', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: { agora: [], hoje: [] } }, { agora: T('2026-12-16T08:00:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('Parado'));
  await expect(page.locator('li.ag .num')).toHaveText(Array(10).fill('0hoje'));
  await expect(page.locator('li.ag.run')).toHaveCount(0);
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('0');
  await expect(total(page, 'Agentes usados hoje').locator('dd')).toHaveText('0 de 10Nenhum ainda');
  await conferirLayout16x9(page);
});

test('atividade desligada, sem projeto: faixa ℹ, cartões com "—" e "Nada publicado na vitrine agora."', async ({ page }) => {
  await abrir(page, { projetos: [] }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('#faixa-agentes')).toHaveText('ℹA atividade dos agentes não está publicada agora. Os cartões voltam a mostrar quem está rodando assim que a publicação for ligada.');
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('—'));
  await expect(page.locator('li.ag .n')).toHaveText(Array(10).fill('—'));
  await expect(cartao(page, 'devops')).toHaveAttribute('aria-label', 'DevOps: sem dados.');
  // com faixa, a linha de apoio some (o que importa de longe não encolhe)
  await expect(cartao(page, 'ux-ui').locator('.apoio')).toBeHidden();
  await expect(page.locator('#totais')).toHaveText('Nada publicado na vitrine agora.');
  await expect(page.getByRole('heading', { name: /^Hoje/ })).toHaveCount(0);
  await expect(page.locator('#rodape')).not.toContainText('Backlog:');
  await conferirLayout16x9(page);
});

test('atividade desligada, com projeto: "Backlog" na largura toda e a atividade volta sozinha quando ligam', async ({ page }) => {
  let ligada = false;
  await abrir(page, () => Object.assign({ projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 5, prioridade_1: 2, concluidos: 9 })] }, ligada ? { atividade: ATIV() } : {}),
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('#faixa-agentes')).toContainText('A atividade dos agentes não está publicada agora.');
  await expect(page.getByRole('heading', { name: 'Backlog · Projeto Alfa' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Hoje/ })).toHaveCount(0);
  await expect(page.locator('#totais')).toHaveClass(/\bum\b/);
  ligada = true;
  await page.clock.runFor(30000);
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('●RODANDO');
  await expect(page.getByRole('heading', { name: 'Hoje · Quarta, 16/12' })).toBeVisible();
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:30');
});

test('ciclo: nova leitura 30 s depois do fim da anterior e troca dos dados no lugar', async ({ page }) => {
  let rodandoUx = false;
  await abrir(page, () => { const a = ATIV(); if (rodandoUx) a.agora.push({ agente: 'ux-ui', rodando: 1 }); return { projetos: [], atividade: a }; },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(vitrines()).toBe(1);
  const antes = await cartao(page, 'ux-ui').elementHandle();
  rodandoUx = true;
  await page.clock.runFor(29000);
  await page.waitForTimeout(150);
  expect(vitrines()).toBe(1);
  await page.clock.runFor(1000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:30');
  expect(vitrines()).toBe(2);
  await expect(cartao(page, 'ux-ui')).toHaveClass(/\brun\b/);
  // o mesmo elemento: o cartão muda de classe (transição única), não é recriado
  expect(await antes.evaluate(el => el.isConnected && el.classList.contains('run'))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('li.ag')).transitionDuration)).toMatch(/0\.4s/);
  // o anúncio para leitor de tela não muda a cada leitura
  await expect(page.locator('#situ-anuncio')).toHaveText('Dados em dia.');
});

test('rede caída: nada muda com uma falha, selo aos 2 min, dados antigos aos 5 min, volta sozinho quando a rede volta', async ({ page }) => {
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 503, body: { message: 'indisponivel' } } : { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 3 })], atividade: ATIV() }),
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  falhar = true;
  // uma falha isolada não acende alarme
  await page.clock.runFor(30000);
  await expect.poll(vitrines).toBe(2);
  await page.waitForTimeout(200);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:00');
  await expect(page.locator('.selo-aviso')).toHaveCount(0);

  // 2 min sem leitura boa: só o selo no cabeçalho
  await page.clock.runFor(90000);
  await expect(page.locator('#situ')).toHaveText('⚠ Sem conexão desde 14:32 · tentando a cada 30 s');
  await expect(page.locator('#situ-anuncio')).toHaveText('Sem conexão desde 14:32.');
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('●RODANDO');
  await conferirLayout16x9(page);

  // 5 min: dados marcados como antigos
  await page.clock.runFor(3 * MIN);
  await expect(page.locator('#faixa-agentes')).toHaveText('⚠Dados de 14:32. Podem não ser os de agora.');
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('◌RODAVA ÀS 14:32');
  await expect(cartao(page, 'arquiteto')).toHaveClass(/\bantigo\b/);
  await expect(cartao(page, 'arquiteto')).not.toHaveClass(/\brun\b/);
  await expect(cartao(page, 'arquiteto')).toHaveAttribute('aria-label', 'Arquiteto: rodava às 14:32, 2 execuções hoje até 14:32.');
  await expect(cartao(page, 'product-owner').locator('.sit')).toHaveText('Parado');
  await expect(page.getByRole('heading', { name: 'Hoje · Quarta, 16/12 · dados de 14:32' })).toBeVisible();
  await expect(page.locator('#totais')).toHaveClass(/\bantigo\b/);
  await expect(page.getByRole('heading', { name: 'Backlog · Projeto Alfa' })).toBeVisible();
  await expect(page.locator('#situ')).toHaveText('⚠ Sem conexão desde 14:32 · tentando a cada 30 s');
  await conferirLayout16x9(page);

  // a rede volta: leitura na hora, sem esperar o ciclo
  falhar = false;
  const n = vitrines();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(vitrines).toBeGreaterThan(n);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:37:00');
  await expect(page.locator('#situ-anuncio')).toHaveText('Dados em dia.');
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('●RODANDO');
  await expect(total(page, 'Execuções hoje')).toBeVisible();
});

test('erro na primeira carga (sem rede): "Ainda sem dados", faixa ✕ e nova tentativa a cada 30 s', async ({ page }) => {
  let falhar = true;
  const rotas = pg => pg.route(SUPA + '/rest/v1/rpc/vitrine', route => (falhar && route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()));
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 }, rotas });
  await expect(page.locator('#situ')).toHaveText('Ainda sem dados');
  await expect(page.locator('#faixa-agentes')).toHaveText('✕Não foi possível ler os dados do painel. Tentando de novo a cada 30 s. Se continuar, confira a internet deste computador.');
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('—'));
  await expect(page.locator('#totais')).toBeEmpty();
  falhar = false;
  await page.clock.runFor(30000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:30');
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await expect(cartao(page, 'dev-frontend').locator('.sit')).toHaveText('●RODANDO · 2');
});

test('carregando e limite de 10 s por leitura: sem resposta, vira erro', async ({ page }) => {
  let primeira = true;
  await abrir(page, () => { if (primeira) { primeira = false; return new Promise(() => {}); } return { projetos: [], atividade: ATIV() }; },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 }, espera: false });
  await expect(page.locator('#situ')).toHaveText('Carregando...');
  await expect(page.locator('#data')).toHaveText('Quarta, 16/12');
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('—'));
  await expect(page.locator('#totais')).toBeEmpty();
  await page.clock.runFor(9000);
  await page.waitForTimeout(150);
  await expect(page.locator('#situ')).toHaveText('Carregando...');
  await page.clock.runFor(1000);
  await expect(page.locator('#situ')).toHaveText('Ainda sem dados');
  // próxima leitura 30 s depois do fim da que estourou o limite
  await page.clock.runFor(30000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:40');
});

test('meia-noite: a data só muda com os dados novos e há leitura extra às 0h00min30s', async ({ page }) => {
  let quarta = false;
  await abrir(page, () => (quarta ? { projetos: [], atividade: { agora: [{ agente: 'dev-backend', rodando: 1 }], hoje: [] } } : { projetos: [], atividade: ATIV() }),
    { agora: T('2026-12-16T23:59:55-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.getByRole('heading', { name: 'Hoje · Quarta, 16/12' })).toBeVisible();
  quarta = true;
  // passou da meia-noite, mas ainda sem leitura: continua terça, com os números de terça
  await page.clock.runFor(29000);
  await page.waitForTimeout(150);
  expect(vitrines()).toBe(1);
  await expect(page.locator('#data')).toHaveText('Quarta, 16/12');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('24');
  // leitura do ciclo às 0h00min25s: data nova junto com os números zerados
  await page.clock.runFor(1000);
  await expect(page.locator('#data')).toHaveText('Quinta, 17/12');
  await expect(page.getByRole('heading', { name: 'Hoje · Quinta, 17/12' })).toBeVisible();
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('0');
  // começou antes da meia-noite e segue rodando: "RODANDO" com "0 hoje"
  await expect(cartao(page, 'dev-backend').locator('.sit')).toHaveText('●RODANDO');
  await expect(cartao(page, 'dev-backend').locator('.num')).toHaveText('0hoje');
  // leitura extra às 0h00min30s, fora do ciclo (o ciclo seria às 0h00min55s)
  const n = vitrines();
  await page.clock.runFor(5000);
  await expect.poll(vitrines).toBe(n + 1);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 00:00:30');
});

test('dado antigo atravessando a meia-noite: "sem dados de hoje" e números com "—"', async ({ page }) => {
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 500, body: {} } : { projetos: [], atividade: ATIV() }),
    { agora: T('2026-12-16T23:41:00-03:00'), viewport: { width: 1920, height: 1080 } });
  falhar = true;
  await page.clock.runFor(20 * MIN);
  await expect(page.getByRole('heading', { name: 'Hoje · sem dados de hoje (último: quarta, 16/12, 23:41)' })).toBeVisible();
  await expect(page.locator('#data')).toHaveText('Quinta, 17/12');
  await expect(page.locator('li.ag .n')).toHaveText(Array(10).fill('—'));
  await expect(cartao(page, 'arquiteto').locator('.sit')).toHaveText('◌RODAVA ÀS 23:41');
  await expect(cartao(page, 'arquiteto')).toHaveAttribute('aria-label', 'Arquiteto: rodava às 23:41, sem dados de hoje.');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('—');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('—');
});

test('agente fora do catálogo (pendente ou desativado): só a soma em "outros", sem cartão; entra nos totais e o rodapé avisa', async ({ page }) => {
  const a = Object.assign(ATIV(), { outros: { rodando: 1, execucoes: 2 } });
  // código que não está no catálogo, se vier em agora ou hoje, é ignorado (contrato, 3.8)
  a.hoje.push({ agente: 'tradutor', execucoes: 50 });
  a.agora.push({ agente: 'tradutor', rodando: 1 });
  await abrir(page, { projetos: [], atividade: a }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('li.ag')).toHaveCount(10);
  await expect(page.locator('li.ag[data-agente="tradutor"]')).toHaveCount(0);
  await expect(page.getByText('tradutor')).toHaveCount(0);
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('26');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('7 de 10');
  await expect(page.locator('#rodape')).toContainText('Os totais incluem 2 execuções de agente que não está no catálogo.');
  await expect(page.locator('#rodape')).not.toContainText('nesta tela');
});

test('nada gravado no navegador e a sessão da gestão (ta-gestao) nunca é lida', async ({ page }) => {
  // uma sessão da gestão já aberta nesta aba (simulada) e espiões em todo armazenamento
  await page.addInitScript(chave => {
    sessionStorage.setItem(chave, '{"access_token":"sessao-de-teste"}');
    window.__acessos = [];
    const anota = s => window.__acessos.push(s);
    for (const nome of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
      const orig = Storage.prototype[nome];
      Storage.prototype[nome] = function (...a) { anota(nome + ':' + a[0]); return orig.apply(this, a); };
    }
    for (const nome of ['localStorage', 'sessionStorage']) {
      const d = Object.getOwnPropertyDescriptor(window, nome) || Object.getOwnPropertyDescriptor(Window.prototype, nome);
      Object.defineProperty(window, nome, { configurable: true, get() { anota(nome); return d.get.call(window); } });
    }
    const dc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    Object.defineProperty(document, 'cookie', { configurable: true, get() { anota('cookie:ler'); return dc.get.call(document); }, set(v) { anota('cookie:gravar'); dc.set.call(document, v); } });
    const abre = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...a) => { anota('indexedDB:' + a[0]); return abre(...a); };
    if (window.caches) { const ca = caches.open.bind(caches); caches.open = (...a) => { anota('caches:' + a[0]); return ca(...a); }; }
  }, CHAVE);
  extraSessao = [CHAVE];
  await abrir(page, { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z')], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00') });
  // passa por um ciclo, uma volta de visibilidade e a rede voltando
  await page.clock.runFor(30000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:32:30');
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); });
  await expect.poll(vitrines).toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(() => window.__acessos)).toEqual([]);
  expect(await page.evaluate(k => sessionStorage.getItem(k), CHAVE)).toBe('{"access_token":"sessao-de-teste"}');
  // e o pedido à vitrine não leva a sessão da gestão
  for (const r of reqs) expect(r.cab['authorization'] || '').not.toContain('sessao-de-teste');
});

test('tela ligada: pede o wakeLock ao abrir e de novo quando a aba volta a ficar visível, com leitura extra', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect.poll(() => page.evaluate(() => window.__wake)).toBe(1);
  const n = vitrines();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(() => window.__wake)).toBe(2);
  await expect.poll(vitrines).toBe(n + 1);
  await expect(page.locator('#rodape')).not.toContainText('pode deixar a tela apagar');
});

test('tela ligada recusada pelo navegador: o rodapé avisa, sem erro na tela', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 }, wake: 'recusa' });
  await expect(page.locator('#rodape')).toContainText('Este navegador pode deixar a tela apagar: ajuste a energia do computador.');
  await expect(page.locator('#faixa-agentes')).toBeEmpty();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(() => window.__wake)).toBe(2);
  await expect(page.locator('#rodape').getByText('pode deixar a tela apagar')).toHaveCount(1);
});

test('ponteiro do mouse some depois de 3 s parado e volta ao mexer', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await page.mouse.move(500, 500);
  await expect(page.locator('body')).not.toHaveClass(/sem-cursor/);
  await page.clock.runFor(2900);
  await expect(page.locator('body')).not.toHaveClass(/sem-cursor/);
  await page.clock.runFor(200);
  await expect(page.locator('body')).toHaveClass(/sem-cursor/);
  await page.mouse.move(600, 600);
  await expect(page.locator('body')).not.toHaveClass(/sem-cursor/);
});

test('recarga diária às 4h, só com a última leitura boa', async ({ page }) => {
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 503, body: {} } : { projetos: [], atividade: ATIV() }),
    { agora: T('2026-12-17T03:59:00-03:00'), viewport: { width: 1920, height: 1080 } });
  let cargas = 0;
  page.on('load', () => { cargas++; });
  // a última leitura falhou: não recarrega às 4h
  falhar = true;
  await page.clock.runFor(30000);
  await expect.poll(vitrines).toBe(2);
  await page.waitForTimeout(150);
  await page.clock.runFor(31000);
  await page.waitForTimeout(500);
  expect(cargas).toBe(0);
  // a rede volta: recarrega logo depois da primeira leitura boa
  falhar = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => cargas).toBe(1);
  await expect(page.locator('#situ')).toHaveText(/^Atualizado às 04:00:01$/);
});

test('recarga diária às 4h com a leitura em dia', async ({ page }) => {
  await abrir(page, { projetos: [], atividade: ATIV() }, { agora: T('2026-12-17T03:59:50-03:00'), viewport: { width: 1920, height: 1080 } });
  let cargas = 0;
  page.on('load', () => { cargas++; });
  await page.clock.runFor(9000);
  await page.waitForTimeout(300);
  expect(cargas).toBe(0);
  await page.clock.runFor(1000);
  await expect.poll(() => cargas).toBe(1);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 04:00:00');
});

test('tela estreita ou em pé: página com rolagem, duas colunas (uma no celular), sem "Tela cheia" e sem rolagem horizontal', async ({ page }) => {
  await abrir(page, { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 3 })], atividade: ATIV() },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 768, height: 1024 } });
  await expect(page.getByRole('button', { name: 'Tela cheia' })).toBeHidden();
  await expect(page.locator('li.ag')).toHaveCount(10);
  const m = await page.evaluate(() => {
    const cs = [...document.querySelectorAll('li.ag')].map(li => li.getBoundingClientRect());
    return { rolaH: document.documentElement.scrollWidth > innerWidth, colunas: new Set(cs.map(r => Math.round(r.left))).size,
      alturaMin: Math.min(...cs.map(r => r.height)) };
  });
  expect(m.rolaH).toBe(false);
  expect(m.colunas).toBe(2);
  expect(m.alturaMin).toBeGreaterThanOrEqual(56);
  await expect(page.getByRole('heading', { name: 'Backlog · Projeto Alfa' })).toBeVisible();
  // a faixa de 30 dias vira um bloco depois dos totais, com o título "Últimos 30 dias" e duas colunas
  const fx = await page.evaluate(() => {
    const t = document.getElementById('trinta'), tot = document.getElementById('totais');
    return { depois: t.getBoundingClientRect().top >= tot.getBoundingClientRect().bottom, colunas: new Set([...t.querySelectorAll('.bl')].map(b => Math.round(b.getBoundingClientRect().left))).size };
  });
  expect(fx).toEqual({ depois: true, colunas: 2 });
  await expect(page.locator('#trinta .per')).toHaveText('Últimos 30 dias');
  // celular (abaixo de 480 px): uma coluna, ainda sem rolagem horizontal
  await page.setViewportSize({ width: 360, height: 740 });
  const cel = await page.evaluate(() => ({ colunas: new Set([...document.querySelectorAll('li.ag')].map(li => Math.round(li.getBoundingClientRect().left))).size,
    rolaH: document.documentElement.scrollWidth > innerWidth }));
  expect(cel).toEqual({ colunas: 1, rolaH: false });
  await expect(page.getByRole('button', { name: 'Tela cheia' })).toBeHidden();
});


// ---------------------------------------------------------------------------------------------
// Catálogo vindo da vitrine, faixa "Últimos 30 dias" e as 10 posições fixas
// (docs/design/monitor-horas: proposta v4, Opção A; contrato v2, seção 3.8)
// ---------------------------------------------------------------------------------------------
const CAT10 = catalogoVitrine();
// cinco agentes fictícios a mais: 15 no catálogo
const CAT15 = CAT10.concat([['redator-tecnico', 'Redator técnico', 'Manuais e notas de versão'], ['suporte', 'Suporte', 'Atende os chamados'],
  ['conformidade-fiscal', 'Analista de conformidade fiscal', 'Confere tributos e obrigações'], ['juridico', 'Jurídico', 'Revisa contratos'],
  ['treinamento', 'Treinamento', 'Material de capacitação']].map(([codigo, nome, apoio]) => ({ codigo, nome, apoio })));
const C15 = CAT15.map(a => a.codigo);
const P30 = o => Object.assign({ execucoes: 102, ok: 95, falhou: 0, interrompido: 1, sem_sinal: 4, duracao_seg: 49080, com_duracao: 96, estimativa_seg: 1882800, sem_fator: true }, o || {});
const posicoes = page => page.locator('li.ag:not([hidden])').evaluateAll(l => l.map(x => x.getAttribute('data-agente')));
const blocos = page => page.locator('#trinta .bl').evaluateAll(l => l.map(b => [b.querySelector('dt').textContent, b.querySelector('.v').textContent, b.querySelector('.c').textContent]));
const vazio15 = o => ({ projetos: [], catalogo: CAT15, atividade: Object.assign({ agora: [], hoje: [], outros: { rodando: 0, execucoes: 0 }, periodo_30d: P30() }, o || {}) });
const rodando = cods => cods.map(c => ({ agente: c, rodando: 1 }));
const deHoje = (cods, n) => cods.map(c => ({ agente: c, execucoes: n || 1 }));
const compl = page => total(page, 'Agentes usados hoje').locator('.c');

test('resposta sem catalogo (ou com catalogo que não é lista): estado de erro, sem lista de reserva', async ({ page }) => {
  let resp = { projetos: [], catalogo: undefined, atividade: ATIV() };
  await abrir(page, () => resp, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('#situ')).toHaveText('Ainda sem dados');
  await expect(page.locator('#faixa-agentes')).toContainText('Não foi possível ler os dados do painel.');
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('—'));
  await expect(page.locator('li.ag[data-agente]')).toHaveCount(0);
  await expect(page.locator('li.ag .nm')).toHaveText(Array(10).fill(''));
  await expect(page.locator('#trinta .c')).toHaveText(Array(5).fill('sem dados'));
  resp = { projetos: [], catalogo: 'product-owner', atividade: ATIV() };
  await page.clock.runFor(30000);
  await page.waitForTimeout(150);
  await expect(page.locator('#situ')).toHaveText('Ainda sem dados');
  // a primeira leitura boa monta as posições pelo catálogo
  resp = { projetos: [], catalogo: CAT10, atividade: ATIV() };
  await page.clock.runFor(30000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:33:00');
  expect(await posicoes(page)).toEqual(CAT10.map(a => a.codigo));
});

test('catálogo com item fora do formato e código desconhecido em agora/hoje/ordem_30d: ignorados', async ({ page }) => {
  const cat = [{ codigo: 'Arquiteto', nome: 'Maiúscula' }, { codigo: 'time-de-produto:qa', nome: 'Prefixo' }, { codigo: 'ux-ui', nome: 7 }, { codigo: 'devops', nome: 'DevOps', apoio: 'Esteira' },
    { codigo: 'devops', nome: 'Repetido' }, { codigo: 'qa-revisor', nome: 'QA' }];
  await abrir(page, { projetos: [], catalogo: cat, atividade: { agora: rodando(['zz-de-fora']), hoje: deHoje(['zz-de-fora', 'qa-revisor'], 3), outros: { rodando: 0, execucoes: 0 }, ordem_30d: ['zz-de-fora', 'qa-revisor', 'devops'] } },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await posicoes(page)).toEqual(['devops', 'qa-revisor']);
  await expect(page.locator('li.ag')).toHaveCount(10);
  await expect(cartao(page, 'devops').locator('.nm')).toHaveText('DevOps');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('3');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('1 de 2');
  await expect(page.getByText('zz-de-fora')).toHaveCount(0);
  await expect(page.getByText('Maiúscula')).toHaveCount(0);
});

test('atividade desligada com catálogo: cartões com os nomes do catálogo e "—", faixa de 30 dias "sem dados"', async ({ page }) => {
  await abrir(page, { projetos: [], catalogo: CAT15 }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await posicoes(page)).toEqual(C15.slice(0, 10));
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('—'));
  await expect(cartao(page, 'devops')).toHaveAttribute('aria-label', 'DevOps: sem dados.');
  expect(await blocos(page)).toEqual(['Execuções', 'Concluídas', 'Não concluídas', 'Horas de trabalho dos agentes', 'Horas de uma squad humana'].map(r => [r, '—', 'sem dados']));
  await expect(page.locator('#trinta')).toHaveAttribute('aria-label', 'Últimos 30 dias');
  await expect(page.locator('#trinta .per')).toHaveText('Últimos 30 dias');
  await expect(page.getByText(/rodando fora da tela/)).toHaveCount(0);
  await conferirLayout16x9(page);
});

test('faixa "Últimos 30 dias", normal: cinco blocos com os textos aprovados, horas por extenso para o leitor de tela', async ({ page }) => {
  await abrir(page, { projetos: [], catalogo: CAT10, atividade: Object.assign(ATIV(), { periodo_30d: P30() }) }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await blocos(page)).toEqual([
    ['Execuções', '102', 'de todos os agentes'],
    ['Concluídas', '95', '95% das que terminaram'],
    ['Não concluídas', '5', 'Falhou 0 · Interrompidas 1 · Sem sinal 4'],
    ['Horas de trabalho dos agentes', '13 h 38 min', 'Média de 8 min por execução'],
    ['Horas de uma squad humana', '523 h', 'Estimativa · exclui papéis sem fator']]);
  const sr = page.locator('#trinta .bl .sr');
  await expect(sr).toHaveText(['13 horas e 38 minutos, média de 8 minutos por execução', '523 horas, estimativa, exclui papéis sem fator']);
  await expect(page.locator('#trinta .bl').nth(3).locator('.v')).toHaveAttribute('aria-hidden', 'true');
  // terceiro nível da tela: menor que o número do cartão e o dos totais
  const tam = await page.evaluate(() => ['#trinta .v', 'li.ag .n', '.tot .v'].map(q => parseFloat(getComputedStyle(document.querySelector(q)).fontSize)));
  expect(tam[0]).toBeLessThan(tam[1]);
  expect(tam[0]).toBeLessThan(tam[2]);
  await conferirLayout16x9(page);
});

test('faixa: sem papel sem fator, só "Estimativa"; menos de 10 terminadas sem percentual', async ({ page }) => {
  let p = P30({ sem_fator: false });
  await abrir(page, () => ({ projetos: [], catalogo: CAT10, atividade: Object.assign(ATIV(), { periodo_30d: p }) }), { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('#trinta .bl').nth(4).locator('.c')).toHaveText('Estimativa');
  p = { execucoes: 7, ok: 6, falhou: 0, interrompido: 0, sem_sinal: 0, duracao_seg: 3120, com_duracao: 6, estimativa_seg: 112800, sem_fator: false };
  await page.clock.runFor(30000);
  await expect(page.locator('#trinta .bl').nth(1).locator('.c')).toHaveText('Das 6 que terminaram');
  expect(await blocos(page)).toEqual([['Execuções', '7', 'de todos os agentes'], ['Concluídas', '6', 'Das 6 que terminaram'], ['Não concluídas', '0', 'Nenhuma'],
    ['Horas de trabalho dos agentes', '52 min', 'Média de 8 min por execução'], ['Horas de uma squad humana', '31 h 20 min', 'Estimativa']]);
  await expect(page.locator('#trinta .bl').nth(2).locator('.v')).toHaveClass(/\bzero\b/);
});

test('faixa: horas null com execuções no período (menos de 10 concluídas): "—" com "Aparece após 10 concluídas", em 1920 e 1366', async ({ page }) => {
  // exemplo do PO: 12 terminadas, 8 concluídas e 4 sem sinal; o servidor manda as horas vazias
  const p = { execucoes: 12, ok: 8, falhou: 0, interrompido: 0, sem_sinal: 4, duracao_seg: null, com_duracao: 8, estimativa_seg: null, sem_fator: false };
  await abrir(page, { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 3 })], catalogo: CAT15, atividade: Object.assign(ATIV(), { periodo_30d: p }) },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await blocos(page)).toEqual([['Execuções', '12', 'de todos os agentes'], ['Concluídas', '8', '67% das que terminaram'],
    ['Não concluídas', '4', 'Falhou 0 · Interrompidas 0 · Sem sinal 4'],
    ['Horas de trabalho dos agentes', '—', 'Aparece após 10 concluídas'], ['Horas de uma squad humana', '—', 'Estimativa · após 10 concluídas']]);
  await expect(page.locator('#trinta .bl').nth(3).locator('.v')).toHaveClass(/\bsem\b/);
  await expect(page.locator('#trinta .bl').nth(3).locator('.sr')).toHaveText('aparecem após 10 execuções concluídas');
  await expect(page.getByText('exclui papéis sem fator')).toHaveCount(0);
  await conferirLayout16x9(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await conferirLayout16x9(page);
});

test('faixa: zero no período (mesmo com as horas null), sem a chave e com tipo errado ("sem dados")', async ({ page }) => {
  let p = { execucoes: 0, ok: 0, falhou: 0, interrompido: 0, sem_sinal: 0, duracao_seg: null, com_duracao: 0, estimativa_seg: null, sem_fator: false };
  await abrir(page, () => ({ projetos: [], catalogo: CAT10, atividade: Object.assign(ATIV(), p === 'sem' ? {} : { periodo_30d: p }) }),
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await blocos(page)).toEqual([['Execuções', '0', 'Nenhuma no período'], ['Concluídas', '0', '—'], ['Não concluídas', '0', 'Nenhuma'],
    ['Horas de trabalho dos agentes', '0 min', '—'], ['Horas de uma squad humana', '0 min', 'Estimativa']]);
  await expect(page.locator('#trinta .v.zero')).toHaveCount(5);
  p = 'sem';
  await page.clock.runFor(30000);
  await expect(page.locator('#trinta .c')).toHaveText(Array(5).fill('sem dados'));
  // o resto da tela funciona
  await expect(cartao(page, 'dev-frontend').locator('.sit')).toHaveText('●RODANDO · 2');
  p = { execucoes: '102', ok: 95 };
  await page.clock.runFor(30000);
  await expect(page.locator('#situ')).toHaveText('Atualizado às 14:33:00');
  await expect(page.locator('#trinta .c')).toHaveText(Array(5).fill('sem dados'));
});

test('faixa com dado antigo (5 min sem leitura): últimos números apagados e rótulo "30 dias / até HH:MM"', async ({ page }) => {
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 503, body: {} } : { projetos: [], catalogo: CAT10, atividade: Object.assign(ATIV(), { periodo_30d: P30() }) }),
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  falhar = true;
  await page.clock.runFor(5 * MIN);
  await expect(page.locator('#trinta .per')).toHaveText('30 dias até 14:32');
  await expect(page.locator('#trinta')).toHaveClass(/\bantigo\b/);
  await expect(page.locator('#trinta .bl').first().locator('.v')).toHaveText('102');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#trinta .v')).color)).toBe('rgb(138, 145, 155)'); // --m-texto-3
  await conferirLayout16x9(page);
});

test('15 no catálogo, manhã zerada: os 10 mais usados em 30 dias, na ordem do fluxo, "0 de 15" e "15 no time · 10 na tela"', async ({ page }) => {
  // ordem de uso: suporte e jurídico entre os mais usados; cientista de dados e DevOps entre os menos
  const ordem = ['dev-frontend', 'suporte', 'product-owner', 'arquiteto', 'juridico', 'qa-revisor', 'ux-ui', 'dev-backend', 'seguranca-lgpd', 'go-to-market',
    'devops', 'cientista-de-dados', 'redator-tecnico', 'conformidade-fiscal', 'treinamento'];
  await abrir(page, vazio15({ ordem_30d: ordem }), { agora: T('2026-12-16T08:00:00-03:00'), viewport: { width: 1920, height: 1080 } });
  expect(await posicoes(page)).toEqual(['product-owner', 'go-to-market', 'arquiteto', 'ux-ui', 'dev-backend', 'dev-frontend', 'qa-revisor', 'seguranca-lgpd', 'suporte', 'juridico']);
  await expect(page.locator('li.ag:not([hidden])')).toHaveCount(10);
  await expect(page.locator('li.ag .sit')).toHaveText(Array(10).fill('Parado'));
  await expect(total(page, 'Agentes usados hoje').locator('dd')).toHaveText('0 de 1515 no time · 10 na tela');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('0');
  // a faixa mostra o período, não zeros
  await expect(page.locator('#trinta .bl').first().locator('.v')).toHaveText('102');
  // nenhum sinal dos escondidos
  await expect(page.getByText(/Mais \d|DevOps|Cientista de dados/)).toHaveCount(0);
  await conferirLayout16x9(page);
});

test('sem ordem_30d: de manhã entram os 10 primeiros do catálogo; até 10 no catálogo, todos na ordem e sem troca', async ({ page }) => {
  await abrir(page, vazio15(), { agora: T('2026-12-16T08:00:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  expect(await posicoes(page)).toEqual(C15.slice(0, 10));
});

test('agente escondido começa a rodar: entra aceso na vaga do de menor prioridade, os outros 9 não se mexem; parou, fica', async ({ page }) => {
  let at = { agora: [], hoje: deHoje(['product-owner', 'arquiteto', 'ux-ui']) };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  const antes = await posicoes(page);
  expect(antes).toEqual(C15.slice(0, 10));
  const el = await cartao(page, 'arquiteto').elementHandle();
  at = { agora: rodando(['suporte']), hoje: deHoje(['product-owner', 'arquiteto', 'ux-ui', 'suporte']) };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'suporte')).toHaveClass(/\brun\b/);
  const depois = await posicoes(page);
  // o pior da tela era DevOps (zero hoje, último do fluxo entre os de zero): a vaga dele vai para o Suporte
  expect(depois).toEqual(antes.map(c => (c === 'devops' ? 'suporte' : c)));
  await expect(cartao(page, 'suporte').locator('.nm')).toHaveText('Suporte');
  await expect(cartao(page, 'suporte')).toHaveAttribute('aria-label', 'Suporte: rodando agora, 1 execução hoje.');
  expect(await el.evaluate(x => x.isConnected && x.getAttribute('data-agente'))).toBe('arquiteto');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('4 de 15');
  await expect(compl(page)).toHaveText('15 no time · 10 na tela');
  // parou de rodar: continua no mesmo lugar, parado (tem 1 execução hoje)
  at = { agora: [], hoje: deHoje(['product-owner', 'arquiteto', 'ux-ui', 'suporte']) };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'suporte').locator('.sit')).toHaveText('Parado');
  expect(await posicoes(page)).toEqual(depois);
});

test('dois escondidos ganham vaga na mesma leitura: a primeira vaga livre vai para o de maior prioridade', async ({ page }) => {
  let at = { agora: [], hoje: [] };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  // saem DevOps (posição 10) e Segurança/LGPD (posição 9); jurídico com 3 hoje ganha de suporte com 1
  at = { agora: rodando(['suporte', 'juridico']), hoje: deHoje(['suporte']).concat(deHoje(['juridico'], 3)) };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'juridico')).toHaveClass(/\brun\b/);
  const p = await posicoes(page);
  expect(p.slice(0, 8)).toEqual(C15.slice(0, 8));
  expect(p.slice(8)).toEqual(['juridico', 'suporte']);
});

test('empate com o pior da tela: fica quem já está (sem troca-troca)', async ({ page }) => {
  let at = { agora: [], hoje: [] };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  at = { agora: rodando(['suporte']), hoje: deHoje(['suporte']) };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'suporte')).toHaveClass(/\brun\b/);
  // virou o dia sem recarregar: todos com zero, ninguém rodando; DevOps (escondido) empata com o Suporte
  at = { agora: [], hoje: [] };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'suporte').locator('.sit')).toHaveText('Parado');
  expect(await posicoes(page)).toEqual(C15.slice(0, 9).concat(['suporte']));
});

test('12 rodando de 15: os 10 cartões acesos, "● 2 rodando fora da tela"; quem para cede a vaga; some quando N volta a zero', async ({ page }) => {
  const doze = C15.slice(0, 12);
  let at = { agora: rodando(doze).concat([{ agente: 'redator-tecnico', rodando: 1 }]), hoje: deHoje(doze), outros: { rodando: 3, execucoes: 0 } };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T15:40:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  await expect(page.locator('li.ag.run')).toHaveCount(10);
  // redator técnico com duas execuções conta 1; outros.rodando (pendentes e desativados) não entra
  await expect(compl(page)).toHaveClass(/\bfora-tela\b/);
  await expect(compl(page).locator('[aria-hidden="true"]')).toHaveText(['● ', '2 rodando fora da tela']);
  await expect(compl(page).locator('.sr')).toHaveText('2 agentes rodando fora da tela');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('12 de 15');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('12');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.tot .c.fora-tela')).fontWeight)).toBe('700');
  await conferirLayout16x9(page);
  // o Arquiteto para: a vaga dele vai para um que continua rodando e estava escondido
  const antes = await posicoes(page);
  at = { agora: rodando(doze.filter(c => c !== 'arquiteto')), hoje: deHoje(doze) };
  await page.clock.runFor(30000);
  await expect(compl(page).locator('.sr')).toHaveText('1 agente rodando fora da tela');
  const depois = await posicoes(page);
  expect(depois.indexOf('arquiteto')).toBe(-1);
  expect(depois.filter((c, i) => c !== antes[i])).toHaveLength(1);
  await expect(page.locator('li.ag.run')).toHaveCount(10);
  // ninguém fora da tela rodando: volta "15 no time · 10 na tela"
  at = { agora: rodando(depois), hoje: deHoje(doze) };
  await page.clock.runFor(30000);
  await expect(compl(page)).toHaveText('15 no time · 10 na tela');
  await expect(compl(page)).not.toHaveClass(/fora-tela/);
});

test('"rodando fora da tela" não aparece com dado antigo nem com 10 agentes no catálogo', async ({ page }) => {
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 503, body: {} } : vazio15({ agora: rodando(C15.slice(0, 12)), hoje: deHoje(C15.slice(0, 12)) })),
    { agora: T('2026-12-16T15:40:00-03:00'), viewport: { width: 1366, height: 768 }, reduz: true });
  await expect(compl(page).locator('.sr')).toHaveText('2 agentes rodando fora da tela');
  await conferirLayout16x9(page);
  falhar = true;
  await page.clock.runFor(2 * MIN);
  // de 2 a 5 min sem conexão o dado ainda conta como em dia
  await expect(compl(page).locator('.sr')).toHaveText('2 agentes rodando fora da tela');
  await page.clock.runFor(3 * MIN);
  await expect(compl(page)).toHaveText('15 no time · 10 na tela');
});

test('10 agentes no catálogo, todos rodando: "dos agentes desta tela", sem "fora da tela"', async ({ page }) => {
  await abrir(page, { projetos: [], catalogo: CAT10, atividade: { agora: rodando(CAT10.map(a => a.codigo)), hoje: deHoje(CAT10.map(a => a.codigo)), outros: { rodando: 4, execucoes: 0 } } },
    { agora: T('2026-12-16T15:40:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(total(page, 'Agentes usados hoje').locator('dd')).toHaveText('10 de 10dos agentes desta tela');
  await expect(page.getByText(/fora da tela/)).toHaveCount(0);
});

test('catálogo que muda entre leituras: monta as 10 posições de novo, como ao abrir', async ({ page }) => {
  let cat = CAT15;
  let at = { agora: rodando(['suporte']), hoje: deHoje(['suporte']) };
  await abrir(page, () => Object.assign(vazio15(at), { catalogo: cat }), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  // ao abrir: o suporte (rodando) entra, na ordem do fluxo (no fim)
  expect(await posicoes(page)).toEqual(C15.slice(0, 9).concat(['suporte']));
  // agente novo em segundo no fluxo e nome trocado: remonta na ordem do fluxo
  cat = [CAT15[0], { codigo: 'tradutor', nome: 'Tradutor', apoio: 'Traduz' }].concat(CAT15.slice(1).map(a => (a.codigo === 'qa-revisor' ? Object.assign({}, a, { nome: 'QA e testes' }) : a)));
  at = { agora: rodando(['suporte']), hoje: deHoje(['suporte']) };
  await page.clock.runFor(30000);
  await expect(cartao(page, 'tradutor')).toHaveCount(1);
  expect(await posicoes(page)).toEqual(['product-owner', 'tradutor', 'cientista-de-dados', 'go-to-market', 'arquiteto', 'ux-ui', 'dev-backend', 'dev-frontend', 'qa-revisor', 'suporte']);
  await expect(cartao(page, 'qa-revisor').locator('.nm')).toHaveText('QA e testes');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('1 de 16');
  // agente desativado sai do catálogo: sai da tela e do total
  cat = cat.filter(a => a.codigo !== 'arquiteto');
  await page.clock.runFor(30000);
  await expect(cartao(page, 'arquiteto')).toHaveCount(0);
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('1 de 15');
});

test('nome com sinais de HTML aparece como texto; nome de 40 e apoio de 60 terminam em "…" sem quebrar o layout, nome inteiro no aria-label', async ({ page }) => {
  const nome40 = 'Analista de conformidade fiscal contábil';
  const apoio60 = 'Confere notas fiscais, tributos e as obrigações de cada mês.';
  expect(nome40.length).toBe(40);
  expect(apoio60.length).toBe(60);
  const cat = [{ codigo: 'zz-html', nome: '<b>Negrito</b> & <img src=x onerror="window.__xss=1">', apoio: '<i>apoio</i>' },
    { codigo: 'zz-longo', nome: nome40, apoio: apoio60 }].concat(CAT10.slice(0, 8));
  await abrir(page, { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 3 })], catalogo: cat,
    atividade: { agora: rodando(['zz-longo']), hoje: deHoje(['zz-longo']), periodo_30d: P30() } },
    { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(cartao(page, 'zz-html').locator('.nm')).toHaveText('<b>Negrito</b> & <img src=x onerror="window.__xss=1">');
  await expect(cartao(page, 'zz-html').locator('.apoio')).toHaveText('<i>apoio</i>');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('#grade b, #grade i, #grade img').count()).toBe(0);
  await expect(cartao(page, 'zz-longo')).toHaveAttribute('aria-label', nome40 + ': rodando agora, 1 execução hoje.');
  for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(vp);
    const m = await cartao(page, 'zz-longo').evaluate(li => {
      const nm = li.querySelector('.nm'), ap = li.querySelector('.apoio');
      const lh = parseFloat(getComputedStyle(nm).lineHeight);
      return { linhasNome: Math.round(nm.clientHeight / lh), nomeCortado: nm.scrollHeight > nm.clientHeight + 1,
        apoioCortado: ap.scrollWidth > ap.clientWidth, apoioUmaLinha: ap.clientHeight < parseFloat(getComputedStyle(ap).fontSize) * 2,
        reticencias: getComputedStyle(ap).textOverflow, clamp: getComputedStyle(nm).webkitLineClamp };
    });
    expect(m).toEqual({ linhasNome: 2, nomeCortado: true, apoioCortado: true, apoioUmaLinha: true, reticencias: 'ellipsis', clamp: '2' });
    await conferirLayout16x9(page, { nomesLongos: true });
  }
});

test('troca de ocupante: o conteúdo sai em 0,3 s e o novo entra em 0,3 s, no mesmo lugar; instantânea com menos movimento', async ({ page }) => {
  let at = { agora: [], hoje: [] };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 } });
  const li = page.locator('#grade li.ag').nth(9);
  await expect(li).toHaveAttribute('data-agente', 'devops');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('li.ag .nome')).transitionDuration)).toBe('0.3s');
  at = { agora: rodando(['suporte']), hoje: deHoje(['suporte']) };
  await page.clock.runFor(30000);
  // a posição já é do Suporte (leitor de tela), mas o conteúdo do DevOps ainda está saindo
  await expect(li).toHaveAttribute('data-agente', 'suporte');
  await expect(li).toHaveClass(/\bsaindo\b/);
  await expect(li.locator('.nm')).toHaveText('DevOps');
  // a transição de saída (CSS, em tempo real) leva o conteúdo a opacidade zero
  await expect.poll(() => li.evaluate(x => getComputedStyle(x.querySelector('.nome')).opacity)).toBe('0');
  await page.clock.runFor(300);
  await expect(li).not.toHaveClass(/\bsaindo\b/);
  await expect(li.locator('.nm')).toHaveText('Suporte');
  await expect(li).toHaveClass(/\brun\b/);
  // sem selo de "novo"
  await expect(li).toHaveText(/^Suporte.*RODANDO1hoje$/);
});

test('com prefers-reduced-motion: a troca é instantânea e o cartão não tem transição', async ({ page }) => {
  let at = { agora: [], hoje: [] };
  await abrir(page, () => vazio15(at), { agora: T('2026-12-16T09:10:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  expect(await page.evaluate(() => [getComputedStyle(document.querySelector('li.ag')).transitionDuration, getComputedStyle(document.querySelector('li.ag .nome')).transitionDuration])).toEqual(['0s', '0s']);
  at = { agora: rodando(['suporte']), hoje: deHoje(['suporte']) };
  await page.clock.runFor(30000);
  const li = page.locator('#grade li.ag').nth(9);
  await expect(li.locator('.nm')).toHaveText('Suporte');
  await expect(li).not.toHaveClass(/\bsaindo\b/);
});

test('tema claro, 15 agentes, 12 rodando e horas com "—": faixa, total do time e "fora da tela" com os tokens do claro, sem rolagem em 1920 e 1366', async ({ page }) => {
  const doze = C15.slice(0, 12);
  await abrir(page, Object.assign(vazio15({ agora: rodando(doze), hoje: deHoje(doze, 2), outros: { rodando: 1, execucoes: 3 },
    periodo_30d: { execucoes: 9, ok: 7, falhou: 0, interrompido: 1, sem_sinal: 0, duracao_seg: null, com_duracao: 8, estimativa_seg: null, sem_fator: false } }),
  { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 21, prioridade_1: 3, concluidos: 63 })] }),
  { agora: T('2026-12-16T15:40:00-03:00'), viewport: { width: 1920, height: 1080 }, tema: 'claro', reduz: true });
  await expect(page.locator('html')).toHaveClass(/\bclaro\b/);
  const cores = await page.evaluate(() => {
    const c = q => getComputedStyle(document.querySelector(q));
    return { fora: c('.tot .c.fora-tela').color, bloco: c('#trinta .bl').backgroundColor, borda: c('#trinta .bl').borderTopColor, sem: c('#trinta .v.sem').color, rotulo: c('#trinta dt').color };
  });
  expect(cores).toEqual({ fora: 'rgb(0, 107, 112)', bloco: 'rgb(255, 255, 255)', borda: 'rgb(211, 216, 223)', sem: 'rgb(95, 102, 112)', rotulo: 'rgb(74, 82, 92)' });
  await expect(page.locator('#rodape')).toContainText('Os totais incluem 3 execuções de agente que não está no catálogo.');
  await conferirLayout16x9(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, 'monitor-claro-1920x1080.png') });
  await page.setViewportSize({ width: 1366, height: 768 });
  await conferirLayout16x9(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, 'monitor-claro-1366x768.png') });
});

test('tema escuro, 15 agentes com 12 rodando e os complementos mais longos: sem rolagem em 1920 e 1366, também com o aviso acima da grade e o selo de conexão', async ({ page }) => {
  const doze = C15.slice(0, 12);
  let falhar = false;
  await abrir(page, () => (falhar ? { __status: 503, body: {} } : Object.assign(vazio15({ agora: rodando(doze), hoje: deHoje(doze, 2), outros: { rodando: 0, execucoes: 2 } }),
    { projetos: [projeto('Projeto Alfa', '2026-12-16T12:00:00Z', { abertos: 21, prioridade_1: 3, concluidos: 63 })] })),
  { agora: T('2026-12-16T15:40:00-03:00'), viewport: { width: 1920, height: 1080 }, reduz: true });
  await conferirLayout16x9(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, 'monitor-escuro-1920x1080.png') });
  await page.setViewportSize({ width: 1366, height: 768 });
  await conferirLayout16x9(page);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, 'monitor-escuro-1366x768.png') });
  // "Sem conexão desde…" no topo e, depois, o aviso de dado antigo acima da grade
  falhar = true;
  await page.clock.runFor(2 * MIN);
  await expect(page.locator('.selo-aviso')).toBeVisible();
  await conferirLayout16x9(page);
  await page.clock.runFor(3 * MIN);
  await expect(page.locator('#faixa-agentes')).not.toBeEmpty();
  await conferirLayout16x9(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await conferirLayout16x9(page);
});
