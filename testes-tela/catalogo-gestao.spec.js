// Testes de tela da gestão com o catálogo vindo do banco (docs/design/monitor-horas/contrato.md v2,
// seção 4, e mockup-gestao-pendente.html v2, aprovado pelo dono em 18/12/2026): estimativa pronta do
// servidor, texto de papel sem fator, faixa de agente ainda não cadastrado (administrador × gestor,
// 1 a 5 pendentes, botão "Copiar"), cartões de pendente e de desativado, e governança que não aparece.
// Mesmo padrão dos outros: Supabase simulado (simulador.js), dados fictícios, nada vai à rede.
const { test, expect } = require('@playwright/test');
const { montar, entrarComSenha, conferirArmazenamento, instalarRelogio, CATALOGO, PAGINA, CODIGO } = require('./simulador');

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
  agentes: [agente('qa-revisor', { execucoes: 6, ok: 6, duracao_seg: 900, com_duracao: 6, duracao_ok_seg: 900 })],
  projetos: [], projetos_90_dias: [], envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(H) }, alertas: { limite: [], dias_sem_aviso: 0 }
}, o || {});
// datas no formato da página (fDMH: "dd/mm hh:mm", no fuso do navegador de teste)
const fDMH = v => { const d = new Date(v); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
// na faixa de agente não cadastrado a data leva vírgula: "18/12, 09:12" (CA-72, mockup v2)
const fDMHv = v => fDMH(v).replace(' ', ', ');
const PEND = [
  { agente: 'suporte', apareceu_em: iso(2 * H), execucoes: 4 },
  { agente: 'juridico', apareceu_em: iso(D), execucoes: 2 },
  { agente: 'redator-tecnico', apareceu_em: iso(2 * D), execucoes: 1 },
  { agente: 'treinamento', apareceu_em: iso(3 * D), execucoes: 1 },
  { agente: 'conformidade-fiscal', apareceu_em: iso(4 * D), execucoes: 7 }];
const RECUSA = { tipo: 'pendente', vezes: 3, primeira_em: iso(2 * D), ultima_em: iso(30 * MIN) };

let pagina, est;
// opc: { hash, relogio, copia: 'ok' | 'falha' (área de transferência simulada), viewport, esquema }
async function entrar(page, meus, rpc, opc) {
  opc = opc || {};
  pagina = page;
  if (opc.viewport) await page.setViewportSize(opc.viewport);
  if (opc.esquema) await page.emulateMedia({ colorScheme: opc.esquema });
  est = await montar(page, { fatores: [FATOR], rpc: Object.assign({ meus_projetos: meus, vitrine: { projetos: [] } }, rpc) });
  if (opc.copia) {
    await page.addInitScript(modo => {
      window.__copiado = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => {
        if (modo === 'falha') return Promise.reject(new DOMException('negado', 'NotAllowedError'));
        window.__copiado.push(t); return Promise.resolve();
      } } });
    }, opc.copia);
  }
  if (opc.relogio) await instalarRelogio(page, { time: T0 });
  await page.goto(PAGINA + (opc.hash || '#/fluxo'));
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await entrarComSenha(page);
  await page.getByLabel('Código').fill(CODIGO);
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}
const chamadas = nome => est.chamadas.filter(c => c.nome === nome);
const cartaoNum = (page, rotulo) => page.locator('dl.fileira.f7 > div.num').filter({ has: page.getByText(rotulo, { exact: true }) });
const faixaPend = page => page.locator('#painel-vg .faixa.atencao').filter({ hasText: /ainda não cadastrad/ });
const semNulo = pg => pg.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t === 'null' || t === 'undefined' || t === 'NaN') r.push(n.parentElement.tagName); } return r; });

test.afterEach(async () => {
  if (!pagina || pagina.isClosed()) return;
  await conferirArmazenamento(pagina);
  expect(await pagina.evaluate(() => window.__csp)).toEqual([]);
  expect(est.errosPagina || []).toEqual([]);
  expect(await semNulo(pagina)).toEqual([]);
  pagina = null;
});

