// Simulador do GitHub Pages e do Supabase para os testes de tela.
// - A página é servida do disco (../docs) no endereço real, para a política de conteúdo (CSP) valer como na publicação.
// - O Supabase (auth e rpc no schema time_agentes_api) é respondido aqui, com estado em memória.
// - Qualquer outro endereço é recusado: nada sai para a rede.
// Dados fictícios: e-mails em example.com, ids inventados.
const fs = require('fs');
const { expect } = require('@playwright/test');
const path = require('path');

const PAGINA = 'https://projetos-realbem.github.io/time-de-agentes-gestao/';
const SUPA = 'https://gcdrjkqexfbuenpkvovo.supabase.co';
const DOCS = path.join(__dirname, '..', 'docs');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub, aal) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return b64u({ alg: 'HS256', typ: 'JWT' }) + '.' + b64u({ sub, aal, exp, role: 'authenticated', session_id: '00000000-0000-4000-8000-0000000000aa', aud: 'authenticated' }) + '.assinatura-de-teste';
}

const USER_ID = '00000000-0000-4000-8000-000000000001';
const EMAIL = 'pessoa@example.com';
const SENHA = 'senha-de-teste';
const CODIGO = '123456';

// Catálogo dos testes (contrato v2, 2.1 e 4.1; adendo do campo familia, 2.4): os dez agentes de hoje, na
// ordem do fluxo, com os fatores por tipo de entrega (ADR 0005: documento 60, código 40, misto 50) e a
// família. A governança (ciclo, dono, versão) vem como o banco manda, para provar que a página não mostra;
// os testes que precisam conferem com valores inconfundíveis. O caso de papel sem fator (exceção) é montado
// em cada teste, trocando fator e família de um item por null (catalogoSemFator).
const CATALOGO = [
  ['product-owner', 'Product Owner', 'Escreve os requisitos', 60, 'documento'],
  ['cientista-de-dados', 'Cientista de dados', 'Métricas e análises', 50, 'misto'],
  ['go-to-market', 'Go-to-market', 'Cliente, preço e funil', 60, 'documento'],
  ['arquiteto', 'Arquiteto', 'Propõe opções e registra ADRs', 60, 'documento'],
  ['ux-ui', 'UX/UI', 'Desenha as telas e o visual', 60, 'documento'],
  ['dev-backend', 'Dev Backend/DBA', 'Banco, regras de acesso, testes', 40, 'codigo'],
  ['dev-frontend', 'Dev Frontend', 'Constrói as telas', 40, 'codigo'],
  ['qa-revisor', 'QA', 'Confere contra os requisitos', 50, 'misto'],
  ['seguranca-lgpd', 'Segurança/LGPD', 'Revisa riscos e dados pessoais', 60, 'documento'],
  ['devops', 'DevOps', 'Esteira: verifica o PR e publica', 40, 'codigo']
].map(([codigo, nome, apoio, fator, familia]) => ({ codigo, nome, apoio, fator, familia, ativo: true, ciclo: 'aprovado', dono: null, versao: null }));
// o catálogo com os códigos dados sem fator e sem família (a exceção do ADR 0005, item 7)
const catalogoSemFator = (...codigos) => CATALOGO.map(a => (codigos.includes(a.codigo) ? Object.assign({}, a, { fator: null, familia: null }) : a));
// o catálogo como a vitrine pública manda: só ativos, só código, nome e apoio (contrato, 3.2)
const catalogoVitrine = lista => (lista || CATALOGO).filter(a => a.ativo !== false).map(a => ({ codigo: a.codigo, nome: a.nome, apoio: a.apoio }));
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// atividade_resumo no contrato v2 (4.1): o que o teste não trouxer é completado como o banco faria
// (estimativa = duração das concluídas × fator, sem fator = códigos sem fator com duração, cadastrados
// primeiro e pendentes depois, em ordem alfabética). Chave presente com undefined = "não vem".
function resumoContrato(r) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.agentes)) return r;
  const o = Object.assign({}, r);
  if (!tem(o, 'catalogo')) o.catalogo = CATALOGO;
  const cat = Array.isArray(o.catalogo) ? o.catalogo : [];
  const de = c => cat.find(a => a.codigo === c);
  o.agentes = o.agentes.map(l => {
    if (!l || typeof l !== 'object' || tem(l, 'estimativa_seg')) return l;
    const a = de(l.agente);
    return Object.assign({}, l, { estimativa_seg: a && a.fator ? Math.round((l.duracao_ok_seg || 0) * a.fator) : null });
  });
  if (!tem(o, 'estimativa')) {
    const semFator = o.agentes.filter(l => l && !(de(l.agente) && de(l.agente).fator) && (l.duracao_ok_seg || 0) > 0).map(l => l.agente);
    const ordem = c => { const i = cat.findIndex(a => a.codigo === c); return i < 0 ? 1e6 : i; };
    semFator.sort((x, y) => (ordem(x) - ordem(y)) || (x < y ? -1 : x > y ? 1 : 0));
    o.estimativa = { segundos: o.agentes.reduce((t, l) => t + (l && typeof l.estimativa_seg === 'number' ? l.estimativa_seg : 0), 0), sem_fator: semFator };
  }
  if (!tem(o, 'pendentes')) o.pendentes = [];
  return o;
}
// primeira página de atividade_execucoes (sem cursor) traz o catálogo (contrato, 4.2)
function execucoesComCatalogo(r, args) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.execucoes) || (args && args.p_cursor) || tem(r, 'catalogo')) return r;
  return Object.assign({}, r, { catalogo: CATALOGO });
}
// vitrine no contrato v2 (3.2): sem a chave, vem o catálogo dos dez
function vitrineContrato(r) {
  if (!r || typeof r !== 'object' || r.__status || tem(r, 'catalogo')) return r;
  return Object.assign({ catalogo: catalogoVitrine() }, r);
}

