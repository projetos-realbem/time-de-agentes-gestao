// Testes acrescentados pelo QA (revisão independente de 15/12/2026).
// Mesmo padrão de tela.spec.js: Supabase simulado por page.route, dados fictícios, nada vai à rede.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { montar, entrarComSenha, armazenamento, PAGINA, USER_ID, CODIGO } = require('./simulador');

const OUTRO = '00000000-0000-4000-8000-000000000002';
const NOVO = '00000000-0000-4000-8000-000000000003';
const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const XSS = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';
const agoraIso = d => new Date(Date.now() - (d || 0) * 86400000).toISOString();
const copia = (dias, alertas, motivo) => ({
  ultima_tentativa: { em: agoraIso(dias), resultado: motivo ? 'recusada' : 'aceita', motivo: motivo || null, commit: 'abcdef1234567890' },
  ultima_copia: { em: agoraIso(dias), commit: 'abcdef1234567890' }, dias_desde_ultima_copia: dias, alertas: alertas || []
});
const projeto = (id, nome, extra) => Object.assign({ id, nome, vitrine_publica: false, ve_seguranca: false, copia: copia(2) }, extra || {});
const item = (id, extra) => Object.assign({ id, grupo: 'Grupo A', titulo: 'Item ' + id, descricao: null, origem: null, depende_de: null,
  prioridade: 2, prioridade_motivo: null, prazo: null, situacao_texto: 'Aberto', situacao: 'aberto', concluido_em: null, referencia: null, classe: 'normal', sumiu: false }, extra || {});
const membro = (user_id, email, extra) => Object.assign({ user_id, email, admin_painel: false, ve_atividade: false, ativo: true, ativado_em: agoraIso(5),
  suspenso_em: null, motivo_suspensao: null, projetos: [] }, extra || {});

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
const semXss = async page => {
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('img[src="x"], #app script, dialog script').count()).toBe(0);
};

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  const a = await armazenamento(pagina);
  expect(a).toEqual({ local: [], sessao: [], idb: [], cookies: '' });
  // Cache Storage e service worker também (7.1)
  expect(await pagina.evaluate(async () => [(await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length])).toEqual([0, 0]);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  pagina = null;
});

test('injeção: nome de projeto, título, grupo, descrição, passo, critério e motivo aparecem como texto', async ({ page }) => {
  const itens = [item('BL-1', { titulo: XSS, grupo: XSS, descricao: XSS, prazo: XSS, depende_de: XSS }), item('BL-2', { titulo: 'Normal' })];
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', XSS), projeto('aferi', 'Aferi')] },
    backlog: { projeto: { id: 'rudder-pm', nome: XSS, criterios: [{ nivel: 1, texto: XSS }], atualizado_no_arquivo: XSS, caminho: XSS },
      ve_seguranca: false, copia: copia(1, ['ultima_copia_recusada'], 'formato_invalido'), itens,
      passos: [{ ordem: 1, texto: XSS, classe: 'normal', item_ref: 'BL-1' }] },
    historico_item: { historico: [{ em: agoraIso(1), campo: 'grupo', anterior: XSS, novo: 'Outro', commit: XSS }] },
    sincronizacoes: { sincronizacoes: [{ em: agoraIso(1), resultado: XSS, motivo: XSS, commit: XSS, evento: XSS, versao_leitor: XSS }] }
  } });
  await entrarCompleto(page);
  await expect(page.getByRole('link', { name: /Aferi/ })).toBeVisible();
  await expect(page.locator('.cartao .titulo').first()).toHaveText(XSS);
  await semXss(page);
  await page.locator('.cartao').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(XSS);
  await page.getByText('Concluído', { exact: true }).click();
  await page.locator('button.item').first().click();
  await expect(page.locator('#painel-t')).toHaveText(XSS);
  await page.getByRole('button', { name: 'Mostrar o histórico' }).click();
  await expect(page.locator('.hist')).toContainText('Mudou de grupo: ' + XSS);
  // título da aba nunca leva o título do item
  expect(await page.title()).not.toContain('BL-1');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Próximos passos/ }).click();
  await expect(page.locator('ol.passos')).toContainText(XSS);
  await page.getByRole('tab', { name: /Diário/ }).click();
  await expect(page.locator('table.resp')).toContainText(XSS);
  await semXss(page);
});

