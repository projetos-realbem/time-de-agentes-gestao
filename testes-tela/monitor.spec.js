// Testes de tela do modo monitor (docs/monitor.html): página pública, sem login, que só lê a
// função pública time_agentes_api.vitrine(). Banco simulado (simulador.js); relógio controlado;
// dados fictícios (nomes de projeto inventados, nenhuma pessoa).
// Estados da seção 8.7 de painel-monitor-spec.md, os dois tamanhos de monitor, a tela estreita,
// o tema claro, e as regras de segurança: nada gravado no navegador, nada lido da sessão da
// gestão (ta-gestao), só a vitrine chamada, nenhum dado do banco como HTML, CSP sem violação.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { montar, armazenamento, PAGINA, CHAVE } = require('./simulador');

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
async function conferirLayout16x9(page) {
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
      numeroAgente: parseFloat(getComputedStyle(document.querySelector('li.ag .n')).fontSize)
    };
  });
  expect(m.rolaV).toBe(false);
  expect(m.rolaH).toBe(false);
  expect(m.n).toBe(10);
  expect(m.cartoesNaTela).toBe(true);
  expect(m.conteudoNoCartao).toBe(true);
  expect(m.nomesInteiros).toBe(true);
  expect(m.totaisNaTela).toBe(true);
  expect(m.totaisInteiros).toBe(true);
  expect(m.quebraNoMeio).toEqual([]);
  expect(m.rodapeNaTela).toBe(true);
  return m;
}

// ---------------------------------------------------------------------------------------------

test('lista de agentes igual à da página de gestão (código, nome, apoio e ordem)', async () => {
  const extrair = arq => {
    const txt = fs.readFileSync(path.join(DOCS, arq), 'utf8');
    const bloco = /const AGENTES = \[([\s\S]*?)\]\.map/.exec(txt)[1];
    return [...bloco.matchAll(/\['([^']+)', '([^']+)', '([^']+)'/g)].map(m => [m[1], m[2], m[3]]);
  };
  const gestao = extrair('app.js'), monitor = extrair('monitor.js');
  expect(monitor).toHaveLength(10);
  expect(monitor).toEqual(gestao);
  expect(monitor.map(a => a[0])).toContain('qa-revisor');
});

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
  await expect(total(page, 'Rodando agora').locator('dd')).toHaveText('●4em 3 agentes');
  await expect(total(page, 'Execuções hoje').locator('dd')).toHaveText('24desde 0h, horário de Brasília');
  await expect(total(page, 'Agentes usados hoje').locator('dd')).toHaveText('7 de 10dos agentes desta tela');
  await expect(page.getByRole('heading', { name: /^Backlog/ })).toHaveCount(0);
  await expect(page.locator('#rodape')).toContainText('Backlog: nenhum projeto na vitrine pública.');
  await expect(page.locator('#rodape')).toContainText('Só números, sem nomes de pessoas.');
  await expect(page.locator('#rodape')).not.toContainText('agente que não está nesta tela');

  // um só elemento com foco: o botão "Tela cheia"
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Tela cheia' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Tela cheia' })).not.toBeFocused();
  await page.getByRole('button', { name: 'Tela cheia' }).click();
  expect(await page.evaluate(() => window.__cheia)).toBe(1);

  const m = await conferirLayout16x9(page);
  expect(Math.round(m.numeroAgente)).toBe(97); // 9u com 1u = 10,8 px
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
  expect(Math.round(m.numeroAgente)).toBe(69); // 9u com 1u = 7,68 px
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
  await expect(total(page, 'Rodando agora').locator('dd')).toHaveText('0Nenhum agente rodando');
  await expect(total(page, 'Rodando agora').locator('.ponto')).toHaveCount(0);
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
  await expect(total(page, 'Rodando agora').locator('.ponto')).toHaveCount(1);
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
  await expect(total(page, 'Rodando às 14:32').locator('.v')).toHaveText('4');
  await expect(total(page, 'Rodando às 14:32').locator('.ponto')).toHaveCount(0);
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
  await expect(total(page, 'Rodando agora')).toBeVisible();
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

test('agente fora da lista: sem cartão, entra nos totais e o rodapé avisa', async ({ page }) => {
  const a = ATIV();
  a.hoje.push({ agente: 'tradutor', execucoes: 2 });
  a.agora.push({ agente: 'tradutor', rodando: 1 });
  await abrir(page, { projetos: [], atividade: a }, { agora: T('2026-12-16T14:32:00-03:00'), viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('li.ag')).toHaveCount(10);
  await expect(page.locator('li.ag[data-agente="tradutor"]')).toHaveCount(0);
  await expect(page.getByText('tradutor')).toHaveCount(0);
  await expect(total(page, 'Rodando agora').locator('dd')).toHaveText('●5em 4 agentes');
  await expect(total(page, 'Execuções hoje').locator('.v')).toHaveText('26');
  await expect(total(page, 'Agentes usados hoje').locator('.v')).toHaveText('7 de 10');
  await expect(page.locator('#rodape')).toContainText('Os totais incluem 2 execuções de agente que não está nesta tela.');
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
  // celular (abaixo de 480 px): uma coluna, ainda sem rolagem horizontal
  await page.setViewportSize({ width: 360, height: 740 });
  const cel = await page.evaluate(() => ({ colunas: new Set([...document.querySelectorAll('li.ag')].map(li => Math.round(li.getBoundingClientRect().left))).size,
    rolaH: document.documentElement.scrollWidth > innerWidth }));
  expect(cel).toEqual({ colunas: 1, rolaH: false });
  await expect(page.getByRole('button', { name: 'Tela cheia' })).toBeHidden();
});

