// Testes de tela das correções da fase 2 depois das revisões (gate OWASP de 15/12/2026 e spec v3):
// apelido só com o filtro aplicado (M2), projetos do filtro vindos das execuções, pausa da atualização
// automática por inatividade (B3), estado da vitrine pelo adm_projetos, texto de como ligar o envio,
// e as situações "falhou" e "interrompido".
// Mesmo padrão dos outros: Supabase simulado (simulador.js), dados fictícios (apelidos de bicho com
// prefixo QX, e-mails em example.com), nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, execucoesContrato, entrarComSenha, conferirArmazenamento, instalarRelogio, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const T0 = Date.now();
const MIN = 60000, H = 3600000, D = 86400000;
const iso = ms => new Date(T0 - ms).toISOString();
const GESTOR = { admin_painel: false, ve_atividade: true, atividade_alerta: false, projetos: [] };
const ADMIN = { admin_painel: true, ve_atividade: true, atividade_alerta: false, projetos: [] };
const agente = (codigo, o) => Object.assign({ agente: codigo, execucoes: 0, ok: 0, falhou: 0, interrompido: 0, sem_sinal: 0, rodando: 0,
  duracao_seg: 0, com_duracao: 0, duracao_ok_seg: 0, ultima_inicio: iso(3 * H) }, o);
const resumo = o => Object.assign({
  periodo: { dias: 30, desde: iso(30 * D), ate: iso(0) }, gerado_em: iso(0), agora: [],
  agentes: [agente('qa-revisor', { execucoes: 6, ok: 3, falhou: 2, interrompido: 1, duracao_seg: 900, com_duracao: 6, duracao_ok_seg: 600 })],
  projetos: [{ projeto: 'aferi', projeto_nome: 'Aferi', execucoes: 6, ok: 3, nao_concluidas: 3, rodando: 0, duracao_seg: 900, ultima_inicio: iso(H) }],
  projetos_90_dias: [], envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(H) }, alertas: { limite: [], dias_sem_aviso: 0 }
}, o || {});
const exec = (agente, apelido, situacao, minAtras, o) => Object.assign({ agente, projeto: 'aferi', projeto_nome: 'Aferi', apelido, situacao,
  inicio: iso(minAtras * MIN), fim: situacao === 'rodando' || situacao === 'sem_sinal' ? null : iso((minAtras - 5) * MIN),
  duracao_seg: situacao === 'rodando' || situacao === 'sem_sinal' ? null : 300 }, o || {});
const PROJ90 = [{ projeto: 'lab-dame', projeto_nome: 'Lab Dame' }, { projeto: 'aferi', projeto_nome: 'Aferi' }, { projeto: '(outro)', projeto_nome: null }];
const EXECS = [exec('qa-revisor', 'QXTucano', 'ok', 30), exec('qa-revisor', 'QXArara', 'falhou', 60), exec('dev-backend', 'qxtucano', 'interrompido', 90),
  exec('ux-ui', 'QXArara', 'rodando', 10, { projeto: 'lab-dame', projeto_nome: 'Lab Dame' })];

let pagina, est;
async function entrar(page, meus, rpc, hash, relogio) {
  pagina = page;
  est = await montar(page, { fatores: [FATOR], rpc: Object.assign({ meus_projetos: meus, vitrine: { projetos: [] } }, rpc) });
  if (relogio) await instalarRelogio(page, { time: T0 });
  await page.goto(PAGINA + (hash || ''));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}
const chamadas = nome => est.chamadas.filter(c => c.nome === nome);
const cartaoNum = (page, rotulo) => page.locator('dl.fileira.f7 > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });
const assentar = page => page.waitForTimeout(400);
const ocorrenciasApelido = page => page.evaluate(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n;
  while ((n = w.nextNode())) if (/qx(tucano|arara)|sem apelido/i.test(n.nodeValue)) r.push(n.parentElement.closest('td') ? n.parentElement.closest('td').getAttribute('data-r') : n.parentElement.tagName);
  return r;
});

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // 7.1: só a chave de sessão da página no sessionStorage; nada em localStorage, cookies,
  // IndexedDB, Cache Storage ou service worker
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await pagina.locator('body').innerText()).not.toMatch(/\bnull\b|\bundefined\b|\bNaN\b/);
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  expect(pagina.url()).not.toMatch(/qx/i);
  expect(await pagina.title()).not.toMatch(/qx/i);
  pagina = null;
});

