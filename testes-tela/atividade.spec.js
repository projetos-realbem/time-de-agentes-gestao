// Testes de tela da fase 2: atividade dos agentes (abas Fluxo e Registro) e as mudanças na administração.
// Mesmo padrão dos outros: Supabase simulado por page.route, dados fictícios (apelidos de bicho, e-mails em
// example.com), nada vai à rede. Contrato: time_agentes/LEIAME.md (fase 2) e a migration 20261215e.
const { test, expect } = require('@playwright/test');
const { montar, CATALOGO, catalogoSemFator, execucoesContrato, entrarComSenha, conferirArmazenamento, instalarRelogio, PAGINA, USER_ID, CODIGO } = require('./simulador');

const OUTRO = '00000000-0000-4000-8000-000000000002';
const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const T0 = Date.now();
const MIN = 60000, H = 3600000, D = 86400000;
const iso = ms => new Date(T0 - ms).toISOString();
const copia = () => ({ ultima_tentativa: { em: iso(2 * D), resultado: 'aceita', motivo: null, commit: 'abcdef1234567890' },
  ultima_copia: { em: iso(2 * D), commit: 'abcdef1234567890' }, dias_desde_ultima_copia: 2, alertas: [] });
const projeto = (id, nome) => ({ id, nome, vitrine_publica: false, ve_seguranca: false, copia: copia(), numeros: { abertos: 1, prioridade_1: 0, andamento: 0, concluidos_30_dias: 0 } });

const LEITOR = { admin_painel: false, ve_atividade: false, projetos: [projeto('rudder-pm', 'Rudder PM')] };
const GESTOR = { admin_painel: false, ve_atividade: true, atividade_alerta: false, projetos: [projeto('rudder-pm', 'Rudder PM')] };
const GESTOR_SEM_PROJETO = { admin_painel: false, ve_atividade: true, atividade_alerta: false, projetos: [] };
const ADMIN = { admin_painel: true, ve_atividade: true, atividade_alerta: false, projetos: [projeto('rudder-pm', 'Rudder PM'), projeto('aferi', 'Aferi')] };

const agente = (codigo, o) => Object.assign({ agente: codigo, execucoes: 0, ok: 0, falhou: 0, interrompido: 0, sem_sinal: 0, rodando: 0,
  duracao_seg: 0, com_duracao: 0, duracao_ok_seg: 0, ultima_inicio: iso(3 * H) }, o);
// Totais do resumo cheio: 26 execuções, 21 concluídas, 3 não concluídas (24 terminadas: 88%), 11.640 s de trabalho em 23
// execuções com duração. No teste "Fluxo com dados", o catálogo vem com o cientista de dados sem fator (a exceção
// do ADR 0005): estimativa = 1800×60 (PO) + 120×60 (arquiteto) + 7200×50 (QA) = 475.200 s = 132 h; o cientista
// (600 s concluídos) fica fora.
const AGENTES_CHEIO = [
  agente('arquiteto', { execucoes: 3, ok: 3, duracao_seg: 120, com_duracao: 3, duracao_ok_seg: 120 }),
  agente('cientista-de-dados', { execucoes: 2, ok: 2, duracao_seg: 600, com_duracao: 2, duracao_ok_seg: 600 }),
  agente('product-owner', { execucoes: 5, ok: 5, duracao_seg: 1800, com_duracao: 5, duracao_ok_seg: 1800 }),
  agente('qa-revisor', { execucoes: 15, ok: 11, falhou: 1, interrompido: 1, sem_sinal: 1, rodando: 1, duracao_seg: 9120, com_duracao: 13, duracao_ok_seg: 7200 }),
  agente('ux-ui', { execucoes: 1, rodando: 1 })
];
const resumo = o => Object.assign({
  periodo: { dias: 30, desde: iso(30 * D), ate: iso(0) }, gerado_em: iso(0),
  agora: [
    // o servidor não manda apelido no "agora"; se mandar, a página não mostra (segunda trava)
    { agente: 'ux-ui', projeto: 'rudder-pm', projeto_nome: 'Rudder PM', inicio: iso(22 * MIN), apelido: 'tucano-secreto' },
    { agente: 'qa-revisor', projeto: '(outro)', projeto_nome: null, inicio: iso(150 * MIN) }
  ],
  agentes: AGENTES_CHEIO,
  projetos: [
    { projeto: 'rudder-pm', projeto_nome: 'Rudder PM', execucoes: 20, ok: 17, nao_concluidas: 2, rodando: 1, duracao_seg: 9000, ultima_inicio: iso(22 * MIN) },
    { projeto: '(outro)', projeto_nome: null, execucoes: 4, ok: 3, nao_concluidas: 1, rodando: 1, duracao_seg: 2040, ultima_inicio: iso(150 * MIN) },
    { projeto: '(sem projeto)', projeto_nome: null, execucoes: 2, ok: 1, nao_concluidas: 0, rodando: 0, duracao_seg: 600, ultima_inicio: iso(2 * D) }
  ],
  projetos_90_dias: [{ projeto: 'rudder-pm', projeto_nome: 'Rudder PM' }, { projeto: 'lab-dame', projeto_nome: 'Lab Dame' }, { projeto: '(outro)', projeto_nome: null }, { projeto: '(sem projeto)', projeto_nome: null }],
  envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(22 * MIN) },
  alertas: { limite: [], dias_sem_aviso: 0 }
}, o || {});
const exec = (agente, apelido, situacao, minAtras, o) => Object.assign({ agente, projeto: 'rudder-pm', projeto_nome: 'Rudder PM', apelido, situacao,
  inicio: iso(minAtras * MIN), fim: situacao === 'rodando' || situacao === 'sem_sinal' ? null : iso((minAtras - 12) * MIN),
  duracao_seg: situacao === 'rodando' || situacao === 'sem_sinal' ? null : 720 }, o || {});
const EXECS = [exec('qa-revisor', 'tucano', 'ok', 30), exec('ux-ui', 'arara', 'rodando', 22), exec('arquiteto', null, 'sem_sinal', 300, { projeto: '(outro)', projeto_nome: null }),
  exec('dev-backend', 'Tucano', 'falhou', 400)];

let pagina, est;
const avisosConsole = [];
const semNulo = (pg) => pg.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t === 'null' || t === 'undefined' || t === 'NaN') r.push(n.parentElement.tagName); } return r; });
async function abrir(page, cenario) {
  pagina = page;
  avisosConsole.length = 0;
  page.on('console', m => avisosConsole.push(m.text()));
  est = await montar(page, Object.assign({ fatores: [FATOR] }, cenario));
  if (cenario.relogio) await instalarRelogio(page, { time: T0 });
  await page.goto(PAGINA + (cenario.hash || ''));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
}
async function entrar(page, meus, rpc, extra) {
  await abrir(page, Object.assign({ rpc: Object.assign({ meus_projetos: meus, vitrine: { projetos: [] } }, rpc || {}) }, extra || {}));
  await entrarComSenha(page);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toBeVisible();
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}
const chamadas = nome => est.chamadas.filter(c => c.nome === nome);
const cartaoNum = (page, rotulo) => page.locator('dl.fileira.f7 > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });
const esconderAba = (page, oculto) => page.evaluate(o => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => o });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (o ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, oculto);
// para conferir que NADA foi pedido: dá tempo a um pedido que já tenha saído chegar ao simulador
const assentar = page => page.waitForTimeout(400);
const AUTORIA = 'Estes registros vêm das máquinas sem prova de autoria; não servem para atribuir um fato a uma pessoa.';
// "Como calculamos" (mockup docs/design/fatores/mockup-como-calculamos.html, textos exatos aprovados em 21/12/2026)
const TEXTOS_COMO = [
  'É uma estimativa, não uma medição. Serve só para mostrar a ordem de grandeza do uso da ferramenta.',
  'Conta, em cada papel: duração somada das execuções concluídas no período × fator do papel. O total soma os papéis que têm fator. Nunca é calculada por apelido.',
  'O fator é uma premissa, não foi medido. Diz quantas horas uma pessoa levaria, sem IA, para cada hora de trabalho do agente. Depende do tipo de entrega do papel: documento × 60, misto × 50, código × 40. O resultado pode errar em 2 a 3 vezes, para mais ou para menos.',
  'Não serve para avaliar pessoas. Também não mede horas economizadas: não desconta o tempo de quem pede, revisa e corrige o trabalho dos agentes.'];
const NOTA_PENDENTE = 'Agente ainda não cadastrado fica sem fator e fora da soma. Quando for cadastrado, recebe o fator do seu tipo de entrega.';
const NOTA_PAPEL = 'Papel sem fator fica fora da soma.';

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // 7.1: só a chave de sessão da página no sessionStorage; nada em localStorage, cookies,
  // IndexedDB, Cache Storage ou service worker
  await conferirArmazenamento(pagina);
  // nenhuma violação da política de conteúdo, nenhum erro de script
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await semNulo(pagina)).toEqual([]);
  for (const c of est.chamadas) expect(c.perfil).toBe('time_agentes_api');
  // apelidos de teste nunca no console, no endereço nem no título
  const apelidos = /tucano|arara/i;
  expect(avisosConsole.filter(t => apelidos.test(t))).toEqual([]);
  expect(pagina.url()).not.toMatch(apelidos);
  expect(await pagina.title()).not.toMatch(apelidos);
  pagina = null;
});

// ---------------------------------------------------------------------------------------------
// Quem vê as abas
// ---------------------------------------------------------------------------------------------
test('leitor sem ve_atividade: nenhuma aba, nenhuma palavra da atividade e #/fluxo e #/registro levam à visão geral', async ({ page }) => {
  await entrar(page, LEITOR, {}, { hash: '#/fluxo' });
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.getByText(/Fluxo|Registro de execuções|atividade dos agentes|Gestor da ferramenta/)).toHaveCount(0);
  await page.evaluate(() => { location.hash = '#/registro'; });
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('link', { name: /Rudder PM/ })).toBeVisible();
  expect(est.chamadas.filter(c => /^atividade_|^adm_/.test(c.nome))).toEqual([]);
});