// ---------------------------------------------------------------------------------------------
// Estimativa e catálogo do banco
// ---------------------------------------------------------------------------------------------
test('estimativa vem pronta do banco: a página não multiplica (fator que não bate com a conta antiga)', async ({ page }) => {
  // pela conta antiga, QA daria 900 × 31 = 27.900 s (7 h 45 min); o banco manda outro número e a tela mostra o do banco
  const cat = CATALOGO.map(a => (a.codigo === 'qa-revisor' ? Object.assign({}, a, { fator: 99, nome: 'QA do banco' }) : a));
  await entrar(page, GESTOR, { atividade_resumo: resumo({ catalogo: cat,
    agentes: [agente('qa-revisor', { execucoes: 6, ok: 6, duracao_seg: 900, com_duracao: 6, duracao_ok_seg: 900, estimativa_seg: 123456 })],
    estimativa: { segundos: 123456, sem_fator: [] } }) });
  const est7 = cartaoNum(page, 'Horas de uma squad humana (estimativa)');
  await expect(est7.locator('.valor')).toHaveText('34 h 17 min');
  await expect(est7.locator('.bloco')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^QA do banco: .*Estimativa de squad humana: 34 h 17 min\./ })).toBeVisible();
  // "Como calculamos" com os nomes e fatores do catálogo
  await est7.getByRole('button', { name: /Como calculamos/ }).click();
  const jan = page.getByRole('dialog', { name: 'Como calculamos as horas de uma squad humana' });
  await expect(jan.locator('tbody tr').filter({ hasText: 'QA do banco' })).toHaveText('QA do bancoMisto× 99');
  await expect(jan.locator('tbody tr')).toHaveCount(10);
});

test('papel sem fator: nada com 0; "Não inclui {Nome}" com 1; dois nomes com 2; a contagem a partir de 3', async ({ page }) => {
  let semFator = [];
  await entrar(page, GESTOR, { atividade_resumo: () => resumo({ estimativa: { segundos: 3600, sem_fator: semFator } }) }, { relogio: true });
  const bloco = cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.bloco');
  await expect(cartaoNum(page, 'Horas de uma squad humana (estimativa)').locator('.valor')).toHaveText('1 h 00 min');
  await expect(bloco).toHaveCount(0);
  const passo = async (lista, texto) => {
    semFator = lista;
    await page.clock.runFor(30000);
    await expect(bloco).toHaveText(texto);
  };
  await passo(['cientista-de-dados'], 'Não inclui Cientista de dados, sem fator. ');
  await passo(['cientista-de-dados', 'suporte'], 'Não inclui Cientista de dados e suporte, sem fator. ');
  await expect(bloco.locator('.mono')).toHaveText('suporte');
  await passo(['cientista-de-dados', 'suporte', 'juridico'], 'Não inclui 3 papéis sem fator. ');
  await passo(['cientista-de-dados', 'suporte', 'juridico', 'treinamento'], 'Não inclui 4 papéis sem fator. ');
  await expect(page.getByText('Sem o Cientista de dados')).toHaveCount(0);
});

test('resposta sem catalogo: erro de carga que a tela já tem, sem lista de reserva', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo({ catalogo: undefined }) });
  await expect(page.getByText(/Não foi possível carregar a atividade dos agentes/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expect(page.locator('ul.agentes')).toHaveCount(0);
});

