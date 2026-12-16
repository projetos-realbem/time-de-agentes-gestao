// QA da tabela de itens do Backlog (docs/design/backlog-tabela/ajuste.md): casos que o spec do Dev não cobre.
// - nome acessível do botão do item com espaço entre título e selos (o espaço de texto saiu do DOM; depende do display:block/flex);
// - zoom de 200% numa janela de 1316px (equivale a 658px de viewport): cartão, sem quebra letra a letra (critério 11);
// - palavra longa (caminho) em 320px: sem rolagem horizontal (seção 2.5).
// Mesmo padrão de backlog-tabela.spec.js: Supabase simulado, dados fictícios.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, PAGINA, CODIGO } = require('./simulador');

const FATOR = { id: '00000000-0000-4000-8000-0000000000e1', factor_type: 'totp', status: 'verified', friendly_name: 'Painel 01/12 10:00' };
const agoraIso = d => new Date(Date.now() - (d || 0) * 86400000).toISOString();
const copia = { ultima_tentativa: { em: agoraIso(1), resultado: 'aceita', motivo: null, commit: 'abcdef1234567890' },
  ultima_copia: { em: agoraIso(1), commit: 'abcdef1234567890' }, dias_desde_ultima_copia: 1, alertas: [] };
const item = (id, extra) => Object.assign({ id, grupo: 'Pendências do produto', titulo: 'Item ' + id, descricao: null, origem: null, depende_de: null,
  prioridade: 2, prioridade_motivo: null, prazo: null, situacao_texto: 'Aberto', situacao: 'aberto', concluido_em: null, referencia: null, classe: 'normal', sumiu: false }, extra || {});
const ITENS = [
  item('BL-012', { titulo: 'Revisar a política de retenção dos registros de acesso e documentar o prazo de guarda de cada tipo de dado', prioridade: 1 }),
  item('SEG-03', { titulo: 'Item de segurança', classe: 'seguranca', prioridade: 1 }),
  item('BL-020', { titulo: 'Exportar o relatório mensal', sumiu: true, prioridade: null }),
  item('SEG-04', { titulo: 'Ajuste no módulo de anexos', classe: 'seguranca', sumiu: true }),
  item('BL-040', { titulo: 'docs/um/caminho/muito/longo/sem/espacos/para/ver/se/quebra/arquivo-com-nome-enorme-demais.md' }),
];
const RESP = { projeto: { id: 'rudder-pm', nome: 'Rudder PM', criterios: [], atualizado_no_arquivo: '14/12/2026', caminho: 'docs/backlog.md' },
  ve_seguranca: true, copia, itens: ITENS, passos: [] };

async function abrirBacklog(page, largura) {
  await page.setViewportSize({ width: largura, height: 700 });
  await montar(page, { fatores: [FATOR], rpc: { meus_projetos: { admin_painel: false, projetos: [{ id: 'rudder-pm', nome: 'Rudder PM', vitrine_publica: false, ve_seguranca: true, copia }] }, backlog: RESP } });
  await page.goto(PAGINA);
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await page.getByRole('link', { name: /Rudder PM/ }).click();
  await expect(page.getByRole('heading', { name: 'Rudder PM', level: 1 })).toBeVisible();
  await expect(page.locator('button.item')).toHaveCount(5);
}
const semRolagem = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const largura of [1316, 375]) {
  test(`backlog QA: nome acessível do item separa título e selos (${largura}px)`, async ({ page }) => {
    await abrirBacklog(page, largura);
    // nome calculado pelo próprio Chrome (árvore de acessibilidade), não pelo textContent
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const nomes = nodes.filter(n => n.role && n.role.value === 'button' && n.name).map(n => n.name.value);
    const nome = id => nomes.find(n => n.startsWith(id + ' '));
    expect(nome('SEG-03')).toContain('Item de segurança Segurança');
    expect(nome('BL-020')).toContain('Exportar o relatório mensal Sumiu do arquivo');
    expect(nome('SEG-04')).toContain('Ajuste no módulo de anexos Segurança Sumiu do arquivo');
    for (const n of nomes) expect(n).not.toMatch(/[a-zà-ú](Segurança|Sumiu do arquivo)/);
    // o mesmo pela API de papéis do Playwright
    await expect(page.getByRole('button', { name: /^SEG-03 Item de segurança Segurança / })).toHaveCount(1);
  });
}

test('backlog QA: zoom de 200% numa janela de 1316px vira cartão, sem quebra letra a letra (critério 11)', async ({ page }) => {
  await abrirBacklog(page, 658);
  await expect(page.locator('.cab-tab').first()).toBeHidden();
  const m = await page.evaluate(() => [...document.querySelectorAll('button.item')].map(b => ({
    display: getComputedStyle(b).display, largT: b.querySelector('.c-t').getBoundingClientRect().width, largB: b.getBoundingClientRect().width })));
  for (const it of m) {
    expect(it.display).toBe('flex');
    expect(it.largT).toBeGreaterThan(it.largB * 0.8); // título ocupa a largura do cartão, não uma letra
  }
  expect(await semRolagem(page)).toBe(true);
});

test('backlog QA: caminho longo sem espaços em 320px não cria rolagem horizontal', async ({ page }) => {
  await abrirBacklog(page, 320);
  expect(await semRolagem(page)).toBe(true);
  const b = page.locator('button.item').filter({ hasText: 'BL-040' });
  const [bt, tt] = await Promise.all([b.boundingBox(), b.locator('.t').boundingBox()]);
  expect(tt.x + tt.width).toBeLessThanOrEqual(bt.x + bt.width + 0.5);
});