test('gestor com projeto: abas Backlog, Fluxo e Registro; a fileira do backlog fica dentro da aba; setas trocam de aba', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo(), atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0 } });
  const abas = page.getByRole('tab');
  await expect(abas).toHaveText(['Backlog', 'Fluxo', 'Registro']);
  await expect(page.getByRole('tab', { name: 'Backlog' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#painel-vg dl.fileira')).toHaveCount(1);
  expect(chamadas('atividade_resumo')).toHaveLength(0);
  await page.getByRole('tab', { name: 'Backlog' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#\/fluxo$/);
  await expect(page.getByRole('tab', { name: 'Fluxo' })).toBeFocused();
  await expect(page).toHaveTitle('Fluxo · Time de agentes da Realbem');
  await expect(page.getByText('Uso dos agentes do plugin nas máquinas com o envio ligado.')).toBeVisible();
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/#\/registro$/);
  await expect(page).toHaveTitle('Registro · Time de agentes da Realbem');
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/#\/$/);
  // trocar de aba dentro da visão geral não pede meus_projetos de novo
  expect(chamadas('meus_projetos')).toHaveLength(1);
});

test('gestor sem projeto: só Fluxo e Registro, e #/ abre o Fluxo', async ({ page }) => {
  await entrar(page, GESTOR_SEM_PROJETO, { atividade_resumo: resumo() });
  await expect(page).toHaveURL(/#\/fluxo$/);
  await expect(page.getByRole('tab')).toHaveText(['Fluxo', 'Registro']);
  await expect(page.getByText(/pedir|Peça a um administrador do painel para ligar você a um projeto/)).toHaveCount(0);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
});

test('administrador sem o papel de gestor também vê a atividade', async ({ page }) => {
  await entrar(page, Object.assign({}, ADMIN, { ve_atividade: false }), { atividade_resumo: resumo() });
  await expect(page.getByRole('tab')).toHaveText(['Backlog', 'Fluxo', 'Registro']);
});

// ---------------------------------------------------------------------------------------------
// Fluxo: conteúdo, estimativa e estados
// ---------------------------------------------------------------------------------------------
test('Fluxo com dados: números, estimativa com a regra, "agora" sem apelido, agentes na ordem do fluxo e por projeto', async ({ page }) => {
  // agente-novo: código fora do catálogo (pendente), com execução concluída
  await entrar(page, GESTOR, { atividade_resumo: resumo({ catalogo: catalogoSemFator('cientista-de-dados'), agentes: AGENTES_CHEIO.concat([agente('agente-novo', { execucoes: 1, ok: 1, duracao_seg: 60, com_duracao: 1, duracao_ok_seg: 60 })]),
    pendentes: [{ agente: 'agente-novo', apareceu_em: iso(2 * H), execucoes: 1 }] }) }, { hash: '#/fluxo' });
  await expect(page.getByText(AUTORIA)).toBeVisible();
  expect(chamadas('atividade_resumo')[0].args).toEqual({ p_dias: 30, p_atualizacao: false });
  await expect(page.locator('.quando')).toHaveText(/^Atualizado às \d{2}:\d{2}:\d{2}$/);
  await expect(page.getByRole('button', { name: 'Atualizar' })).toBeVisible();
  // fileira
  await expect(cartaoNum(page, 'Agentes no time').locator('.valor')).toHaveText('10');
  await expect(cartaoNum(page, 'Agentes no time')).toContainText('6 usados no período');
  await expect(cartaoNum(page, 'Rodando agora').locator('.valor')).toHaveText('2');
  await expect(cartaoNum(page, 'Rodando agora')).toContainText('Em 2 agentes');
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('27');
  await expect(cartaoNum(page, 'Concluídas').locator('.valor')).toHaveText('22');
  await expect(cartaoNum(page, 'Concluídas')).toContainText('88% das que terminaram');
  await expect(cartaoNum(page, 'Não concluídas')).toContainText('Falhou 1 · Interrompidas 1 · Sem sinal 1');
  await expect(cartaoNum(page, 'Horas de trabalho dos agentes').locator('.valor')).toHaveText('3 h 15 min');
  // estimativa pronta do banco; os papéis sem fator (cientista de dados e o pendente, como código) ficam fora
  const est7 = cartaoNum(page, 'Horas de uma squad humana (estimativa)');
  await expect(est7.locator('.valor')).toHaveText('132 h');
  await expect(est7.locator('.bloco')).toHaveText('Não inclui Cientista de dados e agente-novo, sem fator. ');
  await expect(est7.locator('.bloco .mono')).toHaveText('agente-novo');
  await expect(est7).not.toContainText('Sem o Cientista de dados');
  await est7.getByRole('button', { name: 'Como calculamos a estimativa de horas de uma squad humana' }).click();
  const jan = page.getByRole('dialog', { name: 'Como calculamos as horas de uma squad humana' });
  await expect(jan.locator('p').first()).toHaveText(TEXTOS_COMO[0]);
  const fatores = await jan.locator('tbody tr').evaluateAll(trs => trs.map(t => [...t.children].map(c => c.textContent).join(' = ')));
  expect(fatores).toEqual(['Product Owner = Documento = × 60', 'Cientista de dados = —sem tipo = Sem fator: fora da soma', 'Go-to-market = Documento = × 60',
    'Arquiteto = Documento = × 60', 'UX/UI = Documento = × 60', 'Dev Backend/DBA = Código = × 40', 'Dev Frontend = Código = × 40', 'QA = Misto = × 50',
    'Segurança/LGPD = Documento = × 60', 'DevOps = Código = × 40', 'agente-novo⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma']);
  await expect(jan.locator('p.nota-fora')).toHaveText(NOTA_PENDENTE);
  await page.getByRole('button', { name: 'Fechar' }).click();
  await expect(est7.getByRole('button', { name: /Como calculamos/ })).toBeFocused();
  // agora: só agente, projeto e desde; nunca o apelido
  const agora = page.locator('table').filter({ has: page.locator('caption', { hasText: 'Agentes rodando agora' }) });
  await expect(agora.locator('tbody tr')).toHaveCount(2);
  await expect(agora.locator('tbody tr').first()).toContainText('UX/UI');
  await expect(agora.locator('tbody tr').first()).toContainText('(há 22 min)');
  await expect(agora.locator('tbody tr').nth(1)).toContainText('(há 2 h 30 min) ⏱ (sem aviso de fim ainda)');
  await expect(page.getByText(/tucano/i)).toHaveCount(0);
  // agentes: os dez do catálogo na ordem do fluxo, o pendente no fim
  const nomes = await page.locator('ul.agentes a.ag .nome').allTextContents();
  expect(nomes).toEqual(['Product Owner', 'Cientista de dados', 'Go-to-market', 'Arquiteto', 'UX/UI', 'Dev Backend/DBA', 'Dev Frontend', 'QA', 'Segurança/LGPD', 'DevOps', 'agente-novo']);
  const qa = page.getByRole('link', { name: /^QA: 15 execuções nos últimos 30 dias, 11 concluídas, 3 não concluídas, 1 rodando agora\. Estimativa de squad humana: 100 h\. Ver as execuções\.$/ });
  await expect(qa).toHaveClass(/rodando/);
  await expect(qa.locator('.luz')).toHaveText('Rodando');
  await expect(page.getByRole('link', { name: /^Cientista de dados: .*Estimativa de squad humana: sem estimativa\./ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Go-to-market: 0 execuções/ })).toContainText('Nenhuma execução no período');
  const novo = page.getByRole('link', { name: /^agente-novo \(ainda não cadastrado\): 1 execução .*Estimativa de squad humana: sem estimativa\./ });
  await expect(novo.locator('.nome')).toHaveClass(/\bmono\b/);
  await expect(novo.locator('.apoio')).toHaveText('⚠ Ainda não cadastrado');
  await expect(novo.locator('.ver')).toHaveText('Ver as execuções →');
  await expect(page.getByText('Agente fora da lista desta página')).toHaveCount(0);
  // barras decorativas só com dois ou mais agentes usados
  expect(await page.locator('ul.agentes .barra[aria-hidden="true"]').count()).toBe(6);
  // por projeto: nome e identificador; (outro) e (sem projeto) com as notas; sem link para administração (gestor)
  const pp = page.locator('table').filter({ has: page.locator('caption', { hasText: 'Execuções por projeto' }) });
  await expect(pp.locator('tbody tr')).toHaveCount(3);
  await expect(pp.locator('tbody tr').first()).toContainText('Rudder PMrudder-pm');
  await expect(page.getByText('(outro): o agente rodou numa pasta que não está cadastrada em nenhum projeto.')).toBeVisible();
  await expect(page.getByText(/\(sem projeto\): o agente rodou fora de uma pasta de projeto/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir aos projetos' })).toHaveCount(0);
  // trocar o período chama de novo com p_atualizacao falso
  await page.getByLabel('Período').selectOption('7');
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(2);
  expect(chamadas('atividade_resumo')[1].args).toEqual({ p_dias: 7, p_atualizacao: false });
  // "Atualizar" também é falso (é a própria pessoa pedindo)
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(3);
  expect(chamadas('atividade_resumo')[2].args).toEqual({ p_dias: 7, p_atualizacao: false });
  await expect(page.locator('p.sr[role="status"]')).toHaveText(/^Atividade atualizada às \d{2}:\d{2}:\d{2}\.$/);
  // cartão do agente (pelo teclado) leva ao Registro filtrado pelo agente e pelo período
  await page.getByRole('link', { name: /^QA:/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/registro$/);
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(1);
  expect(chamadas('atividade_execucoes')[0].args).toMatchObject({ p_dias: 7, p_agente: 'qa-revisor', p_apelido: null, p_cursor: null });
  await expect(page.getByLabel('Agente')).toHaveValue('qa-revisor');
});

test('Fluxo do administrador: link para cadastrar pastas e "Avalie trocar a chave" no alerta geral', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ alertas: { limite: [{ tipo: 'global', vezes: 40, primeira_em: iso(2 * D), ultima_em: iso(2 * D - H) }], dias_sem_aviso: 0 } }) }, { hash: '#/fluxo' });
  await expect(page.getByRole('link', { name: 'Ir aos projetos' })).toHaveAttribute('href', '#/admin/projetos');
  await expect(page.getByText(/Avalie trocar a chave de envio\./)).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// "Como calculamos": tipo de entrega e fator de cada papel (contrato do campo familia, 4 e 6.2)
// ---------------------------------------------------------------------------------------------
const COM_DURACAO = c => agente(c, { execucoes: 1, ok: 1, duracao_seg: 60, com_duracao: 1, duracao_ok_seg: 60 });
async function abrirComo(page, o) {
  await entrar(page, GESTOR, { atividade_resumo: resumo(o) }, { hash: '#/fluxo' });
  await cartaoNum(page, 'Horas de uma squad humana (estimativa)').getByRole('button', { name: 'Como calculamos a estimativa de horas de uma squad humana' }).click();
  const jan = page.getByRole('dialog', { name: 'Como calculamos as horas de uma squad humana' });
  await expect(jan).toBeVisible();
  return jan;
}
const linhasComo = jan => jan.locator('tbody tr').evaluateAll(trs => trs.map(t => [...t.children].map(c => c.textContent).join(' = ')));
const TABELA_PADRAO = ['Product Owner = Documento = × 60', 'Cientista de dados = Misto = × 50', 'Go-to-market = Documento = × 60', 'Arquiteto = Documento = × 60',
  'UX/UI = Documento = × 60', 'Dev Backend/DBA = Código = × 40', 'Dev Frontend = Código = × 40', 'QA = Misto = × 50', 'Segurança/LGPD = Documento = × 60', 'DevOps = Código = × 40'];

test('Como calculamos: quatro parágrafos do mockup, cabeçalhos, legenda, uma linha por papel na ordem e sem frase embaixo; o tipo só aparece na janela', async ({ page }) => {
  const jan = await abrirComo(page, {});
  await expect(jan.locator('p:not(.nota-fora)')).toHaveText(TEXTOS_COMO);
  await expect(page.getByText(/calibrado pela mediana/)).toHaveCount(0);
  await expect(jan.locator('table caption')).toHaveText('Tipo de entrega e fator de cada papel');
  await expect(jan.locator('table caption')).toHaveClass(/\bsr\b/);
  await expect(jan.getByRole('columnheader')).toHaveText(['Papel', 'Tipo de entrega', 'Fator']);
  await expect(jan.getByRole('table', { name: 'Tipo de entrega e fator de cada papel' })).toBeVisible();
  expect(await linhasComo(jan)).toEqual(TABELA_PADRAO);
  await expect(jan.locator('.nota-fora')).toHaveCount(0);
  await expect(jan.locator('.pend-rot')).toHaveCount(0);
  // foco em "Fechar"; Esc fecha e devolve o foco ao botão
  await expect(jan.getByRole('button', { name: 'Fechar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Como calculamos a estimativa de horas de uma squad humana' })).toBeFocused();
  // fora da janela, a família não aparece em texto nem em atributo
  const html = await page.evaluate(() => document.documentElement.outerHTML);
  expect(html).not.toMatch(/familia|Tipo de entrega|\bDocumento\b|\bdocumento\b|\bMisto\b|\bmisto\b/);
  // o texto do cartão não muda (sem papel sem fator, sem frase)
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.bloco')).toHaveCount(0);
});

test('Como calculamos: a página não deduz o tipo pelo fator nem o fator pelo tipo', async ({ page }) => {
  const cat = CATALOGO.map(a => (a.codigo === 'dev-frontend' ? Object.assign({}, a, { fator: 60, familia: 'codigo' })
    : a.codigo === 'product-owner' ? Object.assign({}, a, { fator: 40, familia: 'documento' }) : a.codigo === 'qa-revisor' ? Object.assign({}, a, { fator: 61 }) : a));
  const jan = await abrirComo(page, { catalogo: cat });
  const linhas = await linhasComo(jan);
  expect(linhas[0]).toBe('Product Owner = Documento = × 40');
  expect(linhas[6]).toBe('Dev Frontend = Código = × 60');
  expect(linhas[7]).toBe('QA = Misto = × 61');
  // o parágrafo 3 é texto fixo, não montado a partir do catálogo
  await expect(jan.locator('p').nth(2)).toHaveText(TEXTOS_COMO[2]);
});

test('Como calculamos: família ausente, null ou desconhecida (banco sem o campo) vira "—" com "sem tipo", sem erro de carga', async ({ page }) => {
  // banco antigo: nenhum item tem a chave familia
  const antigo = CATALOGO.map(a => { const b = Object.assign({}, a); delete b.familia; return b; });
  const jan = await abrirComo(page, { catalogo: antigo });
  await expect(page.getByText(/Não foi possível carregar/)).toHaveCount(0);
  expect(await linhasComo(jan)).toEqual(TABELA_PADRAO.map(l => l.replace(/ = (Documento|Código|Misto) = /, ' = —sem tipo = ')));
  const tipo = jan.locator('tbody tr').first().locator('td').nth(1);
  await expect(tipo.locator('[aria-hidden="true"]')).toHaveText('—');
  await expect(tipo.locator('.sr')).toHaveText('sem tipo');
  await expect(jan.locator('.nota-fora')).toHaveCount(0);
});

test('Como calculamos: valores de família fora dos três (null, maiúscula, acento, vazio, número, outro texto) viram "—"', async ({ page }) => {
  const trocas = { 'product-owner': null, 'cientista-de-dados': 'Misto', 'go-to-market': 'documento ', arquiteto: '', 'ux-ui': 7, 'dev-backend': 'código',
    'dev-frontend': { x: 1 }, 'qa-revisor': 'toString', 'seguranca-lgpd': '<b>documento</b>' };
  const cat = CATALOGO.map(a => (Object.prototype.hasOwnProperty.call(trocas, a.codigo) ? Object.assign({}, a, { familia: trocas[a.codigo] }) : a));
  const jan = await abrirComo(page, { catalogo: cat });
  expect(await linhasComo(jan)).toEqual(['Product Owner = —sem tipo = × 60', 'Cientista de dados = —sem tipo = × 50', 'Go-to-market = —sem tipo = × 60',
    'Arquiteto = —sem tipo = × 60', 'UX/UI = —sem tipo = × 60', 'Dev Backend/DBA = —sem tipo = × 40', 'Dev Frontend = —sem tipo = × 40', 'QA = —sem tipo = × 50',
    'Segurança/LGPD = —sem tipo = × 60', 'DevOps = Código = × 40']);
  await expect(jan.locator('b')).toHaveCount(0);
});

test('Como calculamos: papel do catálogo sem fator tem "—" (mesmo com família) e "Sem fator: fora da soma", e a frase de papel sem fator', async ({ page }) => {
  const cat = CATALOGO.map(a => (a.codigo === 'cientista-de-dados' ? Object.assign({}, a, { fator: null, familia: 'misto' }) : a));
  const jan = await abrirComo(page, { catalogo: cat, agentes: [COM_DURACAO('cientista-de-dados'), COM_DURACAO('qa-revisor')] });
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.bloco')).toHaveText('Não inclui Cientista de dados, sem fator. ');
  const linhas = await linhasComo(jan);
  expect(linhas).toHaveLength(10);
  expect(linhas[1]).toBe('Cientista de dados = —sem tipo = Sem fator: fora da soma');
  await expect(jan.locator('.pend-rot')).toHaveCount(0);
  await expect(jan.locator('p.nota-fora')).toHaveText(NOTA_PAPEL);
});

test('Como calculamos: agente não cadastrado em sem_fator ganha linha no fim (código mono, marca, "—", sem fator) e a frase do cadastro', async ({ page }) => {
  const jan = await abrirComo(page, { agentes: [COM_DURACAO('qa-revisor'), COM_DURACAO('suporte')], pendentes: [{ agente: 'suporte', apareceu_em: iso(H), execucoes: 1 }] });
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.bloco')).toHaveText('Não inclui suporte, sem fator. ');
  expect(await linhasComo(jan)).toEqual(TABELA_PADRAO.concat(['suporte⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma']));
  const ultima = jan.locator('tbody tr').last();
  await expect(ultima.locator('td').first().locator('.mono')).toHaveText('suporte');
  await expect(ultima.locator('.pend-rot')).toHaveText('⚠ Ainda não cadastrado');
  await expect(ultima.locator('.pend-rot [aria-hidden="true"]')).toHaveText('⚠ ');
  await expect(ultima.locator('td').nth(1).locator('.sr')).toHaveText('sem tipo');
  await expect(ultima.locator('td').nth(2)).toHaveClass(/\bn\b/);
  await expect(jan.locator('p.nota-fora')).toHaveText(NOTA_PENDENTE);
});

test('Como calculamos: papel sem fator e agente não cadastrado juntos: os dois aparecem e vale a frase do cadastro; a ordem do banco é mantida', async ({ page }) => {
  const jan = await abrirComo(page, { catalogo: catalogoSemFator('devops'),
    estimativa: { segundos: 3600, sem_fator: ['devops', 'juridico', 'suporte'] },
    pendentes: [{ agente: 'suporte', apareceu_em: iso(H), execucoes: 1 }, { agente: 'juridico', apareceu_em: iso(2 * H), execucoes: 1 }] });
  const linhas = await linhasComo(jan);
  expect(linhas).toHaveLength(12);
  expect(linhas[9]).toBe('DevOps = —sem tipo = Sem fator: fora da soma');
  expect(linhas.slice(10)).toEqual(['juridico⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma', 'suporte⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma']);
  await expect(jan.locator('p.nota-fora')).toHaveText(NOTA_PENDENTE);
});

test('Como calculamos: pendente que não está em sem_fator não ganha linha; código com sinais de HTML não ganha linha nem vira elemento', async ({ page }) => {
  const jan = await abrirComo(page, { estimativa: { segundos: 3600, sem_fator: ['<img src=x>'] },
    pendentes: [{ agente: 'suporte', apareceu_em: iso(H), execucoes: 0 }] });
  const linhas = await linhasComo(jan);
  expect(linhas).toEqual(TABELA_PADRAO);
  expect(linhas.join('|')).not.toContain('suporte');
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(jan.locator('.pend-rot')).toHaveCount(0);
});

// Sugestão S1 da Segurança (parecer de fatores): a janela usa o mesmo codigoValido() da faixa de pendentes; código fora
// do formato do banco (minúsculas, números e hífen; 2 a 40 caracteres) não ganha linha de "ainda não cadastrado".
test('Como calculamos: só código no formato válido ganha linha de não cadastrado (S1)', async ({ page }) => {
  const jan = await abrirComo(page, { estimativa: { segundos: 3600,
    sem_fator: ['<img src=x>', 'Suporte', 'a', 'x'.repeat(41), 'agente_novo', '-juridico', 'juridico-', 'juridico', 7, null, 'x'.repeat(40)] } });
  const linhas = await linhasComo(jan);
  expect(linhas.slice(0, 10)).toEqual(TABELA_PADRAO);
  expect(linhas.slice(10)).toEqual(['juridico⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma',
    'x'.repeat(40) + '⚠ Ainda não cadastrado = —sem tipo = Sem fator: fora da soma']);
  await expect(jan.locator('p.nota-fora')).toHaveText(NOTA_PENDENTE);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('Como calculamos em 375 px: sem rolagem lateral; com 5 não cadastrados (15 linhas) a janela rola por dentro; no máximo 5', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  const pend = ['agente-a', 'agente-b', 'agente-c', 'agente-d', 'agente-e', 'agente-f'];
  const jan = await abrirComo(page, { estimativa: { segundos: 3600, sem_fator: pend }, pendentes: pend.map(a => ({ agente: a, apareceu_em: iso(H), execucoes: 1 })) });
  await expect(jan.locator('tbody tr')).toHaveCount(15);
  await expect(jan.locator('tbody tr').last()).toContainText('agente-e');
  const medidas = await jan.evaluate(d => ({ sw: d.scrollWidth, cw: d.clientWidth, sh: d.scrollHeight, ch: d.clientHeight, w: d.getBoundingClientRect().width,
    doc: document.documentElement.scrollWidth }));
  expect(medidas.sw).toBeLessThanOrEqual(medidas.cw);
  expect(medidas.w).toBeLessThanOrEqual(375);
  expect(medidas.doc).toBeLessThanOrEqual(375);
  expect(medidas.sh).toBeGreaterThan(medidas.ch);
  const fechar = jan.getByRole('button', { name: 'Fechar' });
  await expect(fechar).toBeFocused();
  expect((await fechar.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('Fluxo com pouco dado: sem percentual abaixo de 10 terminadas e sem barra com um agente só', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo({ agora: [], projetos: [{ projeto: 'rudder-pm', projeto_nome: 'Rudder PM', execucoes: 3, ok: 2, nao_concluidas: 1, rodando: 0, duracao_seg: 300, ultima_inicio: iso(H) }],
    agentes: [agente('dev-frontend', { execucoes: 3, ok: 2, falhou: 1, duracao_seg: 300, com_duracao: 3, duracao_ok_seg: 200 })] }) }, { hash: '#/fluxo' });
  await expect(cartaoNum(page, 'Concluídas')).toContainText('Das 3 que terminaram');
  await expect(page.getByText(/%/)).toHaveCount(0);
  await expect(page.locator('ul.agentes .barra')).toHaveCount(0);
  await expect(page.getByText('Nenhum agente rodando agora.')).toBeVisible();
  await expect(cartaoNum(page, 'Rodando agora')).toContainText('Nenhum agente rodando');
  // 200 s × 40 = 8.000 s
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.valor')).toHaveText('2 h 13 min');
  await expect(page.getByRole('link', { name: /^Dev Frontend:/ })).toContainText('Estimativa de squad humana: 2 h 13 min');
});

test('Fluxo sem nenhuma execução, nunca: explica que o envio vem ligado, sem chave nem endereço, e sem números', async ({ page }) => {
  const nada = resumo({ agora: [], agentes: [], projetos: [], projetos_90_dias: [], envio: { primeiro_aviso_em: null, ultimo_aviso_em: null }, alertas: { limite: [], dias_sem_aviso: null } });
  await entrar(page, GESTOR, { atividade_resumo: nada, atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0 } }, { hash: '#/fluxo' });
  await expect(page.getByRole('heading', { name: 'Ainda não chegou nenhuma execução' })).toBeVisible();
  await expect(page.getByText('As execuções aparecem aqui quando alguém usa um agente do plugin agentes-realbem (antigo time-de-produto) com o envio ligado.', { exact: true })).toBeVisible();
  await expect(page.getByText(/precisa do Node\.js 18 ou mais novo na máquina/)).toBeVisible();
  await expect(page.getByText(/seção "Painel de atividade" no README do plugin agentes-realbem\./)).toBeVisible();
  await expect(page.getByText(AUTORIA)).toBeVisible();
  await expect(page.locator('dl.fileira')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Totais por mês' })).toBeHidden();
  const texto = await page.locator('#painel-vg').innerText();
  expect(texto).not.toMatch(/supabase|functions\/v1|ta-aviso|x-ta-chave|TA_AVISO/i);
  // administrador não aparece para o gestor
  await expect(page.getByText(/Confira também se as pastas/)).toHaveCount(0);
  // o Registro mostra o mesmo estado, sem os filtros
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.getByRole('heading', { name: 'Ainda não chegou nenhuma execução' })).toBeVisible();
  await expect(page.getByLabel('Apelido (exato)')).toBeHidden();
});

test('Fluxo com período sem execução: zeros, dez agentes parados e "Ver os últimos 90 dias"', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: a => (a.p_dias === 90 ? resumo({ periodo: { dias: 90 } }) : resumo({ agora: [], agentes: [], projetos: [], envio: { primeiro_aviso_em: iso(80 * D), ultimo_aviso_em: iso(40 * D) } })) }, { hash: '#/fluxo' });
  await expect(page.getByText('Nenhuma execução nos últimos 30 dias.')).toBeVisible();
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('0');
  await expect(cartaoNum(page, 'Concluídas').locator('.compl')).toHaveText('—sem informação');
  await expect(page.locator('ul.agentes a.ag')).toHaveCount(10);
  await expect(page.locator('ul.agentes a.ag.zero')).toHaveCount(10);
  await expect(page.getByRole('heading', { name: /Por projeto/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver os últimos 90 dias' }).click();
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await expect(page.getByLabel('Período')).toHaveValue('90');
  expect(chamadas('atividade_resumo')[1].args).toEqual({ p_dias: 90, p_atualizacao: false });
});

test('Fluxo carregando e com erro: mensagem, "Tentar de novo" e a barra de controle continua', async ({ page }) => {
  let soltar; let falhar = true;
  await entrar(page, GESTOR, { atividade_resumo: () => (falhar ? new Promise(r => { soltar = () => r({ __status: 500, body: { code: 'XX000', message: 'erro' } }); }) : resumo()) }, { hash: '#/fluxo' });
  await expect(page.getByText('Carregando a atividade dos agentes...')).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(1);
  await expect(page.getByLabel('Período')).toBeVisible();
  falhar = false; soltar();
  await expect(page.getByText(/Não foi possível carregar a atividade dos agentes: o serviço está instável agora/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Atualizar' })).toBeVisible();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
});

test('Fluxo com alertas: limite geral, limite por apelido e dias sem aviso, sem dizer quem; marca na aba', async ({ page }) => {
  const al = { limite: [{ tipo: 'apelido', vezes: 3, primeira_em: iso(3 * D), ultima_em: iso(D) }, { tipo: 'global', vezes: 50, primeira_em: iso(2 * D), ultima_em: iso(2 * D - H) }], dias_sem_aviso: 4 };
  await entrar(page, Object.assign({}, GESTOR, { atividade_alerta: true }), { atividade_resumo: resumo({ alertas: al, envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(4 * D) } }) });
  // a marca vem de meus_projetos e é lida "Fluxo, com alerta"
  await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Registro' })).toHaveText('Registro');
  await page.getByRole('tab', { name: /Fluxo/ }).click();
  const faixas = page.locator('#painel-vg .faixa.atencao');
  await expect(faixas).toHaveCount(3);
  await expect(faixas.nth(0)).toContainText('O limite geral de envio foi atingido.');
  await expect(faixas.nth(0)).not.toContainText('Avalie trocar a chave');
  await expect(faixas.nth(1)).toContainText('O limite por apelido foi atingido 3 vezes nos últimos 7 dias');
  await expect(faixas.nth(2)).toContainText('Nenhum aviso chega há 4 dias.');
  // sem role: não é anunciado a cada 30 s
  expect(await faixas.evaluateAll(fs => fs.map(f => f.getAttribute('role')))).toEqual([null, null, null]);
});

test('Fluxo: marca da aba acompanha o resumo (acende sem recarregar a página)', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo({ alertas: { limite: [], dias_sem_aviso: 5 }, envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(5 * D) } }) }, { hash: '#/fluxo' });
  await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// Fluxo: atualização automática a cada 30 s (decisão 1 de 15/12/2026)
// ---------------------------------------------------------------------------------------------
test('ciclo de 30 s com relógio controlado: p_atualizacao verdadeiro, foco mantido, pausa com a aba escondida e para ao sair do Fluxo', async ({ page }) => {
  let n = 0;
  await entrar(page, GESTOR, {
    atividade_resumo: () => { n++; return resumo({ agentes: AGENTES_CHEIO.map(l => (l.agente === 'product-owner' ? Object.assign({}, l, { execucoes: 5 + n }) : l)) }); },
    atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0 }
  }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('27');
  expect(chamadas('atividade_resumo').map(c => c.args.p_atualizacao)).toEqual([false]);
  const antes = await page.locator('.quando').textContent();
  // foco num cartão de agente: continua nele depois da atualização
  await page.getByRole('link', { name: /^Arquiteto:/ }).focus();
  await page.clock.runFor(29000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(1);
  await page.clock.runFor(1500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(2);
  expect(chamadas('atividade_resumo')[1].args).toEqual({ p_dias: 30, p_atualizacao: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('28');
  await expect(page.getByRole('link', { name: /^Arquiteto:/ })).toBeFocused();
  await expect(page.locator('.quando')).not.toHaveText(antes);
  // a atualização automática não é anunciada: o anúncio continua vazio e "Atualizado às" não é região viva
  await expect(page.locator('p.sr[role="status"]')).toHaveText('');
  expect(await page.locator('.quando').evaluate(e => [e.getAttribute('role'), e.getAttribute('aria-live'), e.closest('[aria-live],[role=status]')])).toEqual([null, null, null]);
  // aba do navegador escondida: nada
  await esconderAba(page, true);
  await page.clock.runFor(120000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(2);
  // de volta: atualiza (já passou mais de 30 s) e retoma o ciclo
  await esconderAba(page, false);
  await page.clock.runFor(100);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(3);
  expect(chamadas('atividade_resumo')[2].args.p_atualizacao).toBe(true);
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(4);
  // sai do Fluxo: para
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await page.clock.runFor(120000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(4);
  // volta ao Fluxo: primeira carga de novo com falso
  await page.getByRole('tab', { name: 'Fluxo' }).click();
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(5);
  expect(chamadas('atividade_resumo')[4].args.p_atualizacao).toBe(false);
  // vai para outra tela: para também
  await page.getByRole('link', { name: 'Visão geral' }).click();
  await expect(page.getByRole('tab', { name: 'Backlog' })).toHaveAttribute('aria-selected', 'true');
  await page.clock.runFor(120000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(5);
});

test('ciclo de 30 s: resposta que chega com a aba já escondida não agenda a próxima', async ({ page }) => {
  let soltar = null, n = 0;
  await entrar(page, GESTOR, { atividade_resumo: () => (++n === 2 ? new Promise(r => { soltar = () => r(resumo()); }) : resumo()) }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await page.clock.runFor(30500);
  await expect.poll(() => soltar !== null).toBe(true);
  const antes = await page.locator('.quando').textContent();
  await esconderAba(page, true);
  soltar();
  // espera a resposta atrasada ser desenhada (a hora muda), não só o texto da primeira carga
  await expect.poll(() => page.locator('.quando').textContent()).not.toBe(antes);
  await expect(page.locator('.quando')).toHaveText(/^Atualizado às/);
  await page.waitForFunction(() => true);
  await page.clock.runFor(120000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(2);
  await esconderAba(page, false);
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(3);
});

test('ciclo de 30 s: falha numa atualização automática mantém os números e tenta de novo no próximo ciclo', async ({ page }) => {
  let n = 0;
  await entrar(page, GESTOR, { atividade_resumo: () => (++n === 2 ? { __status: 503, body: { message: 'indisponivel' } } : resumo()) }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await page.clock.runFor(30500);
  await expect(page.locator('.quando')).toHaveText(/^Não foi possível atualizar às \d{2}:\d{2}:\d{2}\. Os números são das \d{2}:\d{2}:\d{2}\.$/);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(30500);
  await expect(page.locator('.quando')).toHaveText(/^Atualizado às/);
});

for (const tema of ['light', 'dark']) {
  test('contraste, tema ' + (tema === 'light' ? 'claro' : 'escuro') + ': luz "Rodando" 3:1 sobre o fundo, texto do cartão rodando e selos 4,5:1, foco visível', async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema });
    await entrar(page, GESTOR, { atividade_resumo: resumo() }, { hash: '#/fluxo' });
    const medidas = await page.evaluate(() => {
      const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = c => { const v = rgb(c).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const razao = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const fundo = getComputedStyle(document.body).backgroundColor;
      const card = document.querySelector('a.ag.rodando');
      const cs = getComputedStyle(card);
      const luz = getComputedStyle(card.querySelector('.luz'));
      return { luzFundo: razao(getComputedStyle(card.querySelector('.luz'), '::before').backgroundColor, fundo),
        textoRodando: razao(cs.color, cs.backgroundColor), luzTexto: razao(luz.color, cs.backgroundColor),
        apoio: razao(getComputedStyle(card.querySelector('.apoio')).color, cs.backgroundColor) };
    });
    // foco visível pelo teclado: do cartão do Arquiteto, Tab vai ao da UX/UI (rodando)
    await page.getByRole('link', { name: /^Arquiteto:/ }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: /^UX\/UI:/ })).toBeFocused();
    medidas.foco = await page.evaluate(() => { const f = getComputedStyle(document.activeElement); return f.outlineStyle + ' ' + f.outlineWidth; });
    expect(medidas.luzFundo).toBeGreaterThanOrEqual(3);
    expect(medidas.textoRodando).toBeGreaterThanOrEqual(4.5);
    expect(medidas.luzTexto).toBeGreaterThanOrEqual(4.5);
    expect(medidas.apoio).toBeGreaterThanOrEqual(4.5);
    expect(medidas.foco).toBe('solid 2px');
  });
}

test('luz "Rodando": pulso só sem pedido de menos movimento', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo() }, { hash: '#/fluxo' });
  const anim = () => page.locator('.luz').first().evaluate(e => getComputedStyle(e, '::before').animationName);
  expect(await anim()).toBe('pulso');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await anim()).toBe('none');
});

test('Totais por mês: só ao clicar, filtro por agente na página, mês corrente "(até hoje)"', async ({ page }) => {
  const meses = { meses: [
    { mes: '2026-12', parcial: true, agente: 'qa-revisor', execucoes: 14, ok: 11, nao_concluidas: 3, duracao_seg: 9120 },
    { mes: '2026-12', parcial: true, agente: 'arquiteto', execucoes: 2, ok: 2, nao_concluidas: 0, duracao_seg: 600 },
    { mes: '2026-11', parcial: false, agente: 'qa-revisor', execucoes: 4, ok: 4, nao_concluidas: 0, duracao_seg: 1200 }] };
  await entrar(page, GESTOR, { atividade_resumo: resumo(), atividade_mensal: meses }, { hash: '#/fluxo' });
  expect(chamadas('atividade_mensal')).toHaveLength(0);
  await page.getByRole('button', { name: 'Mostrar os totais por mês' }).click();
  await expect(page.locator('#f-mensal-agente')).toBeFocused();
  const tab = page.locator('table').filter({ has: page.locator('caption', { hasText: 'Totais por mês' }) });
  await expect(tab.locator('tbody tr')).toHaveCount(2);
  await expect(tab.locator('tbody tr').first()).toContainText('dez/2026 (até hoje)');
  await expect(tab.locator('tbody tr').first()).toContainText('16');
  await page.locator('#f-mensal-agente').selectOption('arquiteto');
  await expect(tab.locator('tbody tr')).toHaveCount(1);
  expect(chamadas('atividade_mensal')).toHaveLength(1);
});

// ---------------------------------------------------------------------------------------------
// Registro
// ---------------------------------------------------------------------------------------------
test('Registro: lista, contador, filtros pelo servidor e paginação pelo cursor com foco na primeira linha nova', async ({ page }) => {
  const pag1 = { execucoes: EXECS, tem_mais: true, proximo: 'c1f', total: 5 };
  const pag2 = { execucoes: [exec('devops', 'arara', 'interrompido', 600)], tem_mais: false, proximo: null, total: 5 };
  await entrar(page, GESTOR, { atividade_execucoes: a => (a.p_cursor === 'c1f' ? pag2 : pag1) }, { hash: '#/registro', relogio: true });
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await expect(page.getByText(AUTORIA)).toBeVisible();
  expect(chamadas('atividade_execucoes')[0].args).toEqual({ p_dias: 30, p_agente: null, p_projeto: null, p_situacoes: null, p_apelido: null, p_cursor: null, p_limite: 100 });
  await expect(page.locator('.contador')).toHaveText('Mostrando 4 de 5 execuções');
  const linhas = page.locator('table.reg tbody tr');
  await expect(linhas).toHaveCount(4);
  // sem o filtro de apelido não há coluna Apelido, nem se o servidor (contrato antigo) mandar o apelido
  expect(await page.locator('table.reg thead th').allTextContents()).toEqual(['Início', 'Agente', 'Projeto', 'Situação', 'Duração', 'Fim']);
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(0);
  expect(await page.locator('#painel-vg').innerText()).not.toMatch(/tucano|arara|sem apelido/i);
  await expect(linhas.nth(0).locator('td[data-r="Situação"]')).toHaveText('✓Concluída');
  await expect(linhas.nth(0).locator('td[data-r="Duração"]')).toHaveText('12 min');
  await expect(linhas.nth(1).locator('td[data-r="Duração"]')).toHaveText('há 22 min');
  await expect(linhas.nth(1).locator('td[data-r="Fim"]')).toHaveText('—sem informação');
  await expect(linhas.nth(2).locator('td[data-r="Projeto"]')).toHaveText('(outro)');
  // cabeçalhos não ordenam
  await expect(page.locator('table.reg th button, table.reg th[aria-sort]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar mais 100' }).click();
  await expect(linhas).toHaveCount(5);
  expect(chamadas('atividade_execucoes')[1].args).toMatchObject({ p_cursor: 'c1f', p_limite: 100 });
  await expect(linhas.nth(4)).toBeFocused();
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mostrar mais 100' })).toHaveCount(0);
  await expect(page.locator('.contador')).toHaveText('Mostrando 5 de 5 execuções');
  // filtros: cada mudança chama o servidor uma vez
  await page.getByLabel('Agente').selectOption('dev-backend');
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(3);
  expect(chamadas('atividade_execucoes')[2].args).toMatchObject({ p_agente: 'dev-backend', p_cursor: null });
  const opcoesProj = await page.getByLabel('Projeto').locator('option').allTextContents();
  expect(opcoesProj).toEqual(['Todos os projetos', 'Rudder PM', '(outro)', '(sem projeto)']);
  await page.getByLabel('Projeto').selectOption('(outro)');
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(4);
  expect(chamadas('atividade_execucoes')[3].args).toMatchObject({ p_projeto: '(outro)' });
  await page.locator('label.ficha').filter({ hasText: 'Rodando' }).click();
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(5);
  expect(chamadas('atividade_execucoes')[4].args.p_situacoes).toEqual(['ok', 'falhou', 'interrompido', 'sem_sinal']);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(6);
  expect(chamadas('atividade_execucoes')[5].args).toMatchObject({ p_agente: null, p_projeto: null, p_situacoes: null });
});

test('Registro: projetos do filtro incluem os do último Fluxo, sem chamada própria', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo(), atividade_execucoes: { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 } }, { hash: '#/fluxo' });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  expect(await page.getByLabel('Projeto').locator('option').allTextContents()).toEqual(['Todos os projetos', 'Lab Dame', 'Rudder PM', '(outro)', '(sem projeto)']);
  expect(chamadas('atividade_resumo')).toHaveLength(1);
});

test('Registro com filtro de apelido: validação na página, nenhuma contagem (nem se o servidor mandar total) e faixa de finalidade', async ({ page }) => {
  // servidor com defeito: manda total mesmo com apelido; a página não mostra
  await entrar(page, GESTOR, { atividade_execucoes: a => (a.p_apelido ? { execucoes: [EXECS[0], EXECS[3]], tem_mais: false, proximo: null, total: 99 } : { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 }) }, { hash: '#/registro' });
  await expect(page.locator('.contador')).toHaveText('Mostrando 4 de 4 execuções');
  const campo = page.getByLabel('Apelido (exato)');
  await expect(campo).toHaveAttribute('autocomplete', 'off');
  await expect(campo).toHaveAttribute('spellcheck', 'false');
  await expect(campo).toHaveAttribute('maxlength', '40');
  // nada de lista de apelidos para escolher
  await expect(page.locator('datalist')).toHaveCount(0);
  await campo.fill('tu cano');
  await campo.press('Enter');
  await expect(page.getByText(/Use até 40 letras sem acento, números, ponto, hífen ou sublinhado, sem espaço/)).toBeVisible();
  await campo.fill('tucanó');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  expect(chamadas('atividade_execucoes')).toHaveLength(1);
  // digitar não chama o servidor; só Filtrar/Enter
  await campo.fill('  Tucano ');
  expect(chamadas('atividade_execucoes')).toHaveLength(1);
  await campo.press('Enter');
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(2);
  expect(chamadas('atividade_execucoes')[1].args).toMatchObject({ p_apelido: 'Tucano', p_cursor: null });
  await expect(page.locator('.contador')).toHaveText('Execuções com o apelido Tucano, da mais recente para a mais antiga.');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(2);
  await expect(page.getByText(/Mostrando \d|\b99\b/)).toHaveCount(0);
  await expect(page.getByText(/Este filtro serve para atender o titular ou conferir uma instalação, não para acompanhar uma pessoa\. A consulta fica registrada\./)).toBeVisible();
  // gestor não apaga
  await expect(page.getByRole('button', { name: 'Apagar as execuções deste apelido' })).toHaveCount(0);
  await expect(page.locator('.botao-filtros')).toHaveText('Filtros (1 ativos)');
  // tirar o filtro: a contagem volta
  await page.getByRole('button', { name: 'Tirar o filtro de apelido' }).click();
  await expect(page.locator('.contador')).toHaveText('Mostrando 4 de 4 execuções');
  await expect(campo).toHaveValue('');
  expect(chamadas('atividade_execucoes')[2].args.p_apelido).toBeNull();
});

test('Registro com apelido sem resultado e apelido recusado pelo servidor', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: a => (a.p_apelido === 'arara' ? { erro: 'dados_invalidos' } : a.p_apelido ? { execucoes: [], tem_mais: false, proximo: null } : { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 }) }, { hash: '#/registro' });
  await page.getByLabel('Apelido (exato)').fill('gaviao');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByText('Nenhuma execução com o apelido gaviao neste período e com estes filtros. Confira a grafia ou escolha os últimos 90 dias.')).toBeVisible();
  await expect(page.locator('.contador')).toHaveText('');
  await page.getByLabel('Apelido (exato)').fill('arara');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByText('⚠ O apelido não está num formato aceito. Confira a grafia.')).toBeVisible();
  // a lista volta sem o filtro de apelido
  await expect(page.locator('.contador')).toHaveText('Mostrando 4 de 4 execuções');
  await expect(page.getByText(/Mostrando só as execuções com o apelido/)).toHaveCount(0);
});

