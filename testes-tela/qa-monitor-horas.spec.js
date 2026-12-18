// QA (revisão independente, 18/12/2026) do monitor com catálogo, 10 posições e faixa de 30 dias
// (docs/design/monitor-horas/requisitos.md v3; contrato.md v2, 3.8). Casos que monitor.spec.js não cobre.
// Mesmo padrão: Supabase simulado (simulador.js), relógio parado, dados fictícios, nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, catalogoVitrine, PAGINA } = require('./simulador');

const MONITOR = PAGINA + 'monitor.html';
const CAT15 = catalogoVitrine().concat([['redator-tecnico', 'Redator técnico', 'Manuais e notas de versão'], ['suporte', 'Suporte', 'Atende os chamados'],
  ['conformidade-fiscal', 'Analista fiscal', 'Confere tributos'], ['juridico', 'Jurídico', 'Revisa contratos'],
  ['treinamento', 'Treinamento', 'Material de capacitação']].map(([codigo, nome, apoio]) => ({ codigo, nome, apoio })));
const C15 = CAT15.map(a => a.codigo);
const P30 = { execucoes: 102, ok: 95, falhou: 0, interrompido: 1, sem_sinal: 4, duracao_seg: 49080, com_duracao: 96, estimativa_seg: 1882800, sem_fator: true };
const posicoes = page => page.locator('li.ag:not([hidden])').evaluateAll(l => l.map(x => x.getAttribute('data-agente')));

let pagina, est;
async function abrir(page, vitrine, opc) {
  pagina = page;
  await page.setViewportSize(opc.viewport);
  est = await montar(page, { rpc: { vitrine } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // opc.semWake: o navegador recusa manter a tela ligada (o rodapé ganha o aviso de energia)
  await page.addInitScript(recusa => {
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => recusa ? Promise.reject(new Error('recusado')) : Promise.resolve({ release() { return Promise.resolve(); } }) } });
  }, !!opc.semWake);
  await page.clock.install({ time: new Date(opc.agora.getTime() - 5000) });
  await page.clock.pauseAt(opc.agora);
  await page.goto(MONITOR);
  await expect(page.locator('#situ')).toContainText('Atualizado');
}
test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  for (const c of est.chamadas) expect(c.nome).toBe('vitrine');
  pagina = null;
});

// CA-32 e D3: a ordem de uso só muda com o avanço da foto; quando muda, entram os escondidos que
// passaram a ter prioridade maior, cada um na vaga de um que saiu, e os que ficam não mudam de lugar.
test('ordem de uso nova (avanço da foto), ninguém rodando: entram só os que passaram à frente, cada um na vaga de quem saiu; os outros não se mexem', async ({ page }) => {
  let ordem = C15;
  await abrir(page, () => ({ projetos: [], catalogo: CAT15, atividade: { agora: [], hoje: [], outros: { rodando: 0, execucoes: 0 }, periodo_30d: P30, ordem_30d: ordem } }),
    { viewport: { width: 1920, height: 1080 }, agora: new Date('2026-12-16T08:00:00-03:00') });
  const antes = await posicoes(page);
  expect(antes).toEqual(C15.slice(0, 10));
  // a mesma ordem de novo: nada muda
  await page.clock.runFor(30000);
  expect(await posicoes(page)).toEqual(antes);
  // foto nova: a ordem se inverte; os 5 escondidos passam à frente dos 5 primeiros do fluxo
  ordem = C15.slice().reverse();
  await page.clock.runFor(30000);
  await expect(page.locator('li.ag[data-agente="treinamento"]')).toHaveCount(1);
  const depois = await posicoes(page);
  // as vagas 6 a 10 continuam com os mesmos agentes, no mesmo lugar
  expect(depois.slice(5)).toEqual(antes.slice(5));
  // as vagas 1 a 5 vão para os que entraram, do de maior prioridade para o de menor
  expect(depois.slice(0, 5)).toEqual(['treinamento', 'juridico', 'conformidade-fiscal', 'suporte', 'redator-tecnico']);
  // sem número no canto e sem lista dos escondidos
  await expect(page.getByText(/Mais \d/)).toHaveCount(0);
});