test('injeção: e-mail de membro, nome do autenticador e registro de acessos aparecem como texto', async ({ page }) => {
  const membros = [membro(USER_ID, 'pessoa@example.com', { admin_painel: true }), membro(NOVO, XSS, { ativo: false, ativado_em: null })];
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', XSS)], alerta_autenticador: { recusas_7_dias: 0, membros_suspensos: 0, ultima_recusa_em: null } },
    adm_projetos: { projetos: [{ id: 'rudder-pm', nome: XSS, repositorio_nome: XSS, repositorio_id: 1, repositorio_dono_id: 2, ramo: 'main', caminho: XSS, ativo: true, vitrine_publica: false }] },
    adm_membros: { membros },
    adm_membro_ativar: { ok: true, autenticador: XSS, cadastrado_em: agoraIso(0) },
    adm_acessos: { acessos: [{ em: agoraIso(0), user_id: NOVO, visao: XSS, filtros: { projeto: XSS, item: 'BL-SEGREDO', motivo: 'membro_nunca_ativado' }, exportou: false, resultado: XSS, quantidade: 1, ultima_em: null }] }
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await expect(page.locator('.lista-proj strong')).toHaveText(XSS);
  await page.getByRole('button', { name: /^Alterar o projeto/ }).click();
  await expect(page.getByLabel('Nome de exibição')).toHaveValue(XSS);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Membros/ }).click();
  const art = page.getByRole('article', { name: XSS });
  await expect(art).toBeVisible();
  await art.getByRole('button', { name: /^Ativar agora/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ativar agora' }).click();
  await expect(page.getByRole('dialog').locator('.destaque-box dd').first()).toHaveText(XSS);
  await semXss(page);
  await page.getByRole('button', { name: 'O nome confere' }).click();
  await page.getByRole('tab', { name: 'Registro de acessos' }).click();
  await expect(page.locator('table.resp tbody')).toContainText(XSS);
  // o identificador de item do registro não aparece
  await expect(page.getByText('BL-SEGREDO')).toHaveCount(0);
  await semXss(page);
});

test('planilha: tabulação e retorno de carro protegidos; item de segurança sem detalhe mesmo se o servidor mandar', async ({ page }) => {
  const itens = [
    item('BL-1', { titulo: '\t=1+1', descricao: '\r=2+2', origem: '=cmd|\' /C calc\'!A0', prazo: ' =3+3' }),
    item('BL-2', { classe: 'seguranca', titulo: 'Neutro', situacao_texto: 'SEG-SITUACAO', prioridade_motivo: 'SEG-MOTIVO', referencia: 'SEG-REF', descricao: 'SEG-DESC', origem: 'SEG-ORIG' }),
    item('BL-3', { titulo: 'Fora do filtro', situacao: 'concluido' })
  ];
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    backlog: { projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [], caminho: 'docs/backlog.md' }, ve_seguranca: true, copia: copia(1), itens, passos: [] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await page.getByRole('button', { name: 'Exportar', exact: true }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByText('Itens de segurança saem só com o título neutro, a prioridade, o prazo e a situação.')).toBeVisible();
  // padrão: só os itens da tela (concluído fora)
  const [baixa] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar a planilha' }).click()]);
  const txt = fs.readFileSync(await baixa.path(), 'utf8');
  expect(txt).toContain('"\'\t=1+1"');
  expect(txt).toContain('"\'\r=2+2"');
  expect(txt).toContain('"\'=cmd|\' /C calc\'!A0"');
  expect(txt).not.toMatch(/SEG-(SITUACAO|MOTIVO|REF|DESC|ORIG)/);
  expect(txt).not.toContain('Fora do filtro');
  const linhas = txt.replace(/^﻿/, '').split('\r\n').filter(Boolean);
  expect(linhas.length).toBe(3);
  // cada linha com as 15 colunas
  expect(linhas[0].split('";"').length).toBe(15);
});

test('quem não é administrador: nenhuma adm_* em nenhuma rota de administração, nem pelo endereço digitado', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')],
    alerta_autenticador: { recusas_7_dias: 5, membros_suspensos: 2 } } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  // alerta de autenticador nunca para leitor, mesmo que a resposta traga
  await expect(page.getByText(/porque o autenticador mudou/)).toHaveCount(0);
  for (const r of ['#/admin/projetos', '#/admin/membros', '#/admin/acessos']) {
    await page.evaluate(h => { location.hash = h; }, r);
    await expect(page.getByText('Esta área é só para administradores do painel.')).toBeVisible();
  }
  expect(est.chamadas.filter(c => c.nome.startsWith('adm_'))).toEqual([]);
});