// ---------------------------------------------------------------------------------------------
// Apelido só com o filtro aplicado (M2)
// ---------------------------------------------------------------------------------------------
test('Registro sem filtro de apelido: sem coluna Apelido, sem apelido em nenhuma linha e sem texto que diga de quem é a linha', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: execucoesContrato(EXECS, PROJ90) }, '#/registro');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  expect(await page.locator('table.reg thead th').allTextContents()).toEqual(['Início', 'Agente', 'Projeto', 'Situação', 'Duração', 'Fim']);
  for (const tr of await page.locator('table.reg tbody tr').all()) {
    expect(await tr.locator('td').evaluateAll(tds => tds.map(t => t.getAttribute('data-r')))).toEqual(['Início', 'Agente', 'Projeto', 'Situação', 'Duração', 'Fim']);
  }
  expect(await ocorrenciasApelido(page)).toEqual([]);
  const texto = await page.locator('#painel-vg').innerText();
  expect(texto).not.toMatch(/de quem rodou|quem rodou|por pessoa|sem apelido/i);
  await expect(page.locator('.contador')).toHaveText('Mostrando 4 de 4 execuções');
  expect(chamadas('atividade_execucoes')[0].args.p_apelido).toBeNull();
});

test('Registro com filtro de apelido: coluna Apelido presente, página de 100, "sem apelido" quando vier vazio e a coluna some ao tirar o filtro', async ({ page }) => {
  const muitas = Array.from({ length: 130 }, (_, i) => exec('qa-revisor', i % 2 ? 'QXTucano' : 'qxtucano', i % 3 ? 'ok' : 'falhou', 20 + i));
  await entrar(page, GESTOR, { atividade_execucoes: execucoesContrato(muitas.concat([exec('devops', 'QXArara', 'ok', 999)]), PROJ90) }, '#/registro');
  await expect(page.locator('.contador')).toHaveText('Mostrando 100 de 131 execuções');
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(0);
  await page.getByLabel('Apelido (exato)').fill('QXTucano');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(100);
  expect(await page.locator('table.reg thead th').allTextContents()).toEqual(['Início', 'Agente', 'Projeto', 'Apelido', 'Situação', 'Duração', 'Fim']);
  await expect(page.locator('table.reg tbody tr').nth(0).locator('td[data-r="Apelido"]')).toHaveText('qxtucano');
  await expect(page.locator('table.reg tbody tr').nth(1).locator('td[data-r="Apelido"]')).toHaveText('QXTucano');
  expect(chamadas('atividade_execucoes').at(-1).args).toMatchObject({ p_apelido: 'QXTucano', p_cursor: null, p_limite: 100 });
  await page.getByRole('button', { name: 'Mostrar mais 100' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(130);
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(130);
  expect(chamadas('atividade_execucoes').at(-1).args).toMatchObject({ p_apelido: 'QXTucano', p_cursor: 'c64', p_limite: 100 });
  // sem contagem com o filtro
  expect(await page.locator('#painel-vg').innerText()).not.toMatch(/\b(100|130|131)\b/);
  // tirar o filtro: a coluna e os apelidos somem
  await page.getByRole('button', { name: 'Tirar o filtro de apelido' }).click();
  await expect(page.locator('.contador')).toHaveText('Mostrando 100 de 131 execuções');
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(0);
  expect(await ocorrenciasApelido(page)).toEqual([]);
});

test('Registro com filtro de apelido e linha sem apelido: célula "sem apelido" só dentro da coluna', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: a => (a.p_apelido
    ? { execucoes: [exec('qa-revisor', 'QXTucano', 'ok', 30), exec('qa-revisor', null, 'ok', 40)], tem_mais: false, proximo: null }
    : execucoesContrato(EXECS, PROJ90)(a)) }, '#/registro');
  await page.getByLabel('Apelido (exato)').fill('QXTucano');
  await page.getByLabel('Apelido (exato)').press('Enter');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(2);
  await expect(page.locator('table.reg tbody tr').nth(1).locator('td[data-r="Apelido"]')).toHaveText('sem apelido');
});

