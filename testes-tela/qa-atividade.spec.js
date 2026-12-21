// QA da fase 2 (atividade dos agentes): casos que o atividade.spec.js não cobre.
// Mesmo padrão: Supabase simulado por page.route, dados fictícios (apelidos QZ, e-mails em example.com), nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, catalogoSemFator, entrarComSenha, conferirArmazenamento, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const T0 = Date.now();
const MIN = 60000, H = 3600000, D = 86400000;
const iso = ms => new Date(T0 - ms).toISOString();
const GESTOR = { admin_painel: false, ve_atividade: true, atividade_alerta: false, projetos: [] };
const ADMIN = { admin_painel: true, ve_atividade: true, atividade_alerta: false, projetos: [] };
const agente = (codigo, o) => Object.assign({ agente: codigo, execucoes: 0, ok: 0, falhou: 0, interrompido: 0, sem_sinal: 0, rodando: 0,
  duracao_seg: 0, com_duracao: 0, duracao_ok_seg: 0, ultima_inicio: iso(3 * H) }, o);
const resumo = agentes => ({
  periodo: { dias: 30, desde: iso(30 * D), ate: iso(0) }, gerado_em: iso(0), agora: [], agentes,
  projetos: [{ projeto: '(outro)', projeto_nome: null, execucoes: 3, ok: 3, nao_concluidas: 0, rodando: 0, duracao_seg: 100, ultima_inicio: iso(H) }],
  projetos_90_dias: [], envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(H) }, alertas: { limite: [], dias_sem_aviso: 0 }
});
const exec = (apelido, min) => ({ agente: 'qa-revisor', projeto: '(outro)', projeto_nome: null, apelido, situacao: 'ok',
  inicio: iso(min * MIN), fim: iso((min - 1) * MIN), duracao_seg: 60 });

let pagina, est;
async function entrar(page, meus, rpc, hash) {
  pagina = page;
  est = await montar(page, { fatores: [FATOR], rpc: Object.assign({ meus_projetos: meus, vitrine: { projetos: [] } }, rpc) });
  await page.goto(PAGINA + (hash || ''));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}
const chamadas = nome => est.chamadas.filter(c => c.nome === nome);
const cartaoNum = (page, rotulo) => page.locator('dl.fileira.f7 > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  // 7.1: só a chave de sessão da página no sessionStorage; nada em localStorage, cookies,
  // IndexedDB, Cache Storage ou service worker
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await pagina.locator('body').innerText()).not.toMatch(/\bnull\b|\bundefined\b|\bNaN\b/);
  expect(pagina.url()).not.toMatch(/qz/i);
  expect(await pagina.title()).not.toMatch(/qz/i);
  pagina = null;
});

test('estimativa com 100 h ou mais vira "N h"; papel desconhecido e cientista não entram; só duração ok', async ({ page }) => {
  // QA: 14.400 s ok × 50 = 720.000 s; DevOps: 3.600 s ok × 40 = 144.000 s; total 864.000 s = 240 h.
  // duracao_seg (inclui falhas) é maior que a ok e não pode entrar na conta. O cientista vem sem fator (exceção).
  await entrar(page, GESTOR, { atividade_resumo: Object.assign({ catalogo: catalogoSemFator('cientista-de-dados') }, resumo([
    agente('qa-revisor', { execucoes: 5, ok: 4, falhou: 1, duracao_seg: 20000, com_duracao: 5, duracao_ok_seg: 14400 }),
    agente('devops', { execucoes: 1, ok: 1, duracao_seg: 3600, com_duracao: 1, duracao_ok_seg: 3600 }),
    agente('cientista-de-dados', { execucoes: 1, ok: 1, duracao_seg: 999, com_duracao: 1, duracao_ok_seg: 999 }),
    agente('qz-desconhecido', { execucoes: 1, ok: 1, duracao_seg: 7777, com_duracao: 1, duracao_ok_seg: 7777 })])) }, '#/fluxo');
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.valor')).toHaveText('240 h');
  await expect(page.getByRole('link', { name: /^DevOps: .*Estimativa de squad humana: 40 h 00 min\./ })).toBeVisible();
});

test('Registro: sem botão de exportar, nem com filtro de apelido (decisão do dono: sem exportação)', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_execucoes: { execucoes: [exec('QZTucano', 10)], tem_mais: false, proximo: null, total: 1 } }, '#/registro');
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Exportar|Baixar/ })).toHaveCount(0);
  await page.getByLabel('Apelido (exato)').fill('QZTucano');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.locator('.contador')).toHaveText('Execuções com o apelido QZTucano, da mais recente para a mais antiga.');
  await expect(page.getByRole('button', { name: /Exportar|Baixar/ })).toHaveCount(0);
  expect(est.chamadas.filter(c => c.args && Object.keys(c.args).some(k => /export/i.test(k)))).toEqual([]);
});

test('Registro com apelido: "Mostrar mais 100" acrescenta linhas e continua sem contagem nenhuma', async ({ page }) => {
  const p1 = { execucoes: Array.from({ length: 100 }, (_, i) => exec('QZArara', 10 + i)), tem_mais: true, proximo: 'c64', total: 250 };
  const p2 = { execucoes: [exec('QZArara', 500), exec('QZArara', 501)], tem_mais: false, proximo: null, total: 250 };
  await entrar(page, GESTOR, { atividade_execucoes: a => (!a.p_apelido ? { execucoes: [], tem_mais: false, proximo: null, total: 0 } : a.p_cursor ? p2 : p1) }, '#/registro');
  await page.getByLabel('Apelido (exato)').fill('QZArara');
  await page.getByLabel('Apelido (exato)').press('Enter');
  await expect(page.locator('table.reg tbody tr')).toHaveCount(100);
  await page.getByRole('button', { name: 'Mostrar mais 100' }).click();
  await expect(page.locator('table.reg tbody tr')).toHaveCount(102);
  await expect(page.locator('table.reg tbody tr').nth(100)).toBeFocused();
  // nenhum número de execuções na página com o filtro de apelido (nem 100, 102 ou o total do servidor)
  await expect(page.locator('.contador')).toHaveText('Execuções com o apelido QZArara, da mais recente para a mais antiga.');
  const texto = await page.locator('#painel-vg').innerText();
  expect(texto).not.toMatch(/\b(100|102|250)\b/);
  expect(chamadas('atividade_execucoes').at(-1).args).toMatchObject({ p_apelido: 'QZArara', p_cursor: 'c64', p_limite: 100 });
});

test('totais por mês com "ok" nulo (como o banco manda hoje) mostram 0, não "null"', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo([agente('devops', { execucoes: 1, sem_sinal: 1 })]),
    atividade_mensal: { meses: [{ mes: '2026-12', parcial: true, agente: 'devops', execucoes: 1, ok: null, nao_concluidas: 1, duracao_seg: 0 }] } }, '#/fluxo');
  await page.getByRole('button', { name: 'Mostrar os totais por mês' }).click();
  const linha = page.locator('table').filter({ has: page.locator('caption', { hasText: 'Totais por mês' }) }).locator('tbody tr').first();
  await expect(linha.locator('td[data-r="Concluídas"]')).toHaveText('0');
});
