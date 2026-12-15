// Testes de tela da página de gestão (fase 1). Supabase simulado; dados fictícios.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { montar, entrarComSenha, armazenamento, PAGINA, USER_ID, CODIGO } = require('./simulador');

const OUTRO = '00000000-0000-4000-8000-000000000002';
const NOVO = '00000000-0000-4000-8000-000000000003';
const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const agoraIso = (diasAtras) => new Date(Date.now() - (diasAtras || 0) * 86400000).toISOString();
const copia = (dias, alertas) => ({
  ultima_tentativa: { em: agoraIso(dias), resultado: 'aceita', motivo: null, commit: 'abcdef1234567890abcdef1234567890abcdef12' },
  ultima_copia: { em: agoraIso(dias), commit: 'abcdef1234567890abcdef1234567890abcdef12' },
  dias_desde_ultima_copia: dias, alertas: alertas || []
});
const projeto = (id, nome, extra) => Object.assign({ id, nome, vitrine_publica: false, ve_seguranca: false, copia: copia(2) }, extra || {});
const item = (id, extra) => Object.assign({ id, grupo: 'Pendências do produto', titulo: 'Item ' + id, descricao: null, origem: null, depende_de: null,
  prioridade: 2, prioridade_motivo: null, prazo: null, situacao_texto: 'Aberto', situacao: 'aberto', concluido_em: null, referencia: null, classe: 'normal', sumiu: false }, extra || {});

const ITENS = [
  item('BL-1', { titulo: 'Corrigir o filtro de datas', prioridade: 1, descricao: 'Texto <b>com marcação</b> que deve aparecer como texto', prazo: '20/12/2026' }),
  item('BL-2', { titulo: 'Revisar a ajuda', prioridade: 3, situacao: 'andamento' }),
  item('BL-3', { titulo: 'Item já feito', situacao: 'concluido', concluido_em: '10/12/2026' }),
  item('BL-4', { grupo: 'Melhorias', titulo: 'Exportar relatório', prioridade: null }),
  item('BL-5', { grupo: 'Melhorias', titulo: 'Título neutro de segurança', classe: 'seguranca', prioridade: 1, descricao: 'NAO-DEVE-APARECER', origem: 'NAO-DEVE-APARECER-2', depende_de: 'Dev Backend' }),
];
const backlogResp = (extra) => Object.assign({
  projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [{ nivel: 1, texto: 'Bloqueia o uso' }], atualizado_no_arquivo: '14/12/2026', caminho: 'docs/backlog.md' },
  ve_seguranca: true, copia: copia(2), itens: ITENS, passos: [{ ordem: 1, texto: 'Fechar o BL-1', classe: 'normal', item_ref: 'BL-1' }, { ordem: 2, texto: null, classe: 'seguranca', item_ref: 'BL-5' }]
}, extra || {});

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
}

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // 7.1: nada criado no armazenamento do navegador
  const a = await armazenamento(pagina);
  expect(a).toEqual({ local: [], sessao: [], idb: [], cookies: '' });
  // 7.3: nenhuma violação da política de conteúdo
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  // todas as chamadas ao banco foram ao schema da gestão
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  pagina = null;
});

test('entrada: senha errada, código errado e código certo levam aos projetos', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] } } });
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Informe o e-mail.')).toBeVisible();
  await entrarComSenha(page, 'senha-errada');
  await expect(page.getByRole('alert').filter({ hasText: 'E-mail ou senha incorretos.' })).toBeVisible();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('');
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  // colar com espaço: aceita e envia sozinho ao completar 6 números
  await page.getByLabel('Código').fill('000000');
  await expect(page.getByText(/Código incorreto ou vencido/)).toBeVisible();
  await expect(page.getByLabel('Código')).toHaveValue('');
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Projetos' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Rudder PM/ })).toBeVisible();
  await expect(page.getByText('Cópia de').first()).toBeVisible();
  await expect(page).toHaveTitle('Projetos · Time de agentes');
  // recarregar pede entrada de novo (sessão só na memória)
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('mais de um autenticador: bloqueio sem desafiar nenhum', async ({ page }) => {
  await abrir(page, { fatores: [FATOR, Object.assign({}, FATOR, { id: '00000000-0000-4000-8000-0000000000e2' })] });
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: /Acesso bloqueado por segurança/ })).toBeVisible();
});