// ---------------------------------------------------------------------------------------------
// Projetos do filtro vindos das execuções
// ---------------------------------------------------------------------------------------------
test('Registro aberto direto: a lista de projetos vem de projetos_90_dias das execuções, sem chamar o resumo, e sobrevive a filtros e a "Limpar"', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: execucoesContrato(EXECS, PROJ90) }, '#/registro');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  const opcoes = () => page.getByLabel('Projeto').locator('option').allTextContents();
  await expect.poll(opcoes).toEqual(['Todos os projetos', 'Aferi', 'Lab Dame', '(outro)', '(sem projeto)']);
  expect(chamadas('atividade_resumo')).toHaveLength(0);
  await page.getByLabel('Projeto').selectOption('lab-dame');
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(2);
  expect(chamadas('atividade_execucoes')[1].args).toMatchObject({ p_projeto: 'lab-dame' });
  await expect(page.locator('table.reg tbody tr')).toHaveCount(1);
  await expect(page.getByLabel('Projeto')).toHaveValue('lab-dame');
  expect(await opcoes()).toEqual(['Todos os projetos', 'Aferi', 'Lab Dame', '(outro)', '(sem projeto)']);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(3);
  await expect(page.getByLabel('Projeto')).toHaveValue('');
  expect(await opcoes()).toEqual(['Todos os projetos', 'Aferi', 'Lab Dame', '(outro)', '(sem projeto)']);
});

test('Registro: projetos_90_dias com nome vazio ou lixo não quebra a lista (usa o identificador)', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: execucoesContrato(EXECS, [{ projeto: 'intranet', projeto_nome: null }, null, { projeto: 7 }, 'x', { projeto: 'aferi', projeto_nome: 'Aferi' }]) }, '#/registro');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  await expect.poll(() => page.getByLabel('Projeto').locator('option').allTextContents()).toEqual(['Todos os projetos', 'Aferi', 'intranet', '(outro)', '(sem projeto)']);
});

// ---------------------------------------------------------------------------------------------
// Pausa por inatividade (B3)
// ---------------------------------------------------------------------------------------------
const PAUSA = 'Atualização automática pausada por inatividade.';
// avança o relógio de 30 em 30 s, esperando cada atualização, até a faixa de pausa aparecer; devolve o tempo andado
async function ateAPausa(page, limiteMs) {
  const faixa = page.getByText(PAUSA);
  let andado = 0;
  while (!(await faixa.isVisible())) {
    const n = chamadas('atividade_resumo').length;
    await page.clock.runFor(30000);
    andado += 30000;
    await expect.poll(async () => chamadas('atividade_resumo').length > n || await faixa.isVisible()).toBe(true);
    if (andado > limiteMs) throw new Error('a atualização não pausou em ' + limiteMs / MIN + ' min');
  }
  return andado;
}

test('inatividade com relógio controlado: pausa depois de 15 min sem interação, mostra o aviso e retoma pelo botão "Retomar"', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  const andado = await ateAPausa(page, 20 * MIN);
  expect(andado).toBeGreaterThanOrEqual(15 * MIN);
  expect(andado).toBeLessThanOrEqual(16 * MIN);
  const antes = chamadas('atividade_resumo').length;
  // todas as automáticas foram com p_atualizacao verdadeiro; nenhuma depois da pausa
  expect(chamadas('atividade_resumo').slice(1).every(c => c.args.p_atualizacao === true)).toBe(true);
  await expect(page.getByRole('status').filter({ hasText: PAUSA })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retomar' })).toBeVisible();
  // os números continuam na tela, com a hora deles
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await page.clock.runFor(10 * MIN);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(antes);
  // "Retomar": atualiza na hora (pedido da pessoa) e volta ao ciclo de 30 s
  await page.getByRole('button', { name: 'Retomar' }).click();
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(antes + 1);
  expect(chamadas('atividade_resumo')[antes].args).toEqual({ p_dias: 30, p_atualizacao: false });
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Atualizar' })).toBeFocused();
  await expect(page.locator('p.sr[role="status"]')).toHaveText(/^Atividade atualizada às/);
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(antes + 2);
  expect(chamadas('atividade_resumo')[antes + 1].args.p_atualizacao).toBe(true);
});