const QR = 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';

// cenario: { fatores: [{id, factor_type, status, friendly_name}], rpc: { nome: (args, estado) => resposta | promessa | {__status, body} }, refreshFalha,
//            noContexto: simula no contexto inteiro (vale também para abas novas) }
// est (mutável durante o teste): refreshFalha, sessaoEncerrada (o servidor não reconhece mais a sessão), userRede (sem conexão em /user)
async function montar(page, cenario) {
  const est = {
    fatores: (cenario.fatores || []).map(f => Object.assign({ factor_type: 'totp', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, f)),
    chamadas: [], apagados: [], logout: 0, aal: 'aal1', enrolls: []
  };
  const user = () => ({ id: USER_ID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z', factors: est.fatores });
  const sessao = () => ({ access_token: jwt(USER_ID, est.aal), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'renova-' + est.aal, user: user() });
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'x-supabase-api-version': '2024-01-01' }, body: body === undefined ? '' : JSON.stringify(body) });
  const erroAuth = (route, status, code, msg) => json(route, status, { code, error_code: code, msg: msg || code, message: msg || code });

  page.on('pageerror', e => { est.errosPagina = (est.errosPagina || []).concat(e.message); });
  const alvo = cenario.noContexto ? page.context() : page;

  // tudo o que não for simulado é recusado
  await alvo.route('**/*', route => route.abort());

  await alvo.route(PAGINA + '**', route => {
    const u = new URL(route.request().url());
    let rel = decodeURIComponent(u.pathname.replace('/time-de-agentes-gestao/', '')) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const arq = path.join(DOCS, rel);
    if (!arq.startsWith(DOCS) || !fs.existsSync(arq)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TIPOS[path.extname(arq)] || 'application/octet-stream', body: fs.readFileSync(arq) });
  });

  await alvo.route(SUPA + '/**', async route => {
    const req = route.request();
    const u = new URL(req.url());
    const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    let corpo = {};
    try { corpo = req.postDataJSON() || {}; } catch (e) { corpo = {}; }
    const p = u.pathname;

    if (p === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      if (corpo.email !== EMAIL || corpo.password !== SENHA) return erroAuth(route, 400, 'invalid_credentials', 'Invalid login credentials');
      est.aal = 'aal1';
      return json(route, 200, sessao());
    }
    if (p === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') {
      est.renovacoes = (est.renovacoes || 0) + 1;
      if (cenario.refreshFalha || est.refreshFalha) return erroAuth(route, 400, 'refresh_token_not_found', 'Invalid Refresh Token');
      return json(route, 200, sessao());
    }
    if (p === '/auth/v1/user' && m === 'GET') {
      // confere o token como o servidor: vencido ou de sessão encerrada é recusado
      est.consultasUser = (est.consultasUser || 0) + 1;
      if (est.userRede) return route.abort('internetdisconnected');
      const tok = String(req.headers()['authorization'] || '').replace(/^Bearer /, '');
      let carga = null;
      try { carga = JSON.parse(Buffer.from(tok.split('.')[1] || '', 'base64url').toString()); } catch (e) { carga = null; }
      if (!carga || carga.sub !== USER_ID) return erroAuth(route, 403, 'bad_jwt', 'invalid JWT');
      if (est.sessaoEncerrada) return erroAuth(route, 403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
      if (carga.exp * 1000 < Date.now()) return erroAuth(route, 403, 'bad_jwt', 'invalid JWT: token is expired');
      return json(route, 200, user());
    }
    if (p === '/auth/v1/logout') { est.logout++; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    if (p === '/auth/v1/factors' && m === 'POST') {
      const id = '00000000-0000-4000-8000-0000000000f' + (est.enrolls.length + 1);
      est.enrolls.push(corpo);
      est.fatores.push({ id, factor_type: 'totp', status: 'unverified', friendly_name: corpo.friendly_name, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      return json(route, 200, { id, type: 'totp', friendly_name: corpo.friendly_name, totp: { qr_code: QR, secret: 'ABCDEFGHIJKLMNOP', uri: 'otpauth://totp/Teste:pessoa?secret=ABCDEFGHIJKLMNOP' } });
    }
    let mm;
    if ((mm = /^\/auth\/v1\/factors\/([^/]+)$/.exec(p)) && m === 'DELETE') {
      est.apagados.push(mm[1]);
      est.fatores = est.fatores.filter(f => f.id !== mm[1]);
      return json(route, 200, { id: mm[1] });
    }
    if ((mm = /^\/auth\/v1\/factors\/([^/]+)\/challenge$/.exec(p))) {
      return json(route, 200, { id: '00000000-0000-4000-8000-0000000000c1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    }
    if ((mm = /^\/auth\/v1\/factors\/([^/]+)\/verify$/.exec(p))) {
      if (corpo.code !== CODIGO) return erroAuth(route, 422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      const f = est.fatores.find(x => x.id === mm[1]);
      if (f) f.status = 'verified';
      est.aal = 'aal2';
      return json(route, 200, sessao());
    }
    if ((mm = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(p))) {
      const nome = mm[1];
      est.chamadas.push({ nome, args: corpo, perfil: req.headers()['content-profile'] });
      const h = cenario.rpc && cenario.rpc[nome];
      if (!h) return json(route, 404, { code: 'PGRST202', message: 'nao simulado' });
      // a resposta pode ser uma promessa (para o estado "carregando" e respostas fora de ordem)
      let r = await (typeof h === 'function' ? h(corpo, est) : h);
      if (page.isClosed()) return;
      if (nome === 'atividade_resumo') r = resumoContrato(r);
      if (nome === 'atividade_execucoes') r = execucoesComCatalogo(r, corpo);
      if (nome === 'vitrine') r = vitrineContrato(r);
      if (r && r.__status) return json(route, r.__status, r.body);
      return json(route, 200, r);
    }
    return json(route, 404, { message: 'nao simulado: ' + m + ' ' + p });
  });

  // violações da política de conteúdo, para conferir no fim de cada teste
  await alvo.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  });
  return est;
}

// atividade_execucoes no contrato da fase 2 depois do gate (M2): devolve uma função para o cenário.rpc.
// - apelido em cada linha só quando p_apelido vem (comparação exata, sem maiúsculas);
// - com o filtro de apelido, página sempre de 100 e sem total; sem ele, p_limite (até 100) e total;
// - cursor "c" + posição em hexadecimal; projetos_90_dias na primeira página (sem cursor).
// todas: [{ agente, projeto, projeto_nome, apelido, situacao, inicio, fim, duracao_seg }], da mais recente para a mais antiga.
function execucoesContrato(todas, projetos90) {
  return a => {
    const ap = a.p_apelido ? String(a.p_apelido).toLowerCase() : null;
    const filtradas = todas.filter(x => (!a.p_agente || x.agente === a.p_agente) && (!a.p_projeto || x.projeto === a.p_projeto)
      && (!a.p_situacoes || a.p_situacoes.indexOf(x.situacao) >= 0) && (!ap || String(x.apelido || '').toLowerCase() === ap));
    const lim = ap ? 100 : Math.min(100, Number(a.p_limite) || 100);
    const ini = a.p_cursor ? parseInt(String(a.p_cursor).slice(1), 16) : 0;
    const fatia = filtradas.slice(ini, ini + lim).map(x => {
      const l = Object.assign({}, x);
      if (!ap) delete l.apelido;
      return l;
    });
    const temMais = filtradas.length > ini + lim;
    const r = { execucoes: fatia, tem_mais: temMais, proximo: temMais ? 'c' + (ini + lim).toString(16) : null };
    if (!ap) r.total = filtradas.length;
    if (!a.p_cursor) r.projetos_90_dias = projetos90 || [];
    return r;
  };
}

async function entrarComSenha(page, senha) {
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(senha || SENHA);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

// armazenamento do navegador criado pela página
async function armazenamento(page) {
  return page.evaluate(async () => ({
    local: Object.keys(localStorage), sessao: Object.keys(sessionStorage),
    idb: indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [],
    cookies: document.cookie,
    caches: window.caches ? (await caches.keys()).length : 0,
    sw: navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0
  }));
}

// Regra 7.1 (16/12/2026): no sessionStorage, só a chave de sessão da página, só com a sessão do
// Supabase dentro, e o horário do último uso (CHAVE_USO, só junto com a sessão); nada em
// localStorage, cookies, IndexedDB, Cache Storage ou service worker.
// opcoes.vazio: o sessionStorage também tem de estar vazio (depois de sair, sessão terminada etc.).
const CHAVE = 'ta-gestao';
const CHAVE_USO = 'ta-gestao-ultimo-uso';
const CAMPOS_SESSAO = ['access_token', 'expires_at', 'expires_in', 'refresh_token', 'token_type', 'user'];
async function conferirArmazenamento(page, opcoes) {
  const a = await armazenamento(page);
  expect(a.local).toEqual([]);
  expect(a.idb).toEqual([]);
  expect(a.cookies).toBe('');
  expect(a.caches).toBe(0);
  expect(a.sw).toBe(0);
  if (opcoes && opcoes.vazio) expect(a.sessao).toEqual([]);
  else expect(a.sessao.filter(k => k !== CHAVE && k !== CHAVE_USO)).toEqual([]);
  if (a.sessao.includes(CHAVE_USO)) {
    expect(a.sessao).toContain(CHAVE); // o horário só fica enquanto há sessão
    expect(await page.evaluate(k => sessionStorage.getItem(k), CHAVE_USO)).toMatch(/^[0-9]{13}$/);
  }
  if (a.sessao.includes(CHAVE)) {
    const v = JSON.parse(await page.evaluate(k => sessionStorage.getItem(k), CHAVE));
    expect(Object.keys(v).sort().filter(k => !CAMPOS_SESSAO.includes(k))).toEqual([]);
    expect(typeof v.access_token).toBe('string');
  }
  return a;
}
const sessaoGuardada = page => page.evaluate(k => sessionStorage.getItem(k), CHAVE);

// O relógio controlável do Playwright troca o window.performance por um falso, em que
// getEntriesByType devolve [] (a página trata como "não é F5" e apaga a sessão guardada). Aqui o
// falso passa a ler o tipo de navegação verdadeiro, guardado antes de o relógio entrar; o resto
// segue controlado. opcoes: as mesmas de page.clock.install (ex.: { time }).
async function instalarRelogio(page, opcoes) {
  await page.addInitScript(() => { const real = performance; const f = real.getEntriesByType.bind(real); Object.defineProperty(window, '__tipoNavReal', { value: f }); });
  await page.clock.install(opcoes);
  await page.addInitScript(() => { try { performance.getEntriesByType = t => window.__tipoNavReal(t); } catch (e) { /* segue */ } });
}

module.exports = { montar, CATALOGO, catalogoSemFator, catalogoVitrine, resumoContrato, execucoesContrato, entrarComSenha, armazenamento, conferirArmazenamento, sessaoGuardada, instalarRelogio, CHAVE, CHAVE_USO, PAGINA, USER_ID, EMAIL, SENHA, CODIGO };