test('cadastro do autenticador: desfaz sobra, mostra QR e espera a ativação', async ({ page }) => {
  let ativado = false;
  await abrir(page, {
    fatores: [{ id: '00000000-0000-4000-8000-0000000000d9', factor_type: 'totp', status: 'unverified', friendly_name: 'Painel antigo' }],
    rpc: { meus_projetos: () => (ativado ? { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] } : { erro: 'acesso_negado' }) }
  });
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Cadastrar o autenticador' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR code para cadastrar o autenticador' })).toBeVisible();
  expect(est.apagados).toEqual(['00000000-0000-4000-8000-0000000000d9']);
  await expect(page.getByText('ABCD EFGH IJKL MNOP')).toBeVisible();
  const nome = est.enrolls[0].friendly_name;
  expect(nome).toMatch(/^Painel \d{2}\/\d{2} \d{2}:\d{2}$/);
  expect(nome).not.toContain('@');
  // sem prazo de 15 minutos (decisão de 15/12/2026)
  await expect(page.getByText(/15 minutos|Ativar até/)).toHaveCount(0);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: /Autenticador cadastrado/ })).toBeVisible();
  await expect(page.getByText(nome, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Já fui ativado, entrar no painel' }).click();
  await expect(page.getByText('O acesso ainda não foi ativado. Confira com o administrador e clique de novo.')).toBeVisible();
  ativado = true;
  await page.getByRole('button', { name: 'Já fui ativado, entrar no painel' }).click();
  await expect(page.getByRole('heading', { name: 'Projetos' })).toBeVisible();
});

test('acesso negado depois do código: tela de acesso não liberado', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { erro: 'acesso_negado' } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: /O seu acesso ao painel não está liberado/ })).toBeVisible();
});

test('backlog: um projeto só abre direto; filtros, contador, abas e detalhe sem id no endereço', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: backlogResp(), historico_item: { historico: [{ em: agoraIso(3), campo: 'situacao', anterior: 'aberto', novo: 'andamento', commit: '1234567890abcdef' }] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/projeto\/rudder-pm$/);
  // padrão: sem os concluídos
  await expect(page.getByText('Mostrando 4 de 5 itens')).toBeVisible();
  await expect(page.getByRole('button', { name: /Item já feito/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Limpar filtros' })).toBeHidden();
  await page.getByText('Concluído', { exact: true }).click();
  await expect(page.getByText('Mostrando 5 de 5 itens')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Prioridade 1' }).uncheck({ force: true });
  await expect(page.getByText('Mostrando 3 de 5 itens')).toBeVisible();
  await page.getByLabel('Grupo').selectOption('Melhorias');
  await expect(page.getByText('Mostrando 1 de 5 itens')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar filtros' }).first().click();
  await expect(page.getByText('Mostrando 4 de 5 itens')).toBeVisible();
  // texto do banco é texto: a marcação aparece como está
  await page.getByRole('button', { name: /Corrigir o filtro de datas/ }).click();
  await expect(page.getByRole('heading', { name: 'Corrigir o filtro de datas', level: 2 })).toBeFocused();
  await expect(page.getByText('Texto <b>com marcação</b> que deve aparecer como texto')).toBeVisible();
  await expect(page).toHaveURL(/#\/projeto\/rudder-pm$/);
  await expect(page).toHaveTitle('Rudder PM · Time de agentes');
  await page.getByRole('button', { name: 'Mostrar o histórico' }).click();
  await expect(page.getByText('Situação: Aberto → Em andamento.')).toBeVisible();
  expect(est.chamadas.find(c => c.nome === 'historico_item').args).toEqual({ p_projeto: 'rudder-pm', p_item: 'BL-1' });
  await page.keyboard.press('Escape');
  await expect(page.locator('#painel-item')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Corrigir o filtro de datas/ })).toBeFocused();
  // abas por teclado; backlog() chamado uma vez só
  await page.getByRole('tab', { name: /Itens/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#\/projeto\/rudder-pm\/passos$/);
  await expect(page.getByText('Passo ligado a um item de segurança. O detalhe está no repositório.')).toBeVisible();
  expect(est.chamadas.filter(c => c.nome === 'backlog').length).toBe(1);
});

test('item de segurança: só título neutro, prioridade, prazo e situação', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: backlogResp() } });
  await entrarCompleto(page);
  const linha = page.getByRole('button', { name: /Título neutro de segurança/ });
  await expect(linha.locator('.selo.seg')).toHaveText(/Segurança/);
  await linha.click();
  await expect(page.getByText(/Item de segurança: aqui aparecem só o título neutro/)).toBeVisible();
  await expect(page.getByText(/NAO-DEVE-APARECER/)).toHaveCount(0);
  await expect(page.locator('#painel-item')).toContainText('Dev Backend');
});

test('exportação CSV: chamada nova registrada e proteção contra fórmula', async ({ page }) => {
  const perigosos = [item('BL-9', { titulo: '=HYPERLINK("http://example.com","x")', descricao: '+SOMA(1;2)', origem: '@cmd', referencia: '-1', depende_de: 'com "aspas"' })];
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: (a) => backlogResp({ itens: ITENS.concat(perigosos) }) } });
  await entrarCompleto(page);
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Exportar o backlog de Rudder PM' })).toBeVisible();
  await page.getByLabel(/Todos os 6 itens do projeto/).check();
  const [baixa] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar a planilha' }).click()]);
  expect(baixa.suggestedFilename()).toMatch(/^backlog-rudder-pm-\d{4}-\d{2}-\d{2}\.csv$/);
  const txt = fs.readFileSync(await baixa.path(), 'utf8');
  expect(txt.charCodeAt(0)).toBe(0xFEFF);
  expect(txt).toContain('\r\n');
  expect(txt).toContain('"Id";"Grupo";"Título"');
  expect(txt).toContain('"\'=HYPERLINK(""http://example.com"",""x"")"');
  expect(txt).toContain('"\'+SOMA(1;2)"');
  expect(txt).toContain('"\'@cmd"');
  expect(txt).toContain('"\'-1"');
  expect(txt).toContain('"com ""aspas"""');
  expect(txt).not.toContain('NAO-DEVE-APARECER');
  const exp = est.chamadas.filter(c => c.nome === 'backlog');
  expect(exp.length).toBe(2);
  expect(exp[1].args).toEqual({ p_projeto: 'rudder-pm', p_exportacao: true });
  await expect(page.getByText(/Planilha baixada: backlog-rudder-pm-/)).toBeVisible();
});