test('administrador que perde o papel no meio do uso: mensagem e link some', async ({ page }) => {
  let admin = true;
  await abrir(page, { rpc: {
    meus_projetos: () => ({ admin_painel: admin, projetos: [projeto('rudder-pm', 'Rudder PM')] }),
    adm_projetos: () => { admin = false; return { erro: 'acesso_negado' }; }
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await expect(page.getByText('Esta área é só para administradores do painel.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0);
});

test('apagar autenticador: membro_nunca_ativado, nao_permitido e suspenso por fator', async ({ page }) => {
  let resp = { erro: 'membro_nunca_ativado' };
  const membros = [membro(USER_ID, 'pessoa@example.com', { admin_painel: true }),
    membro(OUTRO, 'leitora@example.com'),
    membro(NOVO, 'suspensa@example.com', { ativo: false, motivo_suspensao: 'fator', suspenso_em: agoraIso(1) })];
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    adm_projetos: { projetos: [] }, adm_membros: { membros },
    adm_membro_resetar_autenticador: () => resp,
    adm_acessos: { acessos: [{ em: agoraIso(0), user_id: USER_ID, visao: 'adm_membro_resetar_autenticador', filtros: { alvo: OUTRO, motivo: 'membro_nunca_ativado' }, exportou: false, resultado: 'negado_parametro', quantidade: 1, ultima_em: null }] }
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('tab', { name: /Membros/ }).click();
  // suspensa por fator, já ativada antes: pode apagar
  await expect(page.getByRole('article', { name: 'suspensa@example.com' }).getByRole('button', { name: /Apagar o autenticador/ })).toBeVisible();
  await page.getByRole('button', { name: 'Apagar o autenticador de leitora@example.com' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: 'Apagar o autenticador' }).click();
  await expect(d.getByRole('alert')).toContainText('ainda não foi ativada nenhuma vez');
  resp = { erro: 'nao_permitido' };
  await d.getByRole('button', { name: 'Apagar o autenticador' }).click();
  await expect(d.getByRole('alert')).toContainText('Você não pode apagar o seu próprio autenticador');
  await d.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Apagar o autenticador de leitora@example.com' })).toBeFocused();
  // registro: a recusa por parâmetro aparece como pedido inválido
  await page.getByRole('tab', { name: 'Registro de acessos' }).click();
  await expect(page.locator('table.resp tbody')).toContainText('Recusado: pedido inválido');
  await expect(page.locator('table.resp tbody')).toContainText('Autenticador apagado');
});

// Fase 2 (adendo v3, 7.1): o papel passou a aparecer nas janelas; o valor atual continua mantido ao salvar sem mexer.
test('"Gestor da ferramenta" nas janelas, e o valor atual é mantido ao salvar papéis', async ({ page }) => {
  const membros = [membro(USER_ID, 'pessoa@example.com', { admin_painel: true }), membro(OUTRO, 'gestora@example.com', { ve_atividade: true })];
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    adm_projetos: { projetos: [] }, adm_membros: { membros }, adm_membro_incluir: { ok: true, user_id: OUTRO }
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('tab', { name: /Membros/ }).click();
  await page.getByRole('button', { name: 'Incluir membro' }).click();
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: /Gestor da ferramenta/ })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Alterar papéis e projetos de gestora@example.com' }).click();
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: /Gestor da ferramenta/ })).toBeChecked();
  await page.getByRole('button', { name: 'Salvar papéis' }).click();
  await expect(page.getByText('Papéis de gestora@example.com atualizados.')).toBeVisible();
  expect(est.chamadas.find(c => c.nome === 'adm_membro_incluir').args).toEqual({ p_email: 'gestora@example.com', p_ve_atividade: true, p_admin_painel: false });
});

