// Testes de tela da página de gestão (fase 1). Supabase simulado; dados fictícios.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { montar, entrarComSenha, conferirArmazenamento, PAGINA, USER_ID, CODIGO } = require('./simulador');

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
const semNulo = (pg) => pg.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t === 'null' || t === 'undefined') r.push(n.parentElement.tagName); } return r; });
async function abrir(page, cenario) {
  pagina = page;
  est = await montar(page, Object.assign({ fatores: [FATOR] }, cenario));
  await page.goto(PAGINA + (cenario.hash || ''));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  expect(await semNulo(page)).toEqual([]);
}
async function entrarCompleto(page) {
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  await page.getByLabel('Código').fill(CODIGO);
}

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // 7.1: só a chave de sessão da página no sessionStorage; nada em localStorage, cookies,
  // IndexedDB, Cache Storage ou service worker
  await conferirArmazenamento(pagina);
  // 7.3: nenhuma violação da política de conteúdo
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  // nenhum texto 'null' ou 'undefined' solto na tela
  expect(await semNulo(pagina)).toEqual([]);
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
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Rudder PM/ })).toBeVisible();
  await expect(page.getByText('Cópia de').first()).toBeVisible();
  await expect(page).toHaveTitle('Visão geral · Time de agentes da Realbem');
  // recarregar (F5) mantém a sessão: ela fica no sessionStorage desta aba (decisão de 16/12/2026)
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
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
  expect(est.enrolls[0].issuer).toBe('Time de agentes Realbem');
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
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
});

test('acesso negado depois do código: tela de acesso não liberado', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { erro: 'acesso_negado' } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: /O seu acesso ao painel não está liberado/ })).toBeVisible();
});

test('backlog: um projeto só abre a visão geral e o cartão leva ao backlog; filtros, contador, abas e detalhe sem id no endereço', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: backlogResp(), historico_item: { historico: [{ em: agoraIso(3), campo: 'situacao', anterior: 'aberto', novo: 'andamento', commit: '1234567890abcdef' }] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).click();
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
  await expect(page).toHaveTitle('Rudder PM · Time de agentes da Realbem');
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
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  const linha = page.getByRole('button', { name: /Título neutro de segurança/ });
  await expect(linha.locator('.selo.seg')).toHaveText(/Segurança/);
  await linha.click();
  await expect(page.getByText(/Item de segurança: aqui aparecem só o título neutro/)).toBeVisible();
  await expect(page.getByText(/NAO-DEVE-APARECER/)).toHaveCount(0);
  await expect(page.locator('#painel-item')).toContainText('Dev Backend');
});

test('exportação CSV: chamada nova registrada e proteção contra fórmula', async ({ page }) => {
  const perigosos = [item('BL-9', { titulo: '=HYPERLINK("http://example.com","x")', descricao: '+SOMA(1;2)', origem: '@cmd', referencia: '-1', depende_de: 'com "aspas"' }),
    item('BL-10', { titulo: '\n=1+1', descricao: '   =2+2', origem: '\uFF1D3+3', referencia: '\uFF0B4', depende_de: '\uFF20x', prazo: '\uFF0D5', situacao_texto: ' \uFF1D6' })];
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: (a) => backlogResp({ itens: ITENS.concat(perigosos) }) } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Exportar o backlog de Rudder PM' })).toBeVisible();
  await page.getByLabel(/Todos os 7 itens do projeto/).check();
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
  // B1: quebra de linha, espaços antes do sinal e sinais de largura total
  for (const v of ['\n=1+1', '   =2+2', '\uFF1D3+3', '\uFF0B4', '\uFF20x', '\uFF0D5', ' \uFF1D6']) expect(txt).toContain('"\'' + v + '"');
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
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')], alerta_autenticador: { recusas_7_dias: 2, ultima_recusa_em: agoraIso(1), membros_suspensos: 1, ativacoes_7_dias: 3, resets_autenticador_7_dias: 1 } },
    adm_membros: { membros },
    adm_membro_ativar: { ok: true, autenticador: 'Painel 15/12 14:32', cadastrado_em: agoraIso(0) },
    adm_membro_resetar_autenticador: { ok: true, autenticadores_apagados: 1, sessoes_encerradas: 2 },
  } });
  await entrarCompleto(page);
  await expect(page.getByText(/1 membro suspenso porque o autenticador mudou\. 2 recusas por autenticador diferente/)).toBeVisible();
  await expect(page.getByText(/Nos últimos 7 dias: 3 ativações de membro e 1 autenticador apagado\./)).toBeVisible();
  await page.getByRole('link', { name: 'Ver os membros' }).click();
  await expect(page.getByRole('tab', { name: 'Membros (1 aguardando)' })).toBeVisible();
  // a própria pessoa: sem ativar, desativar nem apagar
  const eu = page.getByRole('article', { name: 'pessoa@example.com' });
  await expect(eu.getByText('Este é você.')).toBeVisible();
  await expect(eu.getByRole('button', { name: /Ativar|Desativar|Apagar/ })).toHaveCount(0);
  // ninguém aqui é gestor: o papel não aparece nos cartões (fase 2: só aparece para quem tem)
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
  await expect(conf.getByText(/no Lab Dame e no My Notes, o acesso já aberto pode continuar até o token vencer \(cerca de 1 hora\)/)).toBeVisible();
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
  await expect(page.getByRole('status').filter({ hasText: 'A sua sessão terminou' })).toContainText('Entre de novo para continuar.');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByText('Por segurança, a sessão fica só nesta aba e termina depois de 30 minutos sem uso. Ao fechar a aba, você entra de novo.')).toBeVisible();
  await conferirArmazenamento(page, { vazio: true });
});