test('inatividade: rolagem, tecla e clique retomam sozinhos; interação antes dos 15 min adia a pausa; "Atualizar" continua', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 });
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  // pausa e retoma pela rolagem
  await ateAPausa(page, 20 * MIN);
  let n = chamadas('atividade_resumo').length;
  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 200);
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
  expect(chamadas('atividade_resumo')[n].args.p_atualizacao).toBe(true);
  // tecla aos 10 min adia: sem pausa até 10 + 15 min
  for (let i = 0; i < 20; i++) {
    const k = chamadas('atividade_resumo').length;
    await page.clock.runFor(30000);
    await expect.poll(() => chamadas('atividade_resumo').length).toBe(k + 1);
  }
  await page.keyboard.press('Shift');
  const andado = await ateAPausa(page, 20 * MIN);
  expect(andado).toBeGreaterThanOrEqual(15 * MIN);
  // retoma pela tecla
  n = chamadas('atividade_resumo').length;
  await page.keyboard.press('Shift');
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
  // pausa de novo e "Atualizar" com o mouse: uma chamada só, manual, e o ciclo volta
  await ateAPausa(page, 20 * MIN);
  n = chamadas('atividade_resumo').length;
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
  expect(chamadas('atividade_resumo')[n].args.p_atualizacao).toBe(false);
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await page.clock.runFor(1500);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(n + 1);
  await page.clock.runFor(30000);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 2);
  // pausa de novo e retoma por um clique em qualquer ponto da página
  await ateAPausa(page, 20 * MIN);
  n = chamadas('atividade_resumo').length;
  await page.getByRole('heading', { name: /^Agentes nos últimos/ }).click();
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
});

test('inatividade: o foco que o próprio redesenho devolve ao cartão não conta como interação', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await page.getByRole('link', { name: /^QA:/ }).focus();
  const andado = await ateAPausa(page, 20 * MIN);
  expect(andado).toBeLessThanOrEqual(16 * MIN);
  // o foco continuou no cartão o tempo todo
  await expect(page.getByRole('link', { name: /^QA:/ })).toBeFocused();
});

test('inatividade: sair do Fluxo pausado e voltar começa de novo, sem a faixa', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo(), atividade_execucoes: execucoesContrato(EXECS, PROJ90) }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await ateAPausa(page, 20 * MIN);
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Fluxo' }).click();
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  const n = chamadas('atividade_resumo').length;
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
});

// ---------------------------------------------------------------------------------------------
// B4 (30 min sem uso encerram a sessão) junto com o Fluxo: a atualização automática não é uso
// ---------------------------------------------------------------------------------------------
const TEXTO_INATIVO = 'Por inatividade, a sua sessão foi encerrada. Entre de novo para continuar.';
// avança o relógio em passos, esperando o que cada passo dispara, até a sessão encerrar; devolve o tempo andado
async function ateEncerrar(page, passoMs, limiteMs, aCadaPasso) {
  const janela = page.getByRole('dialog', { name: 'A sua sessão terminou' });
  let andado = 0;
  while (!(await janela.isVisible())) {
    if (aCadaPasso) await aCadaPasso();
    await page.clock.runFor(passoMs);
    andado += passoMs;
    await assentar(page);
    if (andado > limiteMs) throw new Error('a sessão não encerrou em ' + limiteMs / MIN + ' min');
  }
  return andado;
}

test('B4 no Fluxo: aberto sem uso, pausa aos 15 min e a sessão encerra aos 30 min; as atualizações automáticas não contam como uso', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  const pausou = await ateAPausa(page, 20 * MIN);
  const automaticas = chamadas('atividade_resumo').filter(c => c.args.p_atualizacao === true).length;
  expect(automaticas).toBeGreaterThanOrEqual(25);
  const andado = pausou + await ateEncerrar(page, MIN, 20 * MIN);
  expect(andado).toBeGreaterThanOrEqual(30 * MIN);
  expect(andado).toBeLessThanOrEqual(32 * MIN);
  const janela = page.getByRole('dialog', { name: 'A sua sessão terminou' });
  await expect(janela).toContainText(TEXTO_INATIVO);
  expect(est.logout).toBe(1);
  await conferirArmazenamento(page, { vazio: true });
  // nada mais vai ao servidor, nem o Fluxo nem a vigilância
  const n = est.chamadas.length;
  await page.clock.runFor(10 * MIN);
  await assentar(page);
  expect(est.chamadas.length).toBe(n);
  expect(est.logout).toBe(1);
});