test('aviso de cópia parada a partir de 30 dias', async ({ page }) => {
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: false, projetos: [projeto('parado', 'Projeto parado', { copia: copia(30) }), projeto('vivo', 'Projeto vivo', { copia: copia(29) })] },
    backlog: (a) => backlogResp({ projeto: { id: a.p_projeto, nome: 'Projeto parado', criterios: [], caminho: 'docs/backlog.md' }, copia: copia(30) })
  } });
  await entrarCompleto(page);
  await expect(page.getByRole('link', { name: /Projeto parado/ })).toContainText('Arquivo sem mudança há 30 dias');
  await expect(page.getByRole('link', { name: /Projeto vivo/ })).not.toContainText('Arquivo sem mudança');
  await page.getByRole('link', { name: /Projeto parado/ }).click();
  await expect(page.getByText('O arquivo não muda há 30 dias. Se o backlog foi alterado nesse tempo, a automação pode estar desligada no repositório.')).toBeVisible();
});

test('administração: alerta de autenticador, ativar e apagar autenticador', async ({ page }) => {
  const membros = [
    { user_id: USER_ID, email: 'pessoa@example.com', admin_painel: true, ve_atividade: false, ativo: true, ativado_em: agoraIso(10), suspenso_em: null, motivo_suspensao: null, projetos: [] },
    { user_id: OUTRO, email: 'leitora@example.com', admin_painel: false, ve_atividade: false, ativo: true, ativado_em: agoraIso(5), suspenso_em: null, motivo_suspensao: null, projetos: [{ projeto: 'rudder-pm', ve_seguranca: false }] },
    { user_id: NOVO, email: 'novo@example.com', admin_painel: false, ve_atividade: false, ativo: false, ativado_em: null, suspenso_em: null, motivo_suspensao: null, projetos: [] },
  ];
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')], alerta_autenticador: { recusas_7_dias: 2, ultima_recusa_em: agoraIso(1), membros_suspensos: 1 } },
    adm_membros: { membros },
    adm_membro_ativar: { ok: true, autenticador: 'Painel 15/12 14:32', cadastrado_em: agoraIso(0) },
    adm_membro_resetar_autenticador: { ok: true, autenticadores_apagados: 1, sessoes_encerradas: 2 },
  } });
  await entrarCompleto(page);
  await expect(page.getByText(/1 membro suspenso porque o autenticador mudou\. 2 recusas por autenticador diferente/)).toBeVisible();
  await page.getByRole('link', { name: 'Ver os membros' }).click();
  await expect(page.getByRole('tab', { name: 'Membros (1 aguardando)' })).toBeVisible();
  // a própria pessoa: sem ativar, desativar nem apagar
  const eu = page.getByRole('article', { name: 'pessoa@example.com' });
  await expect(eu.getByText('Este é você.')).toBeVisible();
  await expect(eu.getByRole('button', { name: /Ativar|Desativar|Apagar/ })).toHaveCount(0);
  // "Gestor da ferramenta" escondido até a fase 2
  await expect(page.getByText('Gestor da ferramenta')).toHaveCount(0);
  // nunca ativado: sem "Apagar autenticador"
  const novo = page.getByRole('article', { name: 'novo@example.com' });
  await expect(novo.getByRole('button', { name: /Apagar o autenticador/ })).toHaveCount(0);
  await novo.getByRole('button', { name: /Ativar agora/ }).click();
  const jan = page.getByRole('dialog');
  await expect(jan.getByText(/15 minutos/)).toHaveCount(0);
  await jan.getByRole('button', { name: 'Ativar agora' }).click();
  await expect(jan.getByRole('heading', { name: 'Acesso ativado' })).toBeVisible();
  await expect(jan.getByText('Painel 15/12 14:32')).toBeVisible();
  expect(est.chamadas.find(c => c.nome === 'adm_membro_ativar').args).toEqual({ p_user: NOVO });
  await jan.getByRole('button', { name: 'O nome confere' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // celular perdido
  await page.getByRole('article', { name: 'leitora@example.com' }).getByRole('button', { name: 'Apagar o autenticador de leitora@example.com' }).click();
  const conf = page.getByRole('dialog', { name: 'Apagar o autenticador de leitora@example.com?' });
  await expect(conf.getByText(/também no Lab Dame e no My Notes/)).toBeVisible();
  await conf.getByRole('button', { name: 'Apagar o autenticador' }).click();
  await expect(page.getByText(/Autenticador de leitora@example.com apagado/)).toBeVisible();
  expect(est.chamadas.find(c => c.nome === 'adm_membro_resetar_autenticador').args).toEqual({ p_user: OUTRO });
});

