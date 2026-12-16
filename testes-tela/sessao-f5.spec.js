// Sessão que sobrevive ao F5 e acaba ao fechar a aba (decisão de 16/12/2026).
// A sessão do Supabase fica no sessionStorage desta aba, numa chave só; nada mais vai para o armazenamento.
// Supabase simulado; dados fictícios.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, conferirArmazenamento, sessaoGuardada, CHAVE, CHAVE_USO, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const agoraIso = d => new Date(Date.now() - (d || 0) * 86400000).toISOString();
const copia = () => ({ ultima_tentativa: { em: agoraIso(2), resultado: 'aceita', motivo: null, commit: 'abcdef1234567890' }, ultima_copia: { em: agoraIso(2), commit: 'abcdef1234567890' }, dias_desde_ultima_copia: 2, alertas: [] });
const projeto = (id, nome) => ({ id, nome, vitrine_publica: false, ve_seguranca: false, copia: copia() });
const item = (id, extra) => Object.assign({ id, grupo: 'Pendências do produto', titulo: 'Item ' + id, descricao: null, origem: null, depende_de: null,
  prioridade: 2, prioridade_motivo: null, prazo: null, situacao_texto: 'Aberto', situacao: 'aberto', concluido_em: null, referencia: null, classe: 'normal', sumiu: false }, extra || {});
const BACKLOG = {
  projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [], atualizado_no_arquivo: '14/12/2026', caminho: 'docs/backlog.md' },
  ve_seguranca: false, copia: copia(), passos: [{ ordem: 1, texto: 'Fechar o BL-1', classe: 'normal', item_ref: 'BL-1' }],
  itens: [item('BL-1', { titulo: 'Corrigir o filtro de datas' }), item('BL-2', { titulo: 'Item já feito', situacao: 'concluido', concluido_em: '10/12/2026' })]
};
const MEUS = { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] };

let pagina, est;
async function abrir(page, cenario) {
  pagina = page;
  est = await montar(page, Object.assign({ fatores: [FATOR], rpc: { meus_projetos: MEUS, backlog: BACKLOG } }, cenario || {}));
  await page.goto(PAGINA + ((cenario && cenario.hash) || ''));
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
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  pagina = null;
});

test('F5 mantém o login e a rota, confere a sessão no servidor e não guarda filtros', async ({ page }) => {
  await abrir(page);
  await expect(page.getByText('Por segurança, a sessão fica só nesta aba e termina depois de 30 minutos sem uso. Ao fechar a aba, você entra de novo.')).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await entrarCompleto(page);
  // enquanto logado: só a chave da página, com a sessão aal2
  const a = await conferirArmazenamento(page);
  expect(a.sessao.sort()).toEqual([CHAVE, CHAVE_USO]);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  const rota = page.url();
  expect(rota).toMatch(/#\/projeto\/rudder-pm/);
  const userAntes = est.consultasUser || 0;
  const meusAntes = est.chamadas.filter(c => c.nome === 'meus_projetos').length;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  expect(page.url()).toBe(rota);
  await expect(page.getByRole('heading', { name: 'Entrar' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toHaveCount(0);
  // conferida no servidor: o login (/user) e o banco (meus_projetos) de novo
  expect((est.consultasUser || 0)).toBeGreaterThan(userAntes);
  expect(est.chamadas.filter(c => c.nome === 'meus_projetos').length).toBeGreaterThan(meusAntes);
  // nada além da sessão: o filtro "Concluído" ligado antes do F5 volta ao padrão
  await expect(page.getByText(/Mostrando 1 de 2 itens/)).toBeVisible();
  await page.getByText('Concluído', { exact: true }).click();
  await expect(page.getByText(/Mostrando 2 de 2 itens/)).toBeVisible();
  const guardado = await sessaoGuardada(page);
  expect(guardado).not.toContain('concluido');
  expect(guardado).not.toContain('rudder-pm');
  await page.reload();
  await expect(page.getByText(/Mostrando 1 de 2 itens/)).toBeVisible();
  // a visão geral também volta
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Visão geral' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
});

test('sessão aal1 restaurada pede o código, sem chamar o banco', async ({ page }) => {
  await abrir(page);
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  expect(JSON.parse(await sessaoGuardada(page)).access_token).toBeTruthy();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toHaveCount(0);
  expect(est.chamadas.filter(c => c.nome === 'meus_projetos')).toEqual([]);
  // o código leva ao painel e, daí em diante, o F5 mantém
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
});

test('sessão vencida que não renova: volta à entrada com aviso e limpa a aba', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  est.refreshFalha = true;
  await page.evaluate(k => { const v = JSON.parse(sessionStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) - 60; sessionStorage.setItem(k, JSON.stringify(v)); }, CHAVE);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'A sua sessão terminou' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('sessão que o servidor não reconhece mais: volta à entrada e limpa a aba', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  est.sessaoEncerrada = true;
  const meusAntes = est.chamadas.filter(c => c.nome === 'meus_projetos').length;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'A sua sessão terminou' })).toBeVisible();
  expect(est.chamadas.filter(c => c.nome === 'meus_projetos').length).toBe(meusAntes);
  await conferirArmazenamento(page, { vazio: true });
});

test('sem conexão ao conferir a sessão: mensagem, "Tentar de novo" e "Sair" limpa', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  est.userRede = true;
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível conferir a sua sessão: sem conexão com o servidor.' })).toBeVisible();
  est.userRede = false;
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  est.userRede = true;
  await page.reload();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('"Sair" limpa a aba e o F5 seguinte pede entrada', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByText('A sua sessão terminou')).toHaveCount(0);
});