test('agente piloto aparece igual ao aprovado; aposentado só com execução no período, marcado como desativado; total do time só com ativos', async ({ page }) => {
  let comExec = true;
  const cat = CATALOGO.map(a => (a.codigo === 'devops' ? Object.assign({}, a, { ciclo: 'piloto' }) : a.codigo === 'go-to-market' ? Object.assign({}, a, { ciclo: 'aposentado', ativo: false }) : a));
  await entrar(page, GESTOR, { atividade_resumo: () => resumo({ catalogo: cat, agentes: [agente('devops', { execucoes: 2, ok: 2, duracao_seg: 60, com_duracao: 2, duracao_ok_seg: 60 })]
    .concat(comExec ? [agente('go-to-market', { execucoes: 3, ok: 3, duracao_seg: 120, com_duracao: 3, duracao_ok_seg: 120 })] : []) }) }, { relogio: true });
  await expect(cartaoNum(page, 'Agentes no time').locator('.valor')).toHaveText('9');
  const nomes = () => page.locator('ul.agentes a.ag .nome').allTextContents();
  expect(await nomes()).toEqual(['Product Owner', 'Cientista de dados', 'Arquiteto', 'UX/UI', 'Dev Backend/DBA', 'Dev Frontend', 'QA', 'Segurança/LGPD', 'DevOps', 'Go-to-market']);
  const devops = page.getByRole('link', { name: /^DevOps: 2 execuções/ });
  await expect(devops.locator('.apoio')).toHaveText('Esteira: verifica o PR e publica');
  const gtm = page.getByRole('link', { name: /^Go-to-market \(desativado\): 3 execuções/ });
  await expect(gtm.locator('.apoio')).toHaveText('Desativado · Cliente, preço e funil');
  comExec = false;
  await page.clock.runFor(30000);
  await expect(page.locator('ul.agentes a.ag')).toHaveCount(9);
  await expect(page.getByText('Desativado')).toHaveCount(0);
});

test('dono, versão e ciclo do catálogo não aparecem em lugar nenhum da página (texto e atributos)', async ({ page }) => {
  const cat = CATALOGO.map((a, i) => Object.assign({}, a, { dono: 'ZZ Dono Teste ' + i, versao: '9.87.' + i, ciclo: i === 3 ? 'piloto' : 'aprovado' }))
    .concat([{ codigo: 'zz-velho', nome: 'Velho', apoio: 'Antigo', fator: 10, ativo: false, ciclo: 'aposentado', dono: 'ZZ Dono Aposentado', versao: '9.87.99' }]);
  await entrar(page, ADMIN, { atividade_resumo: resumo({ catalogo: cat, agentes: [agente('zz-velho', { execucoes: 1, ok: 1, duracao_ok_seg: 10, duracao_seg: 10, com_duracao: 1 })] }),
    atividade_execucoes: { execucoes: [], tem_mais: false, proximo: null, total: 0, catalogo: cat } });
  await expect(cartaoNum(page, 'Agentes no time').locator('.valor')).toHaveText('10');
  await cartaoNum(page, 'Horas de uma squad humana (estimativa)').getByRole('button', { name: /Como calculamos/ }).click();
  const confere = async () => {
    const html = await page.evaluate(() => document.documentElement.outerHTML);
    expect(html).not.toMatch(/ZZ Dono|9\.87\.|\bpiloto\b|\baprovado\b|\baposentado\b|\bversao\b|\bciclo\b/i);
  };
  await confere();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('tab', { name: 'Registro' }).click();
  await expect(page.getByRole('heading', { name: 'Registro de execuções' })).toBeVisible();
  await confere();
});

test('Registro aberto direto usa o catálogo da primeira página; o filtro traz o catálogo e os códigos pendentes das linhas', async ({ page }) => {
  const cat = CATALOGO.map(a => (a.codigo === 'dev-backend' ? Object.assign({}, a, { nome: 'Banco de dados' }) : a));
  const ex = (agente, min) => ({ agente, projeto: '(outro)', projeto_nome: null, situacao: 'ok', inicio: iso(min * MIN), fim: iso((min - 1) * MIN), duracao_seg: 60 });
  await entrar(page, GESTOR, { atividade_execucoes: a => (a.p_cursor ? { execucoes: [], tem_mais: false, proximo: null }
    : { execucoes: [ex('dev-backend', 5), ex('suporte', 9)], tem_mais: false, proximo: null, total: 2, catalogo: cat }) }, { hash: '#/registro' });
  await expect(page.locator('table.reg tbody tr')).toHaveCount(2);
  await expect(page.locator('table.reg tbody tr').first().locator('td[data-r="Agente"]')).toHaveText('Banco de dados');
  await expect(page.locator('table.reg tbody tr').nth(1).locator('td[data-r="Agente"]')).toHaveText('suporte');
  const ops = await page.locator('#f-reg-agente option').allTextContents();
  expect(ops).toEqual(['Todos os agentes'].concat(cat.map(a => a.nome), ['suporte']));
  expect(chamadas('atividade_resumo')).toHaveLength(0);
});