test('B4 no Fluxo: com o ciclo de 30 s armado (foco mantém o Fluxo ativo), nenhuma atualização sai enquanto o signOut está a caminho nem depois', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  // o logout fica pendurado até o teste soltar: é a janela entre o signOut sair e voltar
  // n: atualizações do Fluxo que chegaram ao servidor até o pedido de logout sair
  let soltar = null, n = -1;
  await page.route('**/auth/v1/logout**', route => new Promise(r => { n = chamadas('atividade_resumo').length; soltar = () => { r(); return route.fallback(); }; }));
  // foco mexido a cada 5 min: conta para a pausa do Fluxo (que nunca chega), não para o B4
  let k = 0;
  const mexerFoco = async () => { if (k++ % 10 === 0) await page.getByRole('link', { name: k % 20 === 1 ? /^QA:/ : /^UX\/UI:/ }).focus(); };
  let andado = 0;
  while (!soltar) {
    await mexerFoco();
    await page.clock.runFor(30000);
    andado += 30000;
    await assentar(page);
    if (andado > 35 * MIN) throw new Error('o encerramento não começou');
  }
  expect(andado).toBeGreaterThanOrEqual(30 * MIN);
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  expect(n).toBeGreaterThanOrEqual(55);
  // com o signOut a caminho (inclusive no resto da fatia de relógio em que ele saiu), o ciclo não dispara
  await page.clock.runFor(2 * MIN);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(n);
  soltar();
  await expect(page.getByRole('dialog', { name: 'A sua sessão terminou' })).toContainText(TEXTO_INATIVO);
  expect(est.logout).toBe(1);
  await conferirArmazenamento(page, { vazio: true });
  await page.clock.runFor(5 * MIN);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(n);
});

test('B4 no Fluxo: tecla real reinicia o relógio de 30 min e também tira a pausa de 15 min', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await ateAPausa(page, 20 * MIN);
  await page.clock.runFor(10 * MIN); // ~25 min parado
  await assentar(page);
  await page.keyboard.press('Shift');
  await expect(page.getByText(PAUSA)).toHaveCount(0);
  // depois da tecla, o Fluxo volta ao ciclo e pausa de novo aos 15 min; somados aos ~25 min
  // de antes, passaria dos 30 sem a tecla, mas a sessão continua
  await ateAPausa(page, 20 * MIN);
  await page.clock.runFor(5 * MIN);
  await assentar(page);
  await expect(page.getByRole('dialog', { name: 'A sua sessão terminou' })).toHaveCount(0);
  await expect(page.getByText(PAUSA)).toBeVisible();
  expect(est.logout).toBe(0);
  // e encerra 30 min depois da tecla, não antes
  const resto = await ateEncerrar(page, MIN, 15 * MIN);
  expect(resto).toBeGreaterThanOrEqual(5 * MIN);
  expect(est.logout).toBe(1);
});