test('administração para quem não é administrador: mensagem e sem link', async ({ page }) => {
  await abrir(page, { hash: '#/admin/membros', rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] } } });
  await entrarCompleto(page);
  await expect(page.getByText('Esta área é só para administradores do painel.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0);
  expect(est.chamadas.some(c => c.nome.startsWith('adm_'))).toBe(false);
});

test('sessão terminada: renovação falha e a janela pede nova entrada', async ({ page }) => {
  let n = 0;
  await abrir(page, { refreshFalha: true, rpc: {
    meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] },
    backlog: () => ({ __status: 401, body: { code: 'PGRST303', message: 'JWT expired' } })
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: /Aferi/ }).click();
  const j1 = page.getByRole('dialog', { name: 'A sua sessão terminou' });
  await expect(j1).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(j1).toBeVisible();
  await j1.getByRole('button', { name: 'Entrar de novo' }).click();
  await expect(page.getByText('A sua sessão terminou. Entre de novo para continuar.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('celular 360 px, tema escuro: backlog sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: backlogResp() } });
  await entrarCompleto(page);
  await expect(page.getByRole('button', { name: /Filtros \(0 ativos\)/ })).toBeVisible();
  await expect(page.getByLabel('Grupo')).toBeHidden();
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(larg[0]).toBeLessThanOrEqual(larg[1]);
  const fundo = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(fundo).toBe('rgb(22, 24, 28)');
  await page.getByRole('button', { name: /Corrigir o filtro de datas/ }).click();
  await expect(page.getByRole('button', { name: 'Voltar ao backlog' })).toBeVisible();
});

test('dentro de moldura de outro site a página não aparece', async ({ page }) => {
  est = await montar(page, {});
  await page.route('https://outro.example/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<iframe src="' + PAGINA + '" width="600" height="400"></iframe>' }));
  await page.goto('https://outro.example/');
  const quadro = page.frameLocator('iframe');
  await expect(quadro.locator('#app')).toBeHidden();
  await page.waitForTimeout(300);
  await expect(quadro.getByRole('heading', { name: 'Entrar' })).toHaveCount(0);
});