test('celular 360 px, tema escuro: backlog sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] }, backlog: backlogResp() } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).click();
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

test('administração: membro já existente, ativação recusada, próprio papel travado', async ({ page }) => {
  let ativar = { erro: 'precisa_de_exatamente_um_autenticador' };
  const membros = [
    { user_id: USER_ID, email: 'pessoa@example.com', admin_painel: true, ve_atividade: false, ativo: true, ativado_em: agoraIso(10), suspenso_em: null, motivo_suspensao: null, projetos: [] },
    { user_id: OUTRO, email: 'leitora@example.com', admin_painel: false, ve_atividade: true, ativo: false, ativado_em: agoraIso(5), suspenso_em: agoraIso(1), motivo_suspensao: 'manual', projetos: [] },
    { user_id: NOVO, email: 'novo@example.com', admin_painel: false, ve_atividade: false, ativo: false, ativado_em: null, suspenso_em: null, motivo_suspensao: null, projetos: [] },
  ];
  await abrir(page, { hash: '#/admin/membros', rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    adm_membros: { membros }, adm_membro_incluir: { ok: true, user_id: OUTRO },
    adm_membro_ativar: () => ativar, adm_membro_resetar_autenticador: { erro: 'nao_e_membro' },
  } });
  await entrarCompleto(page);
  // 1. incluir quem já é membro: não chama o servidor e leva para "Alterar papéis e projetos"
  await page.getByRole('button', { name: 'Incluir membro' }).click();
  await page.getByLabel('E-mail do login').fill('LEITORA@example.com');
  await page.getByRole('dialog').getByRole('button', { name: 'Incluir' }).click();
  await expect(page.getByRole('dialog', { name: 'Papéis e projetos de leitora@example.com' })).toBeVisible();
  await expect(page.getByText('Este e-mail já é membro do painel. Altere os papéis e os projetos aqui.')).toBeVisible();
  expect(est.chamadas.some(c => c.nome === 'adm_membro_incluir')).toBe(false);
  await page.keyboard.press('Escape');
  // 2. precisa_de_exatamente_um_autenticador conforme ativado_em
  await page.getByRole('button', { name: 'Ativar agora novo@example.com' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ativar agora' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(/um administrador do projeto no Supabase precisa apagar os autenticadores dela antes/);
  await expect(page.getByRole('dialog').getByRole('alert')).not.toContainText('Apagar autenticador');
  // M1: sem tentativa recente
  ativar = { erro: 'pessoa_nao_entrou_no_painel' };
  await page.getByRole('dialog').getByRole('button', { name: 'Ativar agora' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('A pessoa precisa entrar na página e ver "ainda não ativado" antes de você ativar. Peça para ela entrar de novo e ative em até 30 minutos.');
  await page.keyboard.press('Escape');
  ativar = { erro: 'precisa_de_exatamente_um_autenticador' };
  await page.getByRole('button', { name: 'Ativar agora leitora@example.com' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ativar agora' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('use "Apagar autenticador"');
  await page.keyboard.press('Escape');
  // 3. reset com nao_e_membro: texto próprio
  await page.getByRole('button', { name: 'Apagar o autenticador de leitora@example.com' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar o autenticador' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Esta pessoa não está mais na lista de membros. Recarregue a lista.');
  await page.keyboard.press('Escape');
  // 5. o próprio papel de administrador fica travado
  await page.getByRole('button', { name: 'Alterar papéis e projetos de pessoa@example.com' }).click();
  const caixa = page.getByRole('dialog').getByRole('checkbox', { name: /Administrador do painel/ });
  await expect(caixa).toBeChecked();
  await expect(caixa).toBeDisabled();
  await expect(page.getByRole('dialog').getByText('Você não pode tirar o seu próprio papel de administrador. Peça a outro administrador do painel.')).toBeVisible();
  // e na pessoa de outra pessoa a caixa continua livre
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Alterar papéis e projetos de leitora@example.com' }).click();
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: /Administrador do painel/ })).toBeEnabled();
});

test('diário: resposta que chega depois de trocar de tela é descartada', async ({ page }) => {
  let soltar;
  const espera = new Promise(r => { soltar = r; });
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] },
    backlog: (a) => backlogResp({ projeto: { id: a.p_projeto, nome: a.p_projeto === 'aferi' ? 'Aferi' : 'Rudder PM', criterios: [], caminho: 'docs/backlog.md' } }),
    sincronizacoes: { sincronizacoes: [{ em: agoraIso(1), resultado: 'aceita', motivo: null, commit: 'abc1234def', evento: 'push', lidos: 7, novos: 1, alterados: 0, concluidos: 0, sumidos: 0, versao_leitor: '1.0' }] }
  } });
  await page.route(/\/rest\/v1\/rpc\/sincronizacoes$/, async route => { await espera; await route.fallback(); });
  await entrarCompleto(page);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await page.getByRole('tab', { name: 'Diário' }).click();
  await expect(page.getByText('Carregando o diário...')).toBeVisible();
  await page.getByRole('tab', { name: /Itens/ }).click();
  soltar();
  await page.waitForTimeout(300);
  await expect(page.getByText('7 itens lidos')).toHaveCount(0);
  await expect(page.getByText(/Mostrando \d+ de \d+ itens/)).toBeVisible();
  // a resposta descartada não é reaproveitada: voltar ao Diário consulta de novo
  await page.getByRole('tab', { name: 'Diário' }).click();
  await expect(page.getByText('7 itens lidos')).toBeVisible();
  expect(est.chamadas.filter(c => c.nome === 'sincronizacoes').length).toBe(2);
});