test('"Sair" sem internet: a aba fica limpa do mesmo jeito', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  await page.route('**/auth/v1/logout**', r => r.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('"A sua sessão terminou": a aba é limpa já com a janela aberta, e o F5 pede entrada', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: MEUS, backlog: () => ({ __status: 401, body: { code: 'PGRST303', message: 'JWT expired' } }) } });
  await entrarCompleto(page);
  est.refreshFalha = true;
  await page.getByRole('link', { name: /Aferi/ }).click();
  await expect(page.getByRole('dialog', { name: 'A sua sessão terminou' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload(); // F5 em vez de "Entrar de novo"
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('acesso negado no meio do uso: aba limpa, "Conferir de novo" segue funcionando e o F5 pede entrada', async ({ page }) => {
  let negar = false;
  await abrir(page, { rpc: { meus_projetos: () => (negar ? { erro: 'acesso_negado' } : MEUS), backlog: () => (negar ? { erro: 'acesso_negado' } : BACKLOG) } });
  await entrarCompleto(page);
  negar = true;
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: /O seu acesso ao painel não está liberado/ })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  // a sessão continua na memória para as ações desta tela
  negar = false;
  await page.getByRole('button', { name: 'Conferir de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  // e não volta para a aba: o F5 pede entrada
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('acesso negado logo depois do código: F5 pede entrada de novo', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { erro: 'acesso_negado' } } });
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: /O seu acesso ao painel não está liberado/ })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('"Apagar o autenticador e cadastrar outro": nada da sessão fica na aba durante o novo cadastro', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { erro: 'acesso_negado' } } });
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: /O seu acesso ao painel não está liberado/ })).toBeVisible();
  await page.getByText('Precisa cadastrar o autenticador de novo?').click();
  await page.getByRole('button', { name: 'Apagar o autenticador e cadastrar outro' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar e cadastrar outro' }).click();
  await expect(page.getByRole('heading', { name: 'Cadastrar o autenticador' })).toBeVisible();
  expect(est.apagados).toEqual([FATOR.id]);
  await conferirArmazenamento(page, { vazio: true });
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: /Autenticador cadastrado/ })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('"Voltar" na tela do código limpa a aba', async ({ page }) => {
  await abrir(page);
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('outra aba não leva a sessão; nenhuma mensagem de sessão sai para outras abas da mesma origem', async ({ page, context }) => {
  pagina = page;
  est = await montar(page, { noContexto: true, fatores: [FATOR], rpc: { meus_projetos: MEUS, backlog: BACKLOG } });
  // aba "espiã" da mesma origem, ouvindo o canal que o supabase-js usaria (nome = storageKey)
  const espia = await context.newPage();
  await espia.goto(PAGINA + 'config.js');
  await espia.evaluate(k => { window.__msgs = []; const c = new BroadcastChannel(k); c.onmessage = e => window.__msgs.push(JSON.stringify(e.data)); }, CHAVE);
  await page.goto(PAGINA);
  await entrarCompleto(page);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();

  // aba nova no mesmo navegador (digitar o endereço, abrir pelo favorito): sem sessão
  const outra = await context.newPage();
  await outra.goto(PAGINA + '#/projeto/rudder-pm');
  await expect(outra.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(outra, { vazio: true });
  // Ctrl/Cmd+clique num link da página (abre aba nova sem opener): sem sessão
  const [porClique] = await Promise.all([context.waitForEvent('page'), page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Visão geral' }).click({ modifiers: ['ControlOrMeta'] })]);
  await porClique.waitForLoadState();
  await expect(porClique.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(porClique, { vazio: true });

  // controle positivo: o canal funciona (uma mensagem de teste chega à espiã)
  await page.evaluate(k => new BroadcastChannel(k).postMessage('controle'), CHAVE);
  await expect.poll(() => espia.evaluate(() => window.__msgs.length)).toBe(1);
  // sair também não avisa ninguém
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await page.waitForTimeout(200);
  expect(await espia.evaluate(() => window.__msgs)).toEqual(['"controle"']);
  await conferirArmazenamento(page, { vazio: true });
  // a aba "outra" continua sem sessão, e não recebeu aviso de sessão terminada
  await expect(outra.getByRole('dialog', { name: 'A sua sessão terminou' })).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// Parecer de Segurança de 16/12/2026: a sessão guardada só vale num F5, e 30 minutos sem uso
// encerram a sessão no servidor (B4).
// ---------------------------------------------------------------------------------------------
const tipoNav = p => p.evaluate(() => performance.getEntriesByType('navigation')[0].type);
const MIN = 60 * 1000;
// O relógio controlável do Playwright troca o window.performance por um falso, em que
// getEntriesByType devolve [] (a página trata como "não é F5"). Aqui o falso passa a ler o
// tipo de navegação verdadeiro, guardado antes de o relógio entrar; o resto segue controlado.
async function instalarRelogio(page) {
  await page.addInitScript(() => { const real = performance; const f = real.getEntriesByType.bind(real); Object.defineProperty(window, '__tipoNavReal', { value: f }); });
  await page.clock.install();
  await page.addInitScript(() => { try { performance.getEntriesByType = t => window.__tipoNavReal(t); } catch (e) { /* segue */ } });
}
const TEXTO_INATIVO = 'Por inatividade, a sua sessão foi encerrada. Entre de novo para continuar.';
function vigiarLogout(page) {
  const urls = [];
  page.on('request', r => { if (r.url().includes('/auth/v1/logout')) urls.push(r.url()); });
  return urls;
}
async function encerradaPorInatividade(page, logouts, antes) {
  const j = page.getByRole('dialog', { name: 'A sua sessão terminou' });
  await expect(j).toBeVisible();
  await expect(j.getByText(TEXTO_INATIVO)).toBeVisible();
  await expect.poll(() => logouts.length).toBe(antes + 1);
  expect(logouts[logouts.length - 1]).toContain('scope=local');
  await conferirArmazenamento(page, { vazio: true });
  // "Entrar de novo" leva à entrada, sem sessão
  await j.getByRole('button', { name: 'Entrar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
}

test('F5 é "reload" e mantém a sessão; navegação comum na mesma aba apaga e pede entrada', async ({ page }) => {
  await abrir(page);
  expect(await tipoNav(page)).toBe('navigate');
  await entrarCompleto(page);
  await page.reload();
  expect(await tipoNav(page)).toBe('reload');
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  // outra página da mesma origem na mesma aba e, depois, o endereço do painel de novo (link, favorito, digitado)
  await page.goto(PAGINA + 'config.js');
  await page.goto(PAGINA + '#/projeto/rudder-pm');
  expect(await tipoNav(page)).toBe('navigate');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await page.reload(); // e o F5 seguinte também não traz nada
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('"Voltar" (back_forward) apaga a sessão da aba e pede entrada', async ({ page }) => {
  await abrir(page);
  await entrarCompleto(page);
  await page.goto(PAGINA + 'config.js');
  await page.goBack();
  expect(await tipoNav(page)).toBe('back_forward');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  // "Avançar" e "Voltar" de novo também não trazem a sessão
  await page.goForward();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('página devolvida pelo "Voltar" sem recarregar (cache de ida e volta): encerra no servidor e pede entrada', async ({ page }) => {
  // o Chromium do Playwright desliga esse cache; o evento pageshow com persisted é simulado
  const logouts = vigiarLogout(page);
  await abrir(page);
  await entrarCompleto(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'A sua sessão terminou' })).toBeVisible();
  await expect.poll(() => logouts.length).toBe(1);
  await conferirArmazenamento(page, { vazio: true });
});

test('aba aberta por window.open recebe a cópia da sessão e apaga antes de usar', async ({ page, context }) => {
  pagina = page;
  est = await montar(page, { noContexto: true, fatores: [FATOR], rpc: { meus_projetos: MEUS, backlog: BACKLOG } });
  // registra, antes do script da página, se a chave chegou na aba nova
  await context.addInitScript(k => { window.__chaveNoInicio = sessionStorage.getItem(k) !== null; }, CHAVE);
  await page.goto(PAGINA);
  await entrarCompleto(page);
  const [nova] = await Promise.all([context.waitForEvent('page'), page.evaluate(() => { window.open(location.href); })]);
  await nova.waitForLoadState();
  expect(await nova.evaluate(() => window.__chaveNoInicio)).toBe(true); // o Chromium copia o sessionStorage
  expect(await tipoNav(nova)).toBe('navigate');
  await expect(nova.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(nova, { vazio: true });
  // a aba original segue com a sessão
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await conferirArmazenamento(page);
});

test('navegador sem a API de navegação: vale como "não é F5" e pede entrada', async ({ page }) => {
  await page.addInitScript(() => { try { Object.defineProperty(Performance.prototype, 'getEntriesByType', { value: undefined, configurable: true }); } catch (e) { /* segue */ } });
  await abrir(page);
  await entrarCompleto(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('30 minutos sem interação encerram a sessão no servidor; interação antes disso adia', async ({ page }) => {
  const logouts = vigiarLogout(page);
  await instalarRelogio(page);
  await abrir(page);
  await entrarCompleto(page);
  const guardado = Number(await page.evaluate(k => sessionStorage.getItem(k), CHAVE_USO));
  expect(guardado).toBeGreaterThan(0);
  await page.clock.fastForward(29 * MIN);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // roda do mouse conta como uso e grava o horário na aba
  await page.mouse.move(100, 200);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => Number(await page.evaluate(k => sessionStorage.getItem(k), CHAVE_USO))).toBeGreaterThanOrEqual(guardado + 29 * MIN);
  await page.clock.fastForward(29 * MIN);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // tecla também conta
  await page.keyboard.press('Shift');
  await page.clock.fastForward(29 * MIN);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(logouts).toEqual([]);
  await page.clock.fastForward(2 * MIN);
  await encerradaPorInatividade(page, logouts, 0);
});

test('o que não é interação da pessoa não adia: troca de rota por script, chamadas ao banco e evento sintético', async ({ page }) => {
  const logouts = vigiarLogout(page);
  await instalarRelogio(page);
  await abrir(page);
  await entrarCompleto(page);
  await page.clock.fastForward(20 * MIN);
  const meusAntes = est.chamadas.length;
  // como uma atualização automática: carrega dados do banco sem a pessoa tocar na página
  await page.evaluate(() => { location.hash = '#/projeto/rudder-pm'; });
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  expect(est.chamadas.length).toBeGreaterThan(meusAntes);
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  });
  await page.clock.fastForward(11 * MIN);
  await encerradaPorInatividade(page, logouts, 0);
});

test('o F5 não zera o relógio: 20 minutos antes do F5 e 11 depois encerram', async ({ page }) => {
  const logouts = vigiarLogout(page);
  await instalarRelogio(page);
  await abrir(page);
  await entrarCompleto(page);
  await page.clock.fastForward(20 * MIN);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.clock.fastForward(11 * MIN);
  await encerradaPorInatividade(page, logouts, 0);
});

test('F5 depois de 30 minutos parado encerra a sessão no servidor e limpa a aba', async ({ page }) => {
  const logouts = vigiarLogout(page);
  await instalarRelogio(page);
  await abrir(page);
  await entrarCompleto(page);
  // o tempo passa com a aba sem rodar o relógio (como num computador suspenso) e a pessoa aperta F5
  // (setSystemTime muda a hora sem disparar os temporizadores da página)
  await page.clock.setSystemTime(Date.now() + 31 * MIN);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toHaveCount(0);
  expect(est.chamadas.filter(c => c.nome === 'meus_projetos').length).toBe(1); // só a da entrada
  await encerradaPorInatividade(page, logouts, 0);
});

test('sessão guardada sem o horário do último uso vale como vencida no F5', async ({ page }) => {
  const logouts = vigiarLogout(page);
  await abrir(page);
  await entrarCompleto(page);
  await page.evaluate(k => sessionStorage.removeItem(k), CHAVE_USO);
  await page.reload();
  await encerradaPorInatividade(page, logouts, 0);
});