// D1 do parecer do QA (docs/design/monitor-horas/parecer-qa.md), corrigido: com agente pendente ou
// aposentado rodando hoje, o rodapé ganha o trecho do CA-45 e nenhuma frase pode sair cortada com "…",
// em 1920×1080 e em 1366×768 (CA-06: "Squad humana: estimativa, duração × fator de cada papel.";
// CA-45: "Os totais incluem N execuções de agente que não está no catálogo."). O rodapé quebra em
// mais linhas e a altura sai da grade; a tela continua sem rolagem e os cartões, inteiros.
// O pior caso junta também o aviso de energia e "Backlog: nenhum projeto na vitrine pública.".
const PROJ = [{ id: 'alfa', nome: 'Projeto Alfa', copia_em: '2026-12-16T12:00:00Z',
  numeros: { abertos: 21, prioridade_1: 3, prioridade_2: 0, prioridade_3: 0, com_prazo: 0, concluidos: 63 }, itens: [] }];
async function rodapeInteiro(page) {
  const m = await page.evaluate(() => {
    const de = document.documentElement, cx = el => el.getBoundingClientRect();
    const dentro = (r, c) => r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= c.left - 1 && r.right <= c.right + 1;
    const vp = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    const rod = document.getElementById('rodape'), cartoes = [...document.querySelectorAll('li.ag')];
    return {
      rola: de.scrollHeight > innerHeight || de.scrollWidth > innerWidth,
      cortadas: [...rod.children].filter(s => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1).map(s => s.textContent),
      foraDoRodape: [...rod.children].filter(s => !dentro(cx(s), cx(rod))).map(s => s.textContent),
      rodapeNaTela: dentro(cx(rod), vp),
      cartoesNaTela: cartoes.every(li => dentro(cx(li), vp)),
      conteudoNoCartao: cartoes.every(li => [...li.querySelectorAll('.sit, .num')].every(x => dentro(cx(x), cx(li)))),
      faixaNaTela: dentro(cx(document.getElementById('trinta')), vp),
    };
  });
  expect(m).toEqual({ rola: false, cortadas: [], foraDoRodape: [], rodapeNaTela: true, cartoesNaTela: true, conteudoNoCartao: true, faixaNaTela: true });
}
for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
  test('rodapé ' + vp.width + '×' + vp.height + ' com execuções de agente fora do catálogo: as frases do CA-06 e do CA-45 inteiras', async ({ page }) => {
    await abrir(page, () => ({ projetos: PROJ,
      catalogo: CAT15, atividade: { agora: [{ agente: 'arquiteto', rodando: 1 }], hoje: [{ agente: 'arquiteto', execucoes: 2 }],
        outros: { rodando: 1, execucoes: 2 }, periodo_30d: P30, ordem_30d: C15 } }),
    { viewport: vp, agora: new Date('2026-12-16T15:40:00-03:00') });
    await expect(page.locator('#rodape')).toContainText('Os totais incluem 2 execuções de agente que não está no catálogo.');
    await expect(page.locator('#rodape')).toContainText('Squad humana: estimativa, duração × fator de cada papel.');
    await rodapeInteiro(page);
  });
  test('rodapé ' + vp.width + '×' + vp.height + ', pior caso (fora do catálogo, aviso de energia e backlog vazio): nada cortado, sem rolagem', async ({ page }) => {
    await abrir(page, () => ({ projetos: [],
      catalogo: CAT15, atividade: { agora: [{ agente: 'arquiteto', rodando: 1 }], hoje: [{ agente: 'arquiteto', execucoes: 2 }],
        outros: { rodando: 1, execucoes: 2345 }, periodo_30d: P30, ordem_30d: C15 } }),
    { viewport: vp, agora: new Date('2026-12-16T15:40:00-03:00'), semWake: true });
    await expect(page.locator('#rodape')).toContainText('Este navegador pode deixar a tela apagar');
    await expect(page.locator('#rodape')).toContainText('Backlog: nenhum projeto na vitrine pública.');
    // D4: mais de 999 execuções com ponto de milhar
    await expect(page.locator('#rodape')).toContainText('Os totais incluem 2.345 execuções de agente que não está no catálogo.');
    await rodapeInteiro(page);
  });
  test('rodapé ' + vp.width + '×' + vp.height + ' sem agente fora do catálogo: continua numa linha só, na altura do mockup', async ({ page }) => {
    await abrir(page, () => ({ projetos: PROJ, catalogo: CAT15,
      atividade: { agora: [], hoje: [], outros: { rodando: 0, execucoes: 0 }, periodo_30d: P30, ordem_30d: C15 } }),
    { viewport: vp, agora: new Date('2026-12-16T15:40:00-03:00') });
    const r = await page.evaluate(() => {
      const u = Math.min(innerHeight / 100, innerWidth * 9 / 1600);
      const tops = new Set([...document.querySelectorAll('#rodape > span')].map(s => Math.round(s.getBoundingClientRect().top)));
      return { linhas: tops.size, altura: Math.abs(document.getElementById('rodape').getBoundingClientRect().height - 3 * u) < 1 };
    });
    expect(r).toEqual({ linhas: 1, altura: true });
    await rodapeInteiro(page);
  });
}