test('Registro: filtros sem resultado, erro com "Tentar de novo", erro ao carregar mais mantém as linhas', async ({ page }) => {
  let modo = 'ok';
  await entrar(page, GESTOR, { atividade_execucoes: a => {
    if (a.p_cursor) return { __status: 500, body: { message: 'x' } };
    if (modo === 'erro') return { __status: 503, body: { message: 'x' } };
    if (a.p_agente === 'devops') return { execucoes: [], tem_mais: false, proximo: null, total: 0 };
    return { execucoes: EXECS, tem_mais: true, proximo: 'c2', total: 9 };
  } }, { hash: '#/registro' });
  await page.getByRole('button', { name: 'Mostrar mais 100' }).click();
  await expect(page.locator('#aviso')).toContainText('Não foi possível carregar mais execuções');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  await page.getByLabel('Agente').selectOption('devops');
  await expect(page.getByText('Nenhuma execução com estes filtros.')).toBeVisible();
  modo = 'erro';
  await page.getByLabel('Agente').selectOption('');
  await expect(page.getByText(/Não foi possível carregar as execuções: o serviço está instável agora/)).toBeVisible();
  await expect(page.getByLabel('Período')).toBeVisible();
  modo = 'ok';
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
});

test('Registro do administrador: apagar as execuções de um apelido, com redigitação e sem contagem', async ({ page }) => {
  let apagou = false;
  await entrar(page, ADMIN, {
    atividade_execucoes: a => (a.p_apelido && !apagou ? { execucoes: [EXECS[0]], tem_mais: false, proximo: null } : a.p_apelido ? { execucoes: [], tem_mais: false, proximo: null } : { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 }),
    adm_atividade_apagar_apelido: () => { if (apagou) return { ok: false }; apagou = true; return { ok: true }; }
  }, { hash: '#/registro' });
  await expect(page.getByRole('button', { name: 'Apagar as execuções deste apelido' })).toHaveCount(0);
  await page.getByLabel('Apelido (exato)').fill('tucano');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await page.getByRole('button', { name: 'Apagar as execuções deste apelido' }).click();
  const jan = page.getByRole('dialog', { name: 'Apagar as execuções de tucano?' });
  await expect(jan.getByText(/Não dá para desfazer\./)).toBeVisible();
  await expect(jan.getByText(/apagar não confirma nem nega que as execuções sejam dessa pessoa/)).toBeVisible();
  const confirma = jan.getByLabel('Para confirmar, digite o apelido');
  await expect(confirma).toBeFocused();
  const botao = jan.getByRole('button', { name: 'Apagar as execuções' });
  await expect(botao).toBeDisabled();
  await expect(botao).toHaveAccessibleDescription('Digite o apelido exatamente como no filtro.');
  await confirma.fill('tucan');
  await expect(botao).toBeDisabled();
  await confirma.fill('TUCANO');
  await expect(botao).toBeEnabled();
  // nenhuma quantidade antes de apagar
  expect(await jan.innerText()).not.toMatch(/\d+ execuç/);
  await botao.click();
  await expect(page.locator('#aviso')).toHaveText('Execuções do apelido tucano apagadas.');
  expect(chamadas('adm_atividade_apagar_apelido').map(c => c.args)).toEqual([{ p_apelido: 'tucano' }]);
  await expect(page.getByText(/Nenhuma execução com o apelido tucano/)).toBeVisible();
  // o filtro continua; apagar de novo: nada para apagar
  await page.getByRole('button', { name: 'Apagar as execuções deste apelido' }).first().click();
  await page.getByRole('dialog').getByLabel('Para confirmar, digite o apelido').fill('tucano');
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar as execuções' }).click();
  await expect(page.getByRole('dialog').getByText('Nenhuma execução com este apelido para apagar. Confira a grafia.')).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// Nenhuma visão por pessoa (1.1)
// ---------------------------------------------------------------------------------------------
test('nenhuma agregação por apelido: o apelido só aparece na coluna Apelido, com o filtro; sem ele e no Fluxo, nunca, mesmo se o servidor mandar', async ({ page }) => {
  const sujo = resumo({
    agora: [{ agente: 'ux-ui', projeto: 'rudder-pm', projeto_nome: 'Rudder PM', inicio: iso(5 * MIN), apelido: 'tucano' }],
    agentes: AGENTES_CHEIO.map(l => Object.assign({}, l, { apelido: 'tucano', apelidos: ['tucano', 'arara'] })),
    projetos: [{ projeto: 'rudder-pm', projeto_nome: 'Rudder PM', execucoes: 26, ok: 21, nao_concluidas: 3, rodando: 2, duracao_seg: 11640, ultima_inicio: iso(H), apelido: 'arara' }],
    por_apelido: [{ apelido: 'tucano', execucoes: 20 }, { apelido: 'arara', execucoes: 6 }]
  });
  const muitas = [];
  for (let i = 0; i < 6; i++) muitas.push(exec('qa-revisor', i % 2 ? 'arara' : 'tucano', 'ok', 30 + i * 10));
  // servidor com defeito: sem filtro, manda o apelido em toda linha; com filtro, segue o contrato
  const contrato = execucoesContrato(muitas);
  await entrar(page, GESTOR, { atividade_resumo: sujo, atividade_execucoes: a => (a.p_apelido ? contrato(a) : { execucoes: muitas, tem_mais: false, proximo: null, total: 6 }) }, { hash: '#/fluxo' });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  expect(await page.locator('#painel-vg').innerText()).not.toMatch(/tucano|arara/i);
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(6);
  const ocorrencias = () => page.evaluate(() => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n;
    while ((n = w.nextNode())) if (/tucano|arara/i.test(n.nodeValue)) r.push(n.parentElement.closest('td') ? n.parentElement.closest('td').getAttribute('data-r') : n.parentElement.tagName);
    return r;
  });
  // sem o filtro: nenhum apelido na página
  expect(await ocorrencias()).toEqual([]);
  // com o filtro: cada ocorrência está numa célula da coluna Apelido (uma por execução) ou na faixa do filtro
  await page.getByLabel('Apelido (exato)').fill('tucano');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(3);
  expect((await ocorrencias()).filter(x => x === 'Apelido')).toEqual(['Apelido', 'Apelido', 'Apelido']);
  expect((await ocorrencias()).filter(x => x !== 'Apelido' && x !== 'STRONG' && x !== 'P')).toEqual([]);
  // nenhum controle que agrupe, ordene ou liste por apelido
  await expect(page.locator('select option').filter({ hasText: /tucano|arara/i })).toHaveCount(0);
  await expect(page.locator('a').filter({ hasText: /tucano|arara/i })).toHaveCount(0);
  await expect(page.locator('button').filter({ hasText: /tucano|arara/i })).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// Sem permissão no meio do uso (seção 8)
// ---------------------------------------------------------------------------------------------
test('perdeu o papel de gestor no meio do uso: as abas somem e a mensagem explica', async ({ page }) => {
  let papel = true;
  await entrar(page, GESTOR, {
    meus_projetos: () => (papel ? GESTOR : LEITOR),
    atividade_resumo: () => (papel ? resumo() : { erro: 'acesso_negado' })
  }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  papel = false;
  await page.clock.runFor(30500);
  await expect(page.getByText('Você não tem mais acesso à atividade dos agentes. Se precisar, fale com um administrador do painel.')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.clock.runFor(120000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(2);
  await page.getByRole('link', { name: 'Ver a visão geral' }).click();
  await expect(page.getByRole('link', { name: /Rudder PM/ })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test('recusa passageira (ainda com o papel): mensagem genérica e "Tentar de novo"', async ({ page }) => {
  let n = 0;
  await entrar(page, GESTOR, { atividade_execucoes: () => (++n === 1 ? { erro: 'acesso_negado' } : { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 }) }, { hash: '#/registro' });
  await expect(page.getByText('Não foi possível carregar a atividade dos agentes. Tente de novo; se continuar, avise um administrador do painel.')).toBeVisible();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
});

// ---------------------------------------------------------------------------------------------
// Administração
// ---------------------------------------------------------------------------------------------
const membro = (user_id, email, extra) => Object.assign({ user_id, email, admin_painel: false, ve_atividade: false, ativo: true, ativado_em: iso(5 * D),
  suspenso_em: null, motivo_suspensao: null, projetos: [] }, extra || {});

test('administração: papel "Gestor da ferramenta" com confirmação ao ligar, travado com administrador, linha do cartão', async ({ page }) => {
  const membros = [membro(USER_ID, 'pessoa@example.com', { admin_painel: true }), membro(OUTRO, 'leitora@example.com', { projetos: [{ projeto: 'rudder-pm', ve_seguranca: false }] }),
    membro('00000000-0000-4000-8000-000000000004', 'gestora@example.com', { ve_atividade: true }),
    membro('00000000-0000-4000-8000-000000000005', 'gestor2@example.com', { ve_atividade: true, projetos: [{ projeto: 'rudder-pm', ve_seguranca: false }] })];
  await entrar(page, ADMIN, { adm_projetos: { projetos: [] }, adm_membros: { membros }, adm_membro_incluir: { ok: true, user_id: OUTRO } });
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('tab', { name: /Membros/ }).click();
  await expect(page.getByRole('article', { name: 'gestora@example.com' })).toContainText('Gestor da ferramenta');
  await expect(page.getByRole('article', { name: 'gestora@example.com' })).not.toContainText('Leitor');
  await expect(page.getByRole('article', { name: 'gestor2@example.com' })).toContainText('Gestor da ferramenta · Leitor');
  await expect(page.getByRole('article', { name: 'leitora@example.com' })).toContainText('Leitor');
  await page.getByRole('button', { name: 'Alterar papéis e projetos de leitora@example.com' }).click();
  const jan = page.getByRole('dialog');
  const gestor = jan.getByRole('checkbox', { name: /Gestor da ferramenta/ });
  await expect(gestor).toHaveAccessibleDescription(/Vê a atividade dos agentes \(abas Fluxo e Registro\).*O apelido só aparece quando o gestor filtra por ele, e a consulta fica registrada\./);
  await gestor.check();
  await expect(jan.getByText(/O gestor pode procurar as execuções de um apelido, com os horários de uso\. Use só para quem cuida da ferramenta; é proibido usar para avaliar pessoas\. Confirma\?/)).toBeVisible();
  await jan.getByRole('button', { name: 'Salvar papéis' }).click();
  await expect(jan.getByText('Marque "Confirmo" para dar o papel de gestor da ferramenta.')).toBeVisible();
  expect(chamadas('adm_membro_incluir')).toHaveLength(0);
  // com administrador marcado, o gestor fica marcado e travado
  await jan.getByRole('checkbox', { name: /Administrador do painel/ }).check();
  await expect(gestor).toBeChecked();
  await expect(gestor).toBeDisabled();
  await expect(jan.getByText('Administrador do painel já vê a atividade dos agentes.')).toBeVisible();
  await jan.getByRole('checkbox', { name: /Administrador do painel/ }).uncheck();
  await expect(gestor).toBeEnabled();
  await expect(gestor).toBeChecked();
  await jan.getByRole('checkbox', { name: 'Confirmo' }).filter({ visible: true }).check();
  await jan.getByRole('button', { name: 'Salvar papéis' }).click();
  await expect(page.locator('#aviso')).toHaveText('Papéis de leitora@example.com atualizados. A mudança vale na próxima vez que a pessoa abrir a visão geral.');
  expect(chamadas('adm_membro_incluir')[0].args).toEqual({ p_email: 'leitora@example.com', p_ve_atividade: true, p_admin_painel: false });
  await page.keyboard.press('Escape');
  // desligar não pede confirmação
  await page.getByRole('button', { name: 'Alterar papéis e projetos de gestora@example.com' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: /Gestor da ferramenta/ }).uncheck();
  await expect(page.getByRole('dialog').getByText(/Confirma\?/).filter({ visible: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar papéis' }).click();
  await expect.poll(() => chamadas('adm_membro_incluir').length).toBe(2);
  expect(chamadas('adm_membro_incluir')[1].args).toEqual({ p_email: 'gestora@example.com', p_ve_atividade: false, p_admin_painel: false });
  await page.keyboard.press('Escape');
  // incluir como gestor
  await page.getByRole('button', { name: 'Incluir membro' }).click();
  await page.getByRole('dialog').getByLabel('E-mail do login').fill('nova@example.com');
  await page.getByRole('dialog').getByRole('checkbox', { name: /Gestor da ferramenta/ }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Incluir' }).click();
  await expect(page.getByRole('dialog').getByText('Marque "Confirmo" para dar o papel de gestor da ferramenta.')).toBeVisible();
  await page.getByRole('dialog').getByRole('checkbox', { name: 'Confirmo' }).filter({ visible: true }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Incluir' }).click();
  await expect.poll(() => chamadas('adm_membro_incluir').length).toBe(3);
  expect(chamadas('adm_membro_incluir')[2].args).toEqual({ p_email: 'nova@example.com', p_ve_atividade: true, p_admin_painel: false });
});

test('administração: pastas do projeto (validação, minúsculas, pasta de outro projeto) e linha na lista', async ({ page }) => {
  const projs = [
    { id: 'aferi', nome: 'Aferi', repositorio_nome: 'org/aferi', repositorio_id: 11, repositorio_dono_id: 22, ramo: 'main', caminho: 'docs/backlog.md', ativo: true, vitrine_publica: false, pastas: [] },
    { id: 'rudder-pm', nome: 'Rudder PM', repositorio_nome: 'org/rudder', repositorio_id: 33, repositorio_dono_id: 22, ramo: 'interno', caminho: 'docs/backlog.md', ativo: true, vitrine_publica: false, pastas: ['pm-suite-saas', 'rudder'] }];
  let tentativa = 0;
  await entrar(page, ADMIN, { adm_projetos: { projetos: projs },
    adm_projeto_salvar: a => (++tentativa === 1 ? { erro: 'pasta_em_outro_projeto', pasta: 'pm-suite-saas', projeto: 'rudder-pm' } : { ok: true }) });
  await page.getByRole('link', { name: 'Administração' }).click();
  const lista = page.locator('ul.lista-proj');
  await expect(lista.locator('li').filter({ hasText: 'Rudder PM' })).toContainText('Pastas: pm-suite-saas, rudder');
  await expect(lista.locator('li').filter({ hasText: 'Aferi' })).toContainText('Nenhuma pasta: a atividade deste projeto aparece como (outro).');
  await page.getByRole('button', { name: 'Alterar o projeto Aferi' }).click();
  const area = page.getByRole('dialog').getByLabel('Pastas do projeto');
  await expect(area).toHaveValue('');
  await area.fill('aferi\nnome com acentuação\n');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(page.getByRole('dialog').getByText(/A linha 2 não é um nome de pasta válido\./)).toBeVisible();
  expect(chamadas('adm_projeto_salvar')).toHaveLength(0);
  await area.fill('  Aferi-App \n\naferi-app\nPM-Suite-SaaS');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(page.getByRole('dialog').getByRole('alert').filter({ hasText: 'A pasta pm-suite-saas já está no projeto Rudder PM. Uma pasta só pode estar em um projeto.' })).toBeVisible();
  expect(chamadas('adm_projeto_salvar')[0].args.p_pastas).toEqual(['aferi-app', 'pm-suite-saas']);
  await area.fill('aferi-app');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(page.locator('#aviso')).toHaveText('Projeto Aferi salvo.');
  expect(chamadas('adm_projeto_salvar')[1].args).toEqual({ p_id: 'aferi', p_nome: 'Aferi', p_repositorio_nome: 'org/aferi', p_repositorio_id: 11, p_repositorio_dono_id: 22,
    p_ramo: 'main', p_caminho: 'docs/backlog.md', p_ativo: true, p_pastas: ['aferi-app'] });
  // mais de 20 pastas
  await page.getByRole('button', { name: 'Alterar o projeto Rudder PM' }).click();
  await expect(page.getByRole('dialog').getByLabel('Pastas do projeto')).toHaveValue('pm-suite-saas\nrudder');
  await page.getByRole('dialog').getByLabel('Pastas do projeto').fill(Array.from({ length: 21 }, (_, i) => 'pasta-' + i).join('\n'));
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(page.getByRole('dialog').getByText(/Use no máximo 20 pastas por projeto\./)).toBeVisible();
});

test('administração: atividade na vitrine pública liga com confirmação e desliga sem', async ({ page }) => {
  let ligada = false;
  await entrar(page, ADMIN, { adm_projetos: { projetos: [] }, vitrine: () => (ligada ? { projetos: [], atividade: { agora: [], hoje: [] } } : { projetos: [] }),
    adm_vitrine_atividade: a => { ligada = a.p_ligada; return { ok: true }; } });
  await page.getByRole('link', { name: 'Administração' }).click();
  const sw = page.getByRole('switch', { name: /Atividade na vitrine pública/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  // o modo monitor (página pública) abre em outra aba, sem levar a sessão (noopener)
  const monitor = page.getByRole('link', { name: 'abrir o modo monitor' });
  await expect(monitor).toHaveAttribute('href', 'monitor.html');
  await expect(monitor).toHaveAttribute('target', '_blank');
  await expect(monitor).toHaveAttribute('rel', 'noopener noreferrer');
  await sw.click();
  const jan = page.getByRole('dialog', { name: 'Ligar a atividade na vitrine pública?' });
  // o texto diz tudo o que passa a ser público, inclusive a faixa de 30 dias e a ordem de uso
  await expect(jan.locator('p')).toHaveText('Qualquer pessoa na internet passa a ver, por agente, quantos estão rodando agora e quantas execuções houve hoje. Também vê os totais dos últimos 30 dias (execuções, concluídas, não concluídas, horas dos agentes e estimativa de squad humana) e a ordem dos agentes mais usados. Não aparece pessoa, apelido, projeto nem horário.');
  await jan.getByRole('button', { name: 'Ligar' }).click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  expect(chamadas('adm_vitrine_atividade').map(c => c.args)).toEqual([{ p_ligada: true }]);
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(chamadas('adm_vitrine_atividade').map(c => c.args)).toEqual([{ p_ligada: true }, { p_ligada: false }]);
  // o estado vem da vitrine: ligada lá, aparece ligada ao abrir de novo
  ligada = true;
  await page.getByRole('tab', { name: /Membros/ }).click();
  await page.getByRole('tab', { name: 'Projetos' }).click();
  await expect(page.getByRole('switch', { name: /Atividade na vitrine pública/ })).toHaveAttribute('aria-checked', 'true');
});

test('registro de acessos: visões da atividade, "filtrado por apelido" sem o apelido e recusa sem permissão', async ({ page }) => {
  await entrar(page, ADMIN, { adm_membros: { membros: [membro(USER_ID, 'pessoa@example.com', { admin_painel: true })] }, adm_acessos: { acessos: [
    { em: iso(H), user_id: USER_ID, visao: 'atividade_execucoes', filtros: { dias: 30, apelido: true }, resultado: 'ok', exportou: false, quantidade: 1 },
    { em: iso(2 * H), user_id: USER_ID, visao: 'atividade_resumo', filtros: { dias: 30, atualizacao: true }, resultado: 'ok', exportou: false, quantidade: 1 },
    { em: iso(3 * H), user_id: OUTRO, visao: 'atividade_resumo', filtros: { dias: 30 }, resultado: 'negado_atividade', exportou: false, quantidade: 1 },
    { em: iso(4 * H), user_id: USER_ID, visao: 'adm_atividade_apagar_apelido', filtros: {}, resultado: 'ok', exportou: false, quantidade: 1 }] } });
  await page.getByRole('link', { name: 'Administração' }).click();
  await page.getByRole('tab', { name: 'Registro de acessos' }).click();
  const linhas = page.locator('table.resp tbody tr');
  await expect(linhas).toHaveCount(4);
  await expect(linhas.nth(0)).toContainText('Atividade: registro · filtrado por apelido');
  await expect(linhas.nth(1)).toContainText('Atividade: fluxo · atualização automática');
  await expect(linhas.nth(2)).toContainText('Recusado: sem permissão para a atividade');
  await expect(linhas.nth(3)).toContainText('Execuções de um apelido apagadas');
});

// ---------------------------------------------------------------------------------------------
// Celular 360 px e temas
// ---------------------------------------------------------------------------------------------
for (const tema of ['light', 'dark']) {
  test('360 px, tema ' + (tema === 'light' ? 'claro' : 'escuro') + ': Fluxo e Registro sem rolagem lateral, agentes em lista com 56 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.emulateMedia({ colorScheme: tema });
    await entrar(page, ADMIN, { atividade_resumo: resumo({ alertas: { limite: [{ tipo: 'origem', vezes: 1, primeira_em: iso(D), ultima_em: iso(D) }], dias_sem_aviso: 0 } }),
      atividade_execucoes: { execucoes: EXECS, tem_mais: true, proximo: 'c9', total: 120 } }, { hash: '#/fluxo' });
    await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
    const largura = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await largura()).toBeLessThanOrEqual(360);
    const alturas = await page.locator('ul.agentes a.ag').evaluateAll(as => as.map(a => a.getBoundingClientRect().height));
    expect(Math.min(...alturas)).toBeGreaterThanOrEqual(56);
    await expect(page.locator('ul.agentes a.ag dl').first()).toBeHidden();
    await expect(page.locator('ul.agentes a.ag .resumo-cel').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Registro' }).click();
    await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
    // filtros recolhidos atrás do botão
    await expect(page.getByLabel('Apelido (exato)')).toBeHidden();
    await page.getByRole('button', { name: /^Filtros \(0 ativos\)$/ }).click();
    await page.getByLabel('Apelido (exato)').fill('tucano');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByRole('button', { name: 'Apagar as execuções deste apelido' })).toBeVisible();
    expect(await largura()).toBeLessThanOrEqual(360);
    // toque confortável nos botões da aba
    const baixos = await page.locator('#painel-vg button:visible').evaluateAll(bs => bs.filter(b => b.getBoundingClientRect().height < 44).map(b => b.textContent));
    expect(baixos).toEqual([]);
  });
}

// ---------------------------------------------------------------------------------------------
// F5 (sessão no sessionStorage desta aba, decisão de 16/12/2026) com as abas da fase 2
// ---------------------------------------------------------------------------------------------
test('F5 no Fluxo: volta ao Fluxo sem pedir entrada, período no padrão e o ciclo de 30 s recomeça do zero', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  await page.getByLabel('Período').selectOption('7');
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(2);
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(3);
  expect(chamadas('atividade_resumo')[2].args).toEqual({ p_dias: 7, p_atualizacao: true });
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Fluxo' })).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#\/fluxo$/);
  await expect(page).toHaveTitle('Fluxo · Time de agentes da Realbem');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Código do autenticador' })).toHaveCount(0);
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  // período e filtros ficam só na memória: depois do F5, o padrão de 30 dias e uma primeira carga com falso
  await expect(page.getByLabel('Período')).toHaveValue('30');
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(4);
  expect(chamadas('atividade_resumo')[3].args).toEqual({ p_dias: 30, p_atualizacao: false });
  await expect(page.getByText(AUTORIA)).toBeVisible();
  // o ciclo volta a rodar depois do F5, sem pausa por inatividade herdada
  await page.clock.runFor(29000);
  await assentar(page);
  expect(chamadas('atividade_resumo')).toHaveLength(4);
  await page.clock.runFor(1500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(5);
  expect(chamadas('atividade_resumo')[4].args).toEqual({ p_dias: 30, p_atualizacao: true });
  await expect(page.getByText('Atualização automática pausada por inatividade.')).toHaveCount(0);
  // a chave da sessão continua só com a sessão (nada do Fluxo foi guardado)
  expect((await conferirArmazenamento(page)).sessao.sort()).toEqual(['ta-gestao', 'ta-gestao-ultimo-uso']);
});

test('F5 com o Fluxo pausado por inatividade: volta ao Fluxo sem a faixa de pausa e atualizando', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: () => resumo() }, { hash: '#/fluxo', relogio: true });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  // 15 min sem interação: pausa
  for (let i = 0; i < 32 && !(await page.getByText('Atualização automática pausada por inatividade.').isVisible()); i++) {
    const n = chamadas('atividade_resumo').length;
    await page.clock.runFor(30000);
    await expect.poll(async () => chamadas('atividade_resumo').length > n || await page.getByText('Atualização automática pausada por inatividade.').isVisible()).toBe(true);
  }
  await expect(page.getByText('Atualização automática pausada por inatividade.')).toBeVisible();
  const antes = chamadas('atividade_resumo').length;
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Fluxo' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(antes + 1);
  expect(chamadas('atividade_resumo')[antes].args.p_atualizacao).toBe(false);
  await expect(page.getByText('Atualização automática pausada por inatividade.')).toHaveCount(0);
  await page.clock.runFor(30500);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(antes + 2);
  expect(chamadas('atividade_resumo')[antes + 1].args.p_atualizacao).toBe(true);
});

test('F5 no Registro: volta ao Registro com os filtros no padrão; nenhum filtro nem apelido no armazenamento', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_execucoes: { execucoes: EXECS, tem_mais: false, proximo: null, total: 4 } }, { hash: '#/registro' });
  await expect(page.locator('table.reg tbody tr')).toHaveCount(4);
  await page.getByLabel('Agente').selectOption('dev-backend');
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(2);
  await page.getByLabel('Apelido (exato)').fill('tucano');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(3);
  expect(chamadas('atividade_execucoes')[2].args).toMatchObject({ p_agente: 'dev-backend', p_apelido: 'tucano' });
  // nada do filtro foi para o armazenamento, nem o apelido
  const guardado = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
  expect(guardado).not.toMatch(/tucano|dev-backend/i);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await expect(page).toHaveURL(/#\/registro$/);
  await expect(page.getByRole('tab', { name: 'Registro' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toHaveCount(0);
  await expect.poll(() => chamadas('atividade_execucoes').length).toBe(4);
  expect(chamadas('atividade_execucoes')[3].args).toEqual({ p_dias: 30, p_agente: null, p_projeto: null, p_situacoes: null, p_apelido: null, p_cursor: null, p_limite: 100 });
  await expect(page.getByLabel('Agente')).toHaveValue('');
  await expect(page.getByLabel('Apelido (exato)')).toHaveValue('');
  await expect(page.locator('table.reg td[data-r="Apelido"]')).toHaveCount(0);
});

test('F5 em #/fluxo de quem não vê a atividade: volta à visão geral, sem nenhuma chamada da atividade', async ({ page }) => {
  await entrar(page, LEITOR);
  await page.evaluate(() => { location.hash = '#/fluxo'; });
  await expect(page).toHaveURL(/#\/$/);
  // mesmo forçando o endereço antes do F5
  await page.evaluate(() => history.replaceState(null, '', '#/fluxo'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect(est.chamadas.filter(c => /^atividade_/.test(c.nome))).toEqual([]);
});

test('perdeu o papel de gestor e deu F5: a sessão continua, sem as abas da atividade e na visão geral', async ({ page }) => {
  let papel = true;
  await entrar(page, GESTOR, {
    meus_projetos: () => (papel ? GESTOR : Object.assign({}, GESTOR, { ve_atividade: false })),
    atividade_resumo: () => resumo()
  }, { hash: '#/fluxo' });
  await expect(cartaoNum(page, 'Execuções').locator('.valor')).toHaveText('26');
  papel = false;
  await page.reload();
  // a sessão volta, mas o Fluxo não existe mais para ela: visão geral, sem as abas
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect(chamadas('atividade_resumo')).toHaveLength(1);
});