// ---------------------------------------------------------------------------------------------
// Faixa de agente ainda não cadastrado
// ---------------------------------------------------------------------------------------------
test('1 pendente, administrador: título, data, execuções, o que acontece, cadastrar e descartar com o código; ⚠ na aba; cartão no fim', async ({ page }) => {
  const p = PEND[0];
  await entrar(page, Object.assign({}, ADMIN, { atividade_alerta: true }), { atividade_resumo: resumo({ pendentes: [p],
    agentes: [agente('qa-revisor', { execucoes: 6, ok: 6, duracao_seg: 900, com_duracao: 6, duracao_ok_seg: 900 }), agente('suporte', { execucoes: 4, ok: 4, duracao_seg: 2280, com_duracao: 4, duracao_ok_seg: 2280 })] }) });
  await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
  const fx = faixaPend(page);
  await expect(fx).toHaveCount(1);
  expect(await fx.getAttribute('role')).toBeNull();
  const ps = fx.locator('.corpo > p');
  await expect(ps.nth(0)).toHaveText('Agente ainda não cadastrado: suporte. Apareceu em ' + fDMHv(p.apareceu_em) + ' · 4 execuções. As execuções dele estão guardadas e entram nos números, mas ele não aparece no Modo monitor e fica fora da estimativa de horas.');
  await expect(ps.nth(0).locator('code')).toHaveText('suporte');
  await expect(ps.nth(1)).toHaveText('Para cadastrar: inclua o código no arquivo time_agentes/catalogo_agentes.sql, com nome, linha de apoio, fator e tipo de entrega, num PR. Depois do merge, aplique o arquivo no SQL Editor do Supabase. As execuções guardadas passam para o nome dele.');
  await expect(ps.nth(2)).toHaveText('Se o código for um engano, descarte no SQL Editor. Isso apaga as execuções guardadas dele.');
  await expect(fx.locator('.cmd-linha .cmd')).toHaveText("select time_agentes._pendente_descartar('suporte');");
  expect(await fx.locator('.cmd').evaluate(c => getComputedStyle(c).userSelect)).toBe('all');
  const b = fx.getByRole('button', { name: 'Copiar o comando que descarta suporte' });
  await expect(b).toHaveText('Copiar');
  expect(Math.round((await b.boundingBox()).height)).toBe(44);
  // cartão do pendente no fim da lista
  const card = page.locator('ul.agentes a.ag').last();
  await expect(card.locator('.nome')).toHaveText('suporte');
  await expect(card.locator('.apoio')).toHaveText('⚠ Ainda não cadastrado');
  await expect(card).toContainText('Estimativa de squad humana: sem estimativa');
});

test('1 pendente, gestor: vê o aviso, o código e as execuções; no lugar das instruções, "avise um administrador"; sem caminho, comando nem botão', async ({ page }) => {
  const p = Object.assign({}, PEND[0], { execucoes: 1 });
  await entrar(page, GESTOR, { atividade_resumo: resumo({ pendentes: [p] }) });
  const fx = faixaPend(page);
  await expect(fx).toHaveText('⚠Agente ainda não cadastrado: suporte. Apareceu em ' + fDMHv(p.apareceu_em) + ' · 1 execução. As execuções dele estão guardadas e entram nos números, mas ele não aparece no Modo monitor e fica fora da estimativa de horas. Para cadastrar ou descartar, avise um administrador do painel.');
  await expect(page.getByText('catalogo_agentes.sql')).toHaveCount(0);
  await expect(page.getByText('_pendente_descartar')).toHaveCount(0);
  await expect(fx.getByRole('button')).toHaveCount(0);
  // a marca da aba acende pelo resumo também
  await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
});