test('faixa do administrador só com ativações e apagamentos: informação, com link para o registro', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')],
    alerta_autenticador: { recusas_7_dias: 0, ultima_recusa_em: null, membros_suspensos: 0, ativacoes_7_dias: 1, resets_autenticador_7_dias: 0 } } } });
  await entrarCompleto(page);
  await expect(page.getByText('Nos últimos 7 dias: 1 ativação de membro. Se não reconhecer alguma, confira o registro de acessos.')).toBeVisible();
  await expect(page.getByText(/trate como tentativa/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver o registro de acessos' })).toBeVisible();
});

test('faixa do administrador some quando todos os números são zero', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')],
    alerta_autenticador: { recusas_7_dias: 0, ultima_recusa_em: null, membros_suspensos: 0, ativacoes_7_dias: 0, resets_autenticador_7_dias: 0 } } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page.getByText(/últimos 7 dias|membro suspenso/)).toHaveCount(0);
});

// ── Adendo v2: marca, entrada nova e visão geral ──
const num = (abertos, p1, andamento, concl) => ({ abertos, prioridade_1: p1, andamento, concluidos_30_dias: concl });
const semCopiaProj = (id, nome) => projeto(id, nome, { numeros: null, copia: { ultima_tentativa: null, ultima_copia: null, dias_desde_ultima_copia: null, alertas: ['sem_copia'] } });
const cartaoNum = (page, rotulo) => page.locator('dl.fileira > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });

test('visão geral com segurança: seis números somados, nota de segurança e cartões por projeto', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
    projeto('rudder-pm', 'Rudder PM', { ve_seguranca: true, numeros: num(12, 3, 4, 5), copia: copia(0) }),
    projeto('aferi', 'Aferi', { numeros: num(1030, 0, 2, 0), copia: copia(13) }),
    semCopiaProj('novo', 'Projeto novo')] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByText('Backlog dos 3 projetos que você acompanha.')).toBeVisible();
  await expect(cartaoNum(page, 'Projetos').locator('.valor')).toHaveText('3');
  await expect(cartaoNum(page, 'Projetos').locator('.compl')).toContainText('1 com alerta na cópia');
  await expect(cartaoNum(page, 'Itens em aberto').locator('.valor')).toHaveText('1.042');
  await expect(cartaoNum(page, 'Itens em aberto').locator('.compl')).toHaveText('Em 2 de 3 projetos; 1 ainda sem cópia');
  await expect(cartaoNum(page, 'Prioridade 1').locator('.valor')).toHaveText('3');
  await expect(cartaoNum(page, 'Em andamento').locator('.valor')).toHaveText('6');
  await expect(cartaoNum(page, 'Concluídos em 30 dias').locator('.valor')).toHaveText('5');
  await expect(cartaoNum(page, 'Concluídos em 30 dias').locator('.compl')).toHaveText(/^Desde \d{2}\/\d{2}\/\d{4}$/);
  await expect(cartaoNum(page, 'Última cópia').locator('.valor')).toHaveText(/^hoje, \d{2}:\d{2}$/);
  await expect(cartaoNum(page, 'Última cópia').locator('.compl')).toHaveText('1 projeto ainda sem cópia');
  await expect(page.getByText('Os números incluem os itens de segurança dos projetos em que você os vê.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Backlog por projeto (3)' })).toBeVisible();
  const rudder = page.getByRole('link', { name: /Rudder PM/ });
  await expect(rudder.locator('dl.num-proj dd')).toHaveText(['12', '3', '4', '5']);
  await expect(rudder.getByText('Prioridade 1')).toHaveCount(1); // nome para leitor de tela
  await expect(rudder).toContainText('Você vê itens de segurança');
  await expect(page.getByRole('link', { name: /Projeto novo/ })).toContainText('Os números aparecem quando chegar a primeira cópia.');
  await expect(page.getByRole('link', { name: /Projeto novo/ })).toContainText('Ainda sem cópia');
  // números com algarismos de largura fixa
  expect(await cartaoNum(page, 'Projetos').locator('.valor').evaluate(e => getComputedStyle(e).fontVariantNumeric)).toBe('tabular-nums');
  expect(await rudder.locator('dl.num-proj dd').first().evaluate(e => getComputedStyle(e).fontVariantNumeric)).toBe('tabular-nums');
  // a visão geral não chama backlog(): só meus_projetos()
  expect(est.chamadas.map(c => c.nome)).toEqual(['meus_projetos']);
  // sem abas na fase 1
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page');
});