// Reconferência do QA (18/12/2026), D1: o rodapé em duas ou mais linhas tira altura só da grade.
// Compara o mesmo estado com e sem os trechos extras do rodapé (CA-45 e aviso de energia): nenhum
// texto dos cartões, da faixa "Últimos 30 dias" ou dos totais pode passar a sair cortado, nem sair
// da sua caixa; os totais e a faixa mantêm a mesma altura; os cartões continuam com nome, selo e número.
const medirTextos = page => page.evaluate(() => {
  const cx = el => el.getBoundingClientRect();
  const dentro = (r, c) => r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= c.left - 1 && r.right <= c.right + 1;
  // corte na horizontal ("…" ou texto escondido); na vertical vale a caixa (cartão, bloco ou total),
  // porque números com line-height 1 sempre têm scrollHeight um pouco maior que a própria altura
  const cortado = el => el.scrollWidth > el.clientWidth + 1;
  const sel = '.ag .nm, .ag .selo-run, .ag .parado, .ag .n, .ag .hoje, .tot dt, .tot .v, .tot .c, .trinta .per, .bl dt, .bl .v, .bl .c';
  const caixa = el => el.closest('li.ag, .bl, .tot, .trinta');
  const visiveis = [...document.querySelectorAll(sel)].filter(el => el.offsetParent !== null);
  const id = el => (caixa(el).getAttribute('data-agente') || caixa(el).className) + ' ' + el.className;
  return {
    cortados: visiveis.filter(cortado).map(id).sort(),
    foraDaCaixa: visiveis.filter(el => !dentro(cx(el), cx(caixa(el)))).map(id).sort(),
    alturaTotais: Math.round(cx(document.getElementById('totais')).height),
    alturaTrinta: Math.round(cx(document.getElementById('trinta')).height),
    alturaCartao: Math.round(cx(document.querySelector('li.ag:not([hidden])')).height),
    linhasRodape: new Set([...document.querySelectorAll('#rodape > span')].map(s => Math.round(cx(s).top))).size,
  };
});
for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }]) {
  test('reconferência D1 ' + vp.width + '×' + vp.height + ': rodapé em mais linhas não corta texto dos cartões, da faixa de 30 dias nem dos totais', async ({ browser }) => {
    const ag = CAT15.slice(0, 10).map(a => a.codigo);
    const estado = extra => () => ({ projetos: PROJ, catalogo: CAT15,
      atividade: { agora: ag.slice(0, 6).map(agente => ({ agente, rodando: 1 })), hoje: ag.map((agente, i) => ({ agente, execucoes: 1000 - i * 37 })),
        outros: { rodando: extra ? 3 : 0, execucoes: extra ? 2345 : 0 }, periodo_30d: P30, ordem_30d: C15 } });
    const medidas = [];
    for (const extra of [false, true]) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await abrir(page, estado(extra), { viewport: vp, agora: new Date('2026-12-16T15:40:00-03:00'), semWake: extra });
      await expect(page.locator('li.ag .selo-run')).toHaveCount(6);
      medidas.push(await medirTextos(page));
      expect(await page.evaluate(() => window.__csp)).toEqual([]);
      pagina = null;
      await ctx.close();
    }
    const [base, rod] = medidas;
    expect(base.linhasRodape).toBe(1);
    expect(rod.linhasRodape).toBeGreaterThan(1);
    expect(rod.cortados).toEqual(base.cortados);
    expect(rod.cortados).toEqual([]);
    expect(rod.foraDaCaixa).toEqual([]);
    expect(rod.alturaTotais).toBe(base.alturaTotais);
    expect(rod.alturaTrinta).toBe(base.alturaTrinta);
    expect(rod.alturaCartao).toBeLessThan(base.alturaCartao);
  });
}