test('3 pendentes, administrador: lista do mais novo ao mais antigo, com execuções e "Copiar comando" em cada linha; caixa com \'código\'', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ pendentes: PEND.slice(0, 3) }) }, { copia: 'ok' });
  const fx = faixaPend(page);
  await expect(fx.locator('.corpo > p').first()).toHaveText('3 agentes ainda não cadastrados.');
  const linhas = fx.locator('ul.pend li');
  await expect(linhas).toHaveText(PEND.slice(0, 3).map(p => p.agente + 'apareceu em ' + fDMHv(p.apareceu_em) + ' · ' + p.execucoes + (p.execucoes === 1 ? ' execução' : ' execuções') + 'Copiar comando'));
  await expect(fx).toContainText('As execuções deles estão guardadas e entram nos números, mas eles não aparecem no Modo monitor e ficam fora da estimativa de horas.');
  await expect(fx).not.toContainText('limite');
  await expect(fx).toContainText('inclua os códigos no arquivo time_agentes/catalogo_agentes.sql, com nome, linha de apoio, fator e tipo de entrega, num PR.');
  await expect(fx).toContainText('passam para o nome de cada um.');
  await expect(fx).toContainText('Se algum código for um engano, descarte no SQL Editor: "Copiar comando", na linha dele, já copia o comando com o código. Isso apaga as execuções guardadas dele. O formato é este, trocando código por um da lista:');
  await expect(fx.locator('.cmd')).toHaveText("select time_agentes._pendente_descartar('código');");
  const b = fx.getByRole('button', { name: 'Copiar o comando que descarta juridico' });
  expect(Math.round((await b.boundingBox()).height)).toBe(36);
  await b.click();
  expect(await page.evaluate(() => window.__copiado)).toEqual(["select time_agentes._pendente_descartar('juridico');"]);
  await expect(b).toHaveText('✓ Copiado');
  // só a linha clicada
  await expect(fx.getByRole('button', { name: 'Copiar o comando que descarta suporte' })).toHaveText('Copiar comando');
});

test('5 pendentes com recusa: limite atingido, "já aconteceu" e "Cadastre ou descarte"; o tipo pendente não repete na faixa de volume', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ pendentes: PEND, alertas: { limite: [RECUSA, { tipo: 'apelido', vezes: 1, primeira_em: iso(D), ultima_em: iso(D) }], dias_sem_aviso: 0 } }) });
  const fx = faixaPend(page);
  await expect(fx.locator('.corpo > p').first()).toHaveText('5 agentes ainda não cadastrados: o limite foi atingido. Enquanto houver 5, as execuções de qualquer outro agente novo são recusadas e se perdem. Isso já aconteceu 3 vezes nos últimos 7 dias, a última em ' + fDMHv(RECUSA.ultima_em) + '.');
  await expect(fx.locator('ul.pend li')).toHaveCount(5);
  await expect(fx).toContainText('ficam fora da estimativa de horas. Cadastre ou descarte pelo menos um para abrir lugar.');
  const volume = page.locator('#painel-vg .faixa.atencao').filter({ hasText: 'Avisos recusados por excesso de volume.' });
  await expect(volume).toContainText('O limite por apelido foi atingido 1 vez');
  await expect(volume).not.toContainText('não cadastrados');
  await expect(page.getByText(/O limite por pendente/)).toHaveCount(0);
});

test('5 pendentes sem recusa ainda: frase no futuro; gestor sem instruções nem botões', async ({ page }) => {
  await entrar(page, GESTOR, { atividade_resumo: resumo({ pendentes: PEND }) });
  const fx = faixaPend(page);
  await expect(fx.locator('.corpo > p').first()).toHaveText('5 agentes ainda não cadastrados: o limite foi atingido. Enquanto houver 5, as execuções de qualquer outro agente novo serão recusadas e não ficam guardadas.');
  await expect(fx.locator('.corpo > p').last()).toHaveText('As execuções deles estão guardadas e entram nos números, mas eles não aparecem no Modo monitor e ficam fora da estimativa de horas. Cadastre ou descarte pelo menos um para abrir lugar. Para cadastrar ou descartar, avise um administrador do painel.');
  await expect(fx.getByRole('button')).toHaveCount(0);
  await expect(fx.locator('.cmd')).toHaveCount(0);
  await expect(fx).not.toContainText('catalogo_agentes.sql');
});