// ---------------------------------------------------------------------------------------------
// Vitrine pelo adm_projetos
// ---------------------------------------------------------------------------------------------
for (const ligada of [true, false]) {
  test('administração: atividade na vitrine ' + (ligada ? 'ligada' : 'desligada') + ' vem de adm_projetos().vitrine_atividade, sem consultar a vitrine pública', async ({ page }) => {
    let estado = ligada;
    const proj = { id: 'aferi', nome: 'Aferi', repositorio_nome: 'org/aferi', repositorio_id: 11, repositorio_dono_id: 22, ramo: 'main', caminho: 'docs/backlog.md', ativo: true, vitrine_publica: false, pastas: [] };
    await entrar(page, ADMIN, {
      adm_projetos: () => ({ projetos: ligada ? [proj] : [], vitrine_atividade: estado }),
      // a vitrine pública diria o contrário: se a página a consultar, o teste falha
      vitrine: () => (estado ? { projetos: [] } : { projetos: [], atividade: { agora: [], hoje: [] } }),
      adm_vitrine_atividade: a => { estado = a.p_ligada; return { ok: true }; }
    });
    const vitrinesAntes = chamadas('vitrine').length;
    await page.getByRole('link', { name: 'Administração' }).click();
    const sw = page.getByRole('switch', { name: /Atividade na vitrine pública/ });
    await expect(sw).toHaveAttribute('aria-checked', String(ligada));
    await expect(sw).toContainText(ligada ? 'Sim' : 'Não');
    await expect(page.getByText('Conferindo a vitrine pública...')).toHaveCount(0);
    await sw.click();
    if (!ligada) await page.getByRole('dialog', { name: 'Ligar a atividade na vitrine pública?' }).getByRole('button', { name: 'Ligar' }).click();
    await expect(sw).toHaveAttribute('aria-checked', String(!ligada));
    // reabrir a aba: o estado novo vem do adm_projetos
    await page.getByRole('tab', { name: /Membros/ }).click();
    await page.getByRole('tab', { name: 'Projetos' }).click();
    await expect(page.getByRole('switch', { name: /Atividade na vitrine pública/ })).toHaveAttribute('aria-checked', String(!ligada));
    expect(chamadas('vitrine')).toHaveLength(vitrinesAntes);
  });
}

// ---------------------------------------------------------------------------------------------
// Estado vazio: como ligar o envio
// ---------------------------------------------------------------------------------------------
test('sem nenhuma execução: explica que o envio vem ligado, que precisa do Node.js 18 e de onde sai o apelido; não pede chave nem endereço', async ({ page }) => {
  const nada = resumo({ agentes: [], projetos: [], envio: { primeiro_aviso_em: null, ultimo_aviso_em: null }, alertas: { limite: [], dias_sem_aviso: null } });
  await entrar(page, GESTOR, { atividade_resumo: nada }, '#/fluxo');
  await expect(page.getByRole('heading', { name: 'Ainda não chegou nenhuma execução' })).toBeVisible();
  const p = page.getByText(/^O envio vem ligado por padrão no agentes-realbem/);
  await expect(p).toHaveText('O envio vem ligado por padrão no agentes-realbem e precisa do Node.js 18 ou mais novo na máquina. O apelido é a parte antes do @ do e-mail da conta do Claude e pode ser trocado na configuração do plugin. Para trocar o apelido, desligar o envio ou conferir o que é mandado, veja a seção "Painel de atividade" no README do plugin agentes-realbem.');
  const texto = await page.locator('#painel-vg').innerText();
  expect(texto).not.toMatch(/endereço|URL|https?:|dados de envio|chave/i);
});

// ---------------------------------------------------------------------------------------------
// Situações "falhou" e "interrompido"
// ---------------------------------------------------------------------------------------------
test('falhou e interrompido: cartão "Não concluídas", cartão do agente, por projeto e Registro com selo, duração, fim e filtro', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo({ projetos_90_dias: PROJ90 }), atividade_execucoes: execucoesContrato(EXECS, PROJ90) }, '#/fluxo');
  const nao = cartaoNum(page, 'Não concluídas');
  await expect(nao.locator('.valor')).toHaveText('3');
  await expect(nao).toContainText('Falhou 2 · Interrompidas 1 · Sem sinal 0');
  await expect(cartaoNum(page, 'Concluídas')).toContainText('Das 6 que terminaram');
  const card = page.getByRole('link', { name: /^QA: 6 execuções nos últimos 30 dias, 3 concluídas, 3 não concluídas\./ });
  await expect(card).toBeVisible();
  await expect(card.locator('dl')).toContainText('Não concluídas3');
  const linhaProj = page.locator('section[aria-labelledby="projetos-ativ-t"] tbody tr').first();
  await expect(linhaProj.locator('td[data-r="Não concluídas"]')).toHaveText('3');
  // Registro: o cartão leva já filtrado pelo agente
  await card.click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(2);
  const falhou = page.locator('table.reg tbody tr').filter({ has: page.locator('.selo.x-falhou') });
  await expect(falhou.locator('td[data-r="Situação"]')).toHaveText('✕Falhou');
  await expect(falhou.locator('td[data-r="Duração"]')).toHaveText('5 min');
  await expect(falhou.locator('td[data-r="Fim"]')).toHaveText(/^\d{2}:\d{2}$|^\d{2}\/\d{2} \d{2}:\d{2}$/);
  // tirar o agente e filtrar só as interrompidas
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  for (const s of ['Rodando', 'Concluída', 'Falhou', 'Sem sinal']) await page.locator('label.ficha').filter({ hasText: s }).click();
  await expect.poll(() => chamadas('atividade_execucoes').at(-1).args.p_situacoes).toEqual(['interrompido']);
  await expect(page.locator('table.reg tbody tr')).toHaveCount(1);
  const inter = page.locator('table.reg tbody tr').first();
  await expect(inter.locator('td[data-r="Situação"]')).toHaveText('■Interrompida');
  await expect(inter.locator('td[data-r="Agente"]')).toHaveText('Dev Backend/DBA');
  await expect(inter.locator('td[data-r="Duração"]')).toHaveText('5 min');
  // selo com ícone e texto (não só cor) e cores diferentes das de "Concluída"
  const cores = await page.evaluate(() => {
    const cor = c => { const e = document.createElement('span'); e.className = 'selo ' + c; document.body.append(e); const v = getComputedStyle(e).color; e.remove(); return v; };
    return [cor('x-ok'), cor('x-falhou'), cor('x-interrompido')];
  });
  expect(new Set(cores).size).toBe(3);
});

