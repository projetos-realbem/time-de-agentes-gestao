// Sessão que sobrevive ao F5 e acaba ao fechar a aba (decisão de 16/12/2026).
// A sessão do Supabase fica no sessionStorage desta aba, numa chave só; nada mais vai para o armazenamento.
// Supabase simulado; dados fictícios.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, conferirArmazenamento, sessaoGuardada, CHAVE, PAGINA, CODIGO } = require('./simulador');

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
  await expect(page.getByText('Por segurança, a sessão fica só nesta aba: ao fechar a aba, você entra de novo.')).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
  await entrarCompleto(page);
  // enquanto logado: só a chave da página, com a sessão aal2
  const a = await conferirArmazenamento(page);
  expect(a.sessao).toEqual([CHAVE]);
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