test('recusas antigas com menos de 5 pendentes: frase própria na faixa de volume; ordem das faixas do Fluxo', async ({ page }) => {
  const al = { limite: [{ tipo: 'origem', vezes: 2, primeira_em: iso(D), ultima_em: iso(D) }, RECUSA, { tipo: 'diario', vezes: 1, primeira_em: iso(D), ultima_em: iso(D) },
    { tipo: 'global', vezes: 9, primeira_em: iso(2 * D), ultima_em: iso(2 * D - H) }, { tipo: 'desconhecido', vezes: 1, primeira_em: iso(D), ultima_em: iso(D) }], dias_sem_aviso: 4 };
  await entrar(page, GESTOR, { atividade_resumo: resumo({ pendentes: PEND.slice(0, 2), alertas: al, envio: { primeiro_aviso_em: iso(20 * D), ultimo_aviso_em: iso(4 * D) } }) });
  const faixas = page.locator('#painel-vg .faixa.atencao');
  await expect(faixas).toHaveCount(5);
  await expect(faixas.nth(0)).toContainText('O limite geral de envio foi atingido.');
  await expect(faixas.nth(1)).toContainText('O teto diário de execuções novas foi atingido.');
  await expect(faixas.nth(2)).toContainText('2 agentes ainda não cadastrados.');
  await expect(faixas.nth(3)).toContainText('O limite por origem foi atingido 2 vezes nos últimos 7 dias');
  await expect(faixas.nth(3)).toContainText('O limite de 5 agentes não cadastrados foi atingido 3 vezes nos últimos 7 dias, a última em ' + fDMH(RECUSA.ultima_em) + '.');
  await expect(faixas.nth(4)).toContainText('Nenhum aviso chega há 4 dias.');
  await expect(page.getByText(/O limite por (pendente|desconhecido)/)).toHaveCount(0);
});

test('"Copiar": "✓ Copiado" por 3 s, foco no botão, anúncio "Comando copiado."; o redesenho de 30 s não apaga antes dos 3 s', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: () => resumo({ pendentes: [PEND[0]] }) }, { copia: 'ok', relogio: true });
  const fx = faixaPend(page);
  const b = () => fx.getByRole('button', { name: 'Copiar o comando que descarta suporte' });
  await b().focus();
  await page.keyboard.press('Enter');
  await expect(b()).toHaveText('✓ Copiado');
  await expect(b()).toHaveClass(/\bcopiado\b/);
  expect(await page.evaluate(() => window.__copiado)).toEqual(["select time_agentes._pendente_descartar('suporte');"]);
  await page.clock.runFor(100);
  await expect(page.locator('#painel-vg p.sr[role="status"]')).toHaveText('Comando copiado.');
  await expect(b()).toBeFocused();
  // passados os 3 s volta a "Copiar", com o foco no mesmo botão
  await page.clock.runFor(3000);
  await expect(b()).toHaveText('Copiar');
  await expect(b()).not.toHaveClass(/\bcopiado\b/);
  await expect(b()).toBeFocused();
});

test('"Copiar" com redesenho no meio dos 3 s: o botão novo continua "✓ Copiado" e com o foco', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: () => resumo({ pendentes: [PEND[0]] }) }, { copia: 'ok', relogio: true });
  const fx = faixaPend(page);
  const b = () => fx.getByRole('button', { name: 'Copiar o comando que descarta suporte' });
  // espera até 1 s antes da atualização automática e copia
  await page.clock.runFor(29000);
  const antes = await b().elementHandle();
  await b().focus();
  await page.keyboard.press('Enter');
  await expect(b()).toHaveText('✓ Copiado');
  const n = chamadas('atividade_resumo').length;
  await page.clock.runFor(1200);
  await expect.poll(() => chamadas('atividade_resumo').length).toBe(n + 1);
  // redesenhou: é outro elemento, ainda "Copiado" e com o foco
  await expect.poll(() => antes.evaluate(x => x.isConnected)).toBe(false);
  await expect(b()).toHaveText('✓ Copiado');
  await expect(b()).toBeFocused();
  await page.clock.runFor(2000);
  await expect(b()).toHaveText('Copiar');
  await expect(b()).toBeFocused();
});