test('sessão vencida numa gravação: renovação falha abre J1; gravação não é repetida', async ({ page }) => {
  await abrir(page, { refreshFalha: true, rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    adm_projetos: { projetos: [{ id: 'rudder-pm', nome: 'Rudder PM', ativo: true, vitrine_publica: true }] },
    adm_vitrine: () => ({ __status: 401, body: { code: 'PGRST303', message: 'JWT expired' } })
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('switch', { name: /Vitrine pública/ }).click();
  await expect(page.getByRole('dialog', { name: 'A sua sessão terminou' })).toBeVisible();
  expect(est.chamadas.filter(c => c.nome === 'adm_vitrine').length).toBe(1);
});

test('teclado: entrar, abrir item com Enter, janela prende o foco e devolve ao fechar', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    backlog: { projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [], caminho: 'docs/backlog.md' }, ve_seguranca: false, copia: copia(1), itens: [item('BL-1'), item('BL-2')], passos: [] } } });
  await expect(page.getByLabel('E-mail')).toBeFocused();
  await page.keyboard.type('pessoa@example.com');
  await page.keyboard.press('Tab');
  await page.keyboard.type('senha-de-teste');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Código')).toBeFocused();
  await page.keyboard.type(CODIGO);
  // a visão geral abre sempre (adendo v2, 3.6): o projeto se abre pelo cartão, com Enter
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Rudder PM/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /Item BL-2/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#painel-t')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Item BL-2/ })).toBeFocused();
  await page.getByRole('button', { name: 'Exportar', exact: true }).focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('dialog') || document.activeElement === document.body)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Exportar', exact: true })).toBeFocused();
});

test('celular 360 px: administração (membros, acessos e janela) sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const longo = 'pessoa-com-um-endereco-de-email-bem-comprido-para-quebrar@subdominio-muito-longo.example.com';
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('projeto-com-identificador-bem-comprido-xx', 'Projeto com um nome de exibição bem comprido mesmo')] },
    adm_projetos: { projetos: [{ id: 'projeto-com-identificador-bem-comprido-xx', nome: 'Projeto com um nome de exibição bem comprido mesmo', ativo: true, vitrine_publica: false }] },
    adm_membros: { membros: [membro(USER_ID, 'pessoa@example.com', { admin_painel: true }), membro(OUTRO, longo)] },
    adm_acessos: { acessos: [{ em: agoraIso(0), user_id: OUTRO, visao: 'backlog', filtros: { projeto: 'projeto-com-identificador-bem-comprido-xx' }, exportou: true, resultado: 'negado_fator', quantidade: 1 }] }
  } });
  await entrarCompleto(page);
  const semLateral = async () => {
    const [s, c] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(s).toBeLessThanOrEqual(c);
  };
  await semLateral();
  await page.getByRole('link', { name: 'Administração' }).click();
  await expect(page.getByRole('button', { name: 'Cadastrar projeto' })).toBeVisible();
  await semLateral();
  await page.getByRole('tab', { name: /Membros/ }).click();
  await expect(page.getByRole('article', { name: longo })).toBeVisible();
  await semLateral();
  await page.getByRole('button', { name: 'Apagar o autenticador de ' + longo }).click();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(359);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Registro de acessos' }).click();
  await expect(page.locator('table.resp tbody')).toContainText('autenticador diferente');
  await semLateral();
});

test('sessão renovada numa gravação: não repete sozinha e avisa para conferir', async ({ page }) => {
  await abrir(page, { rpc: {
    meus_projetos: { admin_painel: true, projetos: [projeto('rudder-pm', 'Rudder PM')] },
    adm_projetos: { projetos: [{ id: 'rudder-pm', nome: 'Rudder PM', ativo: true, vitrine_publica: true }] },
    adm_vitrine: () => ({ __status: 401, body: { code: 'PGRST303', message: 'JWT expired' } })
  } });
  await entrarCompleto(page);
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('switch', { name: /Vitrine pública/ }).click();
  await expect(page.locator('#aviso')).toContainText('Não foi possível desligar a vitrine');
  expect(est.chamadas.filter(c => c.nome === 'adm_vitrine').length).toBe(1);
  await expect(page.getByRole('switch', { name: /Vitrine pública/ })).toHaveAttribute('aria-checked', 'true');
});

test('sair: encerra no servidor e volta à entrada sem mensagem', async ({ page }) => {
  await abrir(page, { rpc: { meus_projetos: { admin_painel: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] } } });
  await entrarCompleto(page);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByText('A sua sessão terminou')).toHaveCount(0);
  expect(est.logout).toBe(1);
  expect(page.url()).toBe(PAGINA);
});