test('visão geral sem segurança, um projeto: sem nota, zeros como 0 e o cartão leva ao backlog', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM', { numeros: num(0, 0, 0, 0), copia: copia(1) })] }, backlog: backlogResp() } });
  await entrarCompleto(page);
  await expect(page.getByText('Backlog do projeto que você acompanha.')).toBeVisible();
  await expect(page.getByText(/itens de segurança dos projetos/)).toHaveCount(0);
  await expect(cartaoNum(page, 'Itens em aberto').locator('.valor')).toHaveText('0');
  await expect(cartaoNum(page, 'Itens em aberto').locator('.compl')).toHaveText('Aberto, em andamento ou aguardando');
  await expect(cartaoNum(page, 'Projetos').locator('.compl')).toContainText('Cópias sem alerta');
  await expect(cartaoNum(page, 'Última cópia').locator('.valor')).toHaveText(/^ontem, \d{2}:\d{2}$/);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Trilha' }).getByRole('link', { name: 'Visão geral' })).toBeVisible();
});

test('visão geral: todos sem cópia ou contrato sem numeros mostram traço nos cartões 2 a 5', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [semCopiaProj('a', 'Projeto A'), projeto('b', 'Projeto B')] } } });
  await entrarCompleto(page);
  for (const r of ['Itens em aberto', 'Prioridade 1', 'Em andamento', 'Concluídos em 30 dias']) {
    await expect(cartaoNum(page, r).locator('.valor')).toHaveText('—sem informação');
    await expect(cartaoNum(page, r).locator('.compl')).toHaveText('Aparece quando chegar a primeira cópia');
  }
  await expect(cartaoNum(page, 'Projetos').locator('.valor')).toHaveText('2');
  await expect(cartaoNum(page, 'Última cópia').locator('.valor')).not.toHaveText('—sem informação');
});

test('visão geral vazia: leitor e administrador, sem a fileira de números', async ({ page, browser }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [] } } });
  await entrarCompleto(page);
  await expect(page.getByText('Você ainda não tem nenhum projeto liberado. Peça a um administrador do painel para ligar você a um projeto.')).toBeVisible();
  await expect(page.locator('dl.fileira')).toHaveCount(0);
});