test('"Copiar" falhou: o comando da linha fica selecionado na caixa e aparece a frase com Ctrl+C', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ pendentes: PEND.slice(0, 2) }) }, { copia: 'falha' });
  const fx = faixaPend(page);
  await fx.getByRole('button', { name: 'Copiar o comando que descarta juridico' }).click();
  const cmd = "select time_agentes._pendente_descartar('juridico');";
  await expect(fx.locator('.cmd')).toHaveText(cmd);
  await expect(fx.locator('.cmd')).toHaveClass(/\bselecionado\b/);
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(cmd);
  await expect(fx.locator('.falha-copia')).toHaveText('Não deu para copiar. O comando está selecionado: use Ctrl+C (no Mac, Cmd+C).');
  await expect(page.locator('#painel-vg p.sr[role="status"]')).toHaveText('Não deu para copiar. O comando está selecionado: use Ctrl+C (no Mac, Cmd+C).');
  await expect(fx.getByRole('button', { name: /juridico/ })).toHaveText('Copiar comando');
  // clicar em outro lugar tira a frase
  await page.getByRole('heading', { name: 'Visão geral', level: 1 }).click();
  await expect(fx.locator('.falha-copia')).toHaveCount(0);
});

test('código pendente fora do formato: aparece como texto, sem botão, e o comando fica com \'código\'', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ pendentes: [{ agente: '<b>Bad</b> code', apareceu_em: iso(H), execucoes: 1 }] }) });
  const fx = faixaPend(page);
  await expect(fx.locator('.corpo > p').first().locator('code')).toHaveText('<b>Bad</b> code');
  await expect(fx.locator('b')).toHaveCount(0);
  await expect(fx.locator('.cmd')).toHaveText("select time_agentes._pendente_descartar('código');");
  await expect(fx.getByRole('button')).toHaveCount(0);
});

test('celular (375 px), tema escuro: a faixa do pendente sem rolagem lateral; caminho e comando quebram; botão embaixo da caixa', async ({ page }) => {
  await entrar(page, ADMIN, { atividade_resumo: resumo({ pendentes: [Object.assign({}, PEND[0], { agente: 'agente-com-um-codigo-bem-comprido-de-quarenta' .slice(0, 40) })] }) },
    { viewport: { width: 375, height: 800 }, esquema: 'dark' });
  const fx = faixaPend(page);
  await expect(fx).toBeVisible();
  const m = await page.evaluate(() => {
    const cmd = document.querySelector('.faixa .cmd'), b = document.querySelector('.faixa .btn.copiar');
    return { rolaH: document.documentElement.scrollWidth > innerWidth, cmdCabe: cmd.getBoundingClientRect().right <= innerWidth,
      botaoEmbaixo: b.getBoundingClientRect().top >= cmd.getBoundingClientRect().bottom - 1,
      cor: getComputedStyle(document.querySelector('.faixa.atencao')).color, fundo: getComputedStyle(document.querySelector('.faixa.atencao')).backgroundColor };
  });
  expect(m).toEqual({ rolaH: false, cmdCabe: true, botaoEmbaixo: true, cor: 'rgb(242, 201, 76)', fundo: 'rgb(46, 38, 20)' });
});

// QA (revisão independente, 18/12/2026): CA-77, a faixa e o sinal da aba somem sozinhos na atualização
test('CA-77: cadastrado ou descartado o pendente, a faixa e o ⚠ da aba somem na atualização seguinte, sem anúncio', async ({ page }) => {
  let pend = [PEND[0]];
  await entrar(page, Object.assign({}, ADMIN, { atividade_alerta: true }), { atividade_resumo: () => resumo({ pendentes: pend }) }, { relogio: true });
  await expect(faixaPend(page)).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Fluxo, com alerta' })).toBeVisible();
  pend = [];
  await page.clock.runFor(30000);
  await expect(faixaPend(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Fluxo', exact: true })).toBeVisible();
  await expect(page.locator('#painel-vg p.sr[role="status"]')).not.toContainText('cadastrad');
});