test('inatividade em 360 px: faixa de pausa sem rolagem lateral e "Retomar" com área de toque de 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await ateAPausa(page, 20 * MIN);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const alt = await page.getByRole('button', { name: 'Retomar' }).evaluate(b => b.getBoundingClientRect().height);
  expect(alt).toBeGreaterThanOrEqual(44);
  // pelo teclado: Tab até o botão não retoma; Enter retoma
  await page.getByRole('button', { name: 'Retomar' }).focus();
  await expect(page.getByText(PAUSA)).toBeVisible();
  const n = chamadas('atividade_resumo').length;
  await page.keyboard.press('Enter');
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
  expect(chamadas('atividade_resumo')[n].args.p_atualizacao).toBe(false);
  await expect(page.getByRole('button', { name: 'Atualizar' })).toBeFocused();
});

test('inatividade: esconder e mostrar a aba do navegador com a atualização pausada não retoma sozinho', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, '#/fluxo', true);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('6');
  await ateAPausa(page, 20 * MIN);
  const n = chamadas('atividade_resumo').length;
  const aba = o => page.evaluate(x => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => x });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (x ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, o);
  await aba(true);
  await page.clock.runFor(2 * MIN);
  await aba(false);
  await page.clock.runFor(2 * MIN);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(n);
  await expect(page.getByText(PAUSA)).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// Alerta do teto diário (contrato final: alertas.limite[].tipo = "diario")
// ---------------------------------------------------------------------------------------------
for (const quem of ['gestor', 'administrador']) {
  test('Fluxo do ' + quem + ': teto diário atingido tem texto próprio, sem apelido nem origem, e acende a marca da aba', async ({ page }) => {
    const al = { limite: [{ tipo: 'diario', vezes: 2, primeira_em: iso(3 * D), ultima_em: iso(D) }], dias_sem_aviso: 0 };
    await entrar(page, quem === 'gestor' ? GESTOR : ADMIN, { atividade_resumo: resumo({ alertas: al }) }, '#/fluxo');
    const faixa = page.locator('.faixa.atencao').filter({ hasText: 'O teto diário de execuções novas foi atingido.' });
    await expect(faixa).toHaveCount(1);
    await expect(faixa).toContainText('Aconteceu 2 vezes nos últimos 7 dias, a última em ');
    await expect(faixa).toContainText('os números estão abaixo do real');
    const t = await faixa.innerText();
    expect(t).not.toMatch(/apelido|origem|limite por/i);
    if (quem === 'administrador') expect(t).toContain('Avalie trocar a chave de envio.');
    else expect(t).not.toContain('Avalie trocar a chave');
    // só uma faixa de limite: o teto diário não vira "limite por diario"
    await expect(page.locator('.faixa.atencao')).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
  });
}