test('visão geral vazia do administrador: botão para cadastrar o primeiro projeto', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: true, projetos: [] } } });
  await entrarCompleto(page);
  await expect(page.getByText('Nenhum projeto cadastrado ainda.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cadastrar o primeiro projeto' })).toHaveAttribute('href', '#/admin/projetos');
  await expect(page.locator('dl.fileira')).toHaveCount(0);
});

test('visão geral com erro: mensagem e "Tentar de novo"', async ({ page }) => {
  let n = 0;
  await abrir(page, { rpc: {
    meus_projetos: () => (++n === 2 ? { __status: 503, body: { message: 'indisponível' } } : { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM', { numeros: num(2, 1, 1, 0) })] }),
    backlog: backlogResp() } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Visão geral' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Não foi possível carregar a visão geral: o serviço está instável agora/);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(cartaoNum(page, 'Itens em aberto').locator('.valor')).toHaveText('2');
});

test('rotas reservadas da fase 2 levam à visão geral', async ({ page }) => {
  await abrir(page, { hash: '#/fluxo', rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.evaluate(() => { location.hash = '#/registro'; });
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
});

for (const tema of ['light', 'dark']) {
  test('logo da Realbem no tema ' + (tema === 'light' ? 'claro' : 'escuro') + ': entrada e barra do topo, contraste da cor principal', async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM', { numeros: num(1, 1, 0, 0) })] } } });
    const arquivo = tema === 'light' ? 'realbem-claro.png' : 'realbem-escuro.png';
    const conferir = async logo => {
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute('width', /\d+/);
      await expect(logo).toHaveAttribute('height', /\d+/);
      expect(await logo.evaluate(i => [i.currentSrc.split('/').pop(), i.naturalWidth, i.complete])).toEqual([arquivo, 480, true]);
    };
    await expect(page.getByRole('heading', { name: 'Time de agentes', level: 1 })).toBeVisible();
    await conferir(page.locator('.cab-marca').getByRole('img', { name: 'Realbem', exact: true }));
    await entrarCompleto(page);
    await conferir(page.locator('header.top').getByRole('img', { name: 'Realbem', exact: true }));
    // cor principal: #121264 no claro; variação clara no escuro; AA (4,5:1) sobre o fundo e o fundo da página
    const r = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const hex = v => v.trim().replace('#', '');
      const lum = hx => { const c = [0, 2, 4].map(i => parseInt(hx.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const cr = (a, b) => { const x = lum(hex(a)), y = lum(hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const v = n => css.getPropertyValue(n);
      return { primary: v('--primary').trim(), bg: cr(v('--primary'), v('--bg')), page: cr(v('--primary'), v('--bg-page')), surface: cr(v('--primary'), v('--surface')), botao: cr(v('--primary'), v('--on-primary')) };
    });
    expect(r.primary.toUpperCase()).toBe(tema === 'light' ? '#121264' : '#A5A5F5');
    for (const k of ['bg', 'page', 'surface', 'botao']) expect(r[k]).toBeGreaterThanOrEqual(4.5);
  });
}

test('celular 360 px: entrada e visão geral sem rolagem lateral, fileira em 2 colunas', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [
    projeto('um-projeto-com-identificador-bem-comprido', 'Um projeto com um nome realmente muito comprido para caber', { numeros: num(1234, 567, 89, 1000) }),
    semCopiaProj('novo', 'Projeto novo')] } } });
  const semRolagem = async () => { const l = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); expect(l[0]).toBeLessThanOrEqual(l[1]); };
  await semRolagem();
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await semRolagem();
  const cols = await page.locator('dl.fileira').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(2);
});

test('entrada nova: erro do servidor acima do botão, sem campo em vermelho', async ({ page }) => {
  await abrir(page, {});
  await expect(page).toHaveTitle('Entrar · Time de agentes da Realbem');
  await expect(page.getByText('Use o e-mail e a senha do seu login. Em seguida, vamos pedir o código do autenticador.')).toBeVisible();
  await entrarComSenha(page, 'senha-errada');
  const caixa = page.locator('.msg-caixa');
  await expect(caixa).toHaveText('E-mail ou senha incorretos.');
  const ordem = await page.evaluate(() => { const c = document.querySelector('.msg-caixa'), b = [...document.querySelectorAll('button')].find(x => x.textContent === 'Entrar'); return !!(c.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
  expect(ordem).toBe(true);
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  await expect(page.getByLabel('Senha', { exact: true })).toBeFocused();
});
