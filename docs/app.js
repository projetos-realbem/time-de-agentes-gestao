// Time de agentes · Gestão (fase 1: backlog central; fase 2: atividade dos agentes).
// Especificação: painel-gestao-tela-spec.md, adendos v2 e v3 (atividade), com as
// decisões de 15/12/2026 (sem a janela de 15 minutos na ativação, "Apagar
// autenticador" na lista de membros, aviso de cópia parada a partir de 30 dias;
// na fase 2: Fluxo atualizado a cada 30 s, agentes em cartões na ordem do fluxo,
// sem exportação de atividade, estimativa de horas de squad humana por fator do
// papel, filtro de apelido digitado e exato; apelido só com o filtro aplicado;
// atualização automática pausada depois de 15 minutos sem interação).
//
// Regras de segurança desta página (seção 7):
// - sessão só nesta aba (decisão de 16/12/2026): a sessão do Supabase fica no
//   sessionStorage, numa chave só (storageKey), e sobrevive ao F5; fechar a aba
//   acaba com ela. Nada em localStorage, IndexedDB, cookies ou cache, e nada
//   além da sessão no sessionStorage (filtros, rota e projeto ficam na memória).
//   Sair, sessão terminada, acesso negado, apagar o próprio autenticador e erro
//   de sessão apagam a chave. Sem aviso entre abas (BroadcastChannel fechado);
//   a sessão guardada só é aceita num F5 (tipo de navegação "reload"); 30 minutos
//   sem interação encerram a sessão no servidor (B4);
// - todo dado do banco entra como texto (textContent / createTextNode / setAttribute);
//   nenhum innerHTML (a política de conteúdo recusa, por Trusted Types);
// - nenhum identificador de item no endereço nem no título da aba;
// - a página não aparece dentro de moldura de outro site.
// Quem decide o que cada pessoa vê é o banco (time_agentes_api); esconder um
// botão aqui é só conforto.
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Proteção contra moldura: se a página estiver dentro de outra, não mostra nada.
  // ---------------------------------------------------------------------
  if (window.top !== window.self) return;

  const CFG = window.TA_CONFIG;
  const app = document.getElementById('app');
  const aviso = document.getElementById('aviso');
  const BASE = location.pathname + location.search;
  const LIMITE_DIAS_PARADO = 30;

  if (!CFG || !window.supabase) {
    app.hidden = false;
    anexar(app, [h('main', null, h('div', { class: 'coluna' },
      h('p', { class: 'marca' }, 'Time de agentes da Realbem'),
      h('p', { role: 'alert' }, 'Não foi possível abrir o painel. Recarregue a página; se continuar, avise um administrador do painel.')))]);
    return;
  }

  // ---------------------------------------------------------------------
  // Onde a sessão fica: sessionStorage desta aba, só a chave CFG.storageKey.
  // - Depois de acesso negado (e no bloqueio), a sessão volta a ficar só na
  //   memória: as ações daquela tela seguem funcionando, mas o F5 pede entrada.
  // - Sem sessionStorage (navegador que recusa), fica só na memória, como antes.
  // ---------------------------------------------------------------------
  const ARM = armazenamentoDaAba(CFG.storageKey);
  function armazenamentoDaAba(chave) {
    let ss = null;
    try { ss = window.sessionStorage; ss.getItem(chave); } catch (e) { ss = null; }
    const nossa = k => k === chave || String(k).indexOf(chave + '-') === 0;
    let memoria = ss ? null : Object.create(null); // não nulo: sessão só na memória
    const lerAba = k => { try { return ss ? ss.getItem(k) : null; } catch (e) { return null; } };
    function limparAba() {
      if (!ss) return;
      try { for (let i = ss.length - 1; i >= 0; i--) { const k = ss.key(i); if (k !== null && nossa(k)) ss.removeItem(k); } } catch (e) { /* segue */ }
    }
    return {
      adaptador: {
        getItem: k => (!nossa(k) ? null : memoria ? (k in memoria ? memoria[k] : null) : lerAba(k)),
        setItem: (k, v) => {
          if (!nossa(k)) return;
          if (!memoria) { try { ss.setItem(k, v); return; } catch (e) { memoria = Object.create(null); } }
          memoria[k] = String(v);
        },
        removeItem: k => {
          if (!nossa(k)) return;
          if (memoria) delete memoria[k];
          try { if (ss) ss.removeItem(k); } catch (e) { /* segue */ }
        }
      },
      // a sessão sai da aba e fica só na memória (F5 pede entrada)
      soMemoria() {
        if (!memoria) { memoria = Object.create(null); const v = lerAba(chave); if (v !== null) memoria[chave] = v; }
        limparAba();
      },
      // entrada nova com senha: volta a guardar na aba
      naAba() { memoria = ss ? null : Object.create(null); limparAba(); },
      // apaga a sessão da aba e da memória
      limpar() { if (memoria) memoria = Object.create(null); limparAba(); },
      temSessao: () => lerAba(chave) !== null
    };
  }
  // J1 ("Entrar de novo") recarrega com #sessao-terminou: apaga antes de o cliente ler a aba.
  if (location.hash === '#sessao-terminou') ARM.limpar();
  // A sessão guardada na aba só vale num F5 (parecer de Segurança de 16/12/2026). Em qualquer
  // outra chegada (navegação comum, "Voltar"/"Avançar", aba nova por window.open, prerender,
  // aba duplicada ou reaberta, que o navegador restaura como back_forward) a chave é apagada
  // antes de o cliente ler a aba. Sem a API de navegação, vale como "não é F5".
  const tipoNavegacao = (() => {
    try { const e = performance.getEntriesByType('navigation')[0]; return (e && e.type) || null; } catch (e) { return null; }
  })();
  if (tipoNavegacao !== 'reload') ARM.limpar();
  const haviaSessao = ARM.temSessao();

  // B4: 30 minutos sem interação (tecla, clique, toque, roda do mouse) encerram a sessão no
  // servidor. O horário do último uso fica na aba (CFG.storageKey + '-ultimo-uso') para o F5
  // não zerar o relógio. Só evento real da pessoa conta (isTrusted): chamadas ao banco,
  // atualização automática, rotas trocadas por script e eventos sintéticos não contam.
  const LIMITE_INATIVO_MS = 30 * 60 * 1000;
  const CHAVE_USO = CFG.storageKey + '-ultimo-uso';
  const USO = { comSessao: false, ultimo: 0, encerrando: false };
  function marcarUso(agora) {
    if (!USO.comSessao || USO.encerrando) return;
    USO.ultimo = agora || Date.now();
    ARM.adaptador.setItem(CHAVE_USO, String(USO.ultimo));
  }
  function usoGuardado() {
    const n = Number(ARM.adaptador.getItem(CHAVE_USO));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  const inativo = () => USO.comSessao && !USO.encerrando && Date.now() - USO.ultimo >= LIMITE_INATIVO_MS;
  ['keydown', 'pointerdown', 'touchstart', 'wheel'].forEach(tipo => document.addEventListener(tipo, ev => {
    if (!ev.isTrusted) return;
    if (inativo()) return encerrarPorInatividade(); // passou do limite com a aba parada: não revive
    marcarUso();
  }, { capture: true, passive: true }));
  function vigiarUso() { if (inativo()) encerrarPorInatividade(); }
  setInterval(vigiarUso, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) vigiarUso(); });

  const sb = window.supabase.createClient(CFG.url, CFG.chave, {
    auth: { persistSession: true, storage: ARM.adaptador, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CFG.storageKey },
    db: { schema: CFG.schema }
  });
  // Com persistSession, o supabase-js abre um BroadcastChannel com o nome da storageKey e
  // manda cada evento de sessão (com os tokens) a toda aba da mesma origem, que é dividida
  // com o Lab Dame. Fechado aqui, antes de qualquer evento: a sessão não sai desta aba.
  try { if (sb.auth.broadcastChannel) { sb.auth.broadcastChannel.close(); sb.auth.broadcastChannel = null; } } catch (e) { /* segue */ }
  // Página devolvida pelo "Voltar" sem recarregar (cache de ida e volta do navegador): o script
  // não roda de novo, então a regra do back_forward é aplicada aqui. A sessão esteve na aba
  // enquanto outra página da mesma origem rodava nela: encerra no servidor e pede entrada.
  window.addEventListener('pageshow', ev => { if (ev.persisted) voltouPeloHistorico(); });

  // Estado: só na memória desta aba (nada disto vai para o armazenamento).
  const S = {
    user: null, logado: false, saindo: false, admin: false,
    meus: null, meusFresco: false,
    rotaPedida: '', cadastrado: null,
    proj: null, dados: null, sinc: null, filtros: Object.create(null),
    navTok: 0, focarAba: false,
    admProjetos: null, membros: null, acessos: null, acessosDias: 30, acessosFiltro: 'todos',
    membrosFiltro: new Set(['agu', 'ativo', 'susp', 'desat']),
    // fase 2: atividade dos agentes (período, filtros e apelido só aqui, nunca no endereço)
    emVG: false, ativ: null, reg: null, regProjetos: null, fluxoUI: null,
    // catálogo de agentes, como veio do banco na última resposta (contrato v2, 4.1)
    catalogo: null
  };

  // ---------------------------------------------------------------------
  // Utilidades de DOM (sem HTML em texto)
  // ---------------------------------------------------------------------
  function h(tag, props) {
    const el = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (let i = 2; i < arguments.length; i++) anexar(el, arguments[i]);
    return el;
  }
  function anexar(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(x => anexar(el, x)); return; }
    el.append(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  let seq = 0;
  const novoId = p => (p || 'x') + '-' + (++seq);
  const vazioTraco = () => [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr' }, 'sem informação')];

  function rodape() {
    return h('footer', { class: 'rodape' },
      'Finalidade: gestão da ferramenta Time de agentes. É proibido usar estas informações para avaliar desempenho, jornada ou produtividade de pessoas. Itens de segurança aparecem só com título neutro; o detalhe fica no repositório de cada projeto.');
  }
  function titulo(t) { document.title = t + ' · Time de agentes da Realbem'; }

  // Logo da Realbem: versão para fundo claro e para fundo escuro, escolhida pelo tema do sistema.
  // Arquivos liberados na política de conteúdo pelo endereço exato (img-src).
  function logo(topo) {
    const img = h('img', { src: 'marca/realbem-claro.png', alt: 'Realbem', class: topo ? 'logo logo-topo' : 'logo logo-entrada',
      width: topo ? '140' : '200', height: topo ? '25' : '36' });
    return h('picture', null, h('source', { media: '(prefers-color-scheme: dark)', srcset: 'marca/realbem-escuro.png' }), img);
  }
  // Moldura das telas antes de entrar (T1 a T4): cabeçalho da marca + cartão. Devolve o cartão.
  function telaSimples(tit, larga, depois) {
    const cartao = h('div', { class: 'cartao-entrada' + (larga ? ' largo' : '') });
    fecharPainel(false);
    document.body.classList.add('fundo-pagina');
    app.replaceChildren(h('main', { id: 'conteudo', class: 'moldura' },
      h('header', { class: 'cab-marca' }, logo(false), h('h1', null, 'Time de agentes'),
        h('p', { class: 'muted' }, 'Painel de gestão dos backlogs · acesso restrito')),
      cartao, depois || null), rodape());
    titulo(tit);
    return cartao;
  }
  // Tela depois de entrar (com barra do topo)
  function pagina(nav, tit) {
    fecharPainel(false);
    document.body.classList.remove('fundo-pagina');
    const main = h('main', { id: 'conteudo' });
    for (let i = 2; i < arguments.length; i++) anexar(main, arguments[i]);
    app.replaceChildren(topo(nav), main, rodape());
    titulo(tit);
    return main;
  }
  function topo(nav) {
    const link = (href, t, atual) => h('a', { href, 'aria-current': atual ? 'page' : null }, t);
    return h('header', { class: 'top' },
      h('div', { class: 'marca' }, logo(true), h('span', { class: 'divisoria', 'aria-hidden': 'true' }), h('span', null, 'Time de agentes')),
      h('nav', { 'aria-label': 'Principal' },
        link('#/', 'Visão geral', nav === 'projetos'),
        S.admin ? link('#/admin/projetos', 'Administração', nav === 'admin') : null),
      h('div', { class: 'quem' },
        h('span', { class: 'email small muted' }, (S.user && S.user.email) || ''),
        h('button', { type: 'button', class: 'btn discreto', onclick: sair }, 'Sair')));
  }
  function carregando(t) { return h('div', { class: 'vazio', 'aria-busy': 'true', role: 'status' }, t); }
  function vazio(t, acao) { return h('div', { class: 'vazio' }, h('p', null, t), acao || null); }
  function erroCarga(oque, e, tentar) {
    return h('div', { class: 'vazio', role: 'alert' }, h('p', null, msgCarga(oque, e)),
      h('button', { type: 'button', class: 'btn', onclick: tentar }, 'Tentar de novo'));
  }
  function faixa(tipo, ic, texto, acao) {
    return h('div', { class: 'faixa' + (tipo === 'info' ? '' : ' ' + tipo), role: tipo === 'erro' ? 'alert' : 'status' },
      h('span', { class: 'ic', 'aria-hidden': 'true' }, ic),
      h('div', null, h('p', null, texto), acao ? h('div', { class: 'acao' }, acao) : null));
  }
  function botao(texto, classe, onclick, extra) {
    return h('button', Object.assign({ type: 'button', class: 'btn' + (classe ? ' ' + classe : ''), onclick }, extra || {}), texto);
  }
  async function ocupado(btn, textoOcupado, fn) {
    const antes = btn.textContent;
    btn.disabled = true; btn.textContent = textoOcupado;
    try { return await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = antes; } }
  }

  // Aviso passageiro (um de cada vez)
  let avisoTimer = null;
  function avisar(texto, erro) {
    clearTimeout(avisoTimer);
    aviso.textContent = texto;
    aviso.className = 'toast' + (erro ? ' erro' : '');
    aviso.hidden = false;
    avisoTimer = setTimeout(() => { aviso.hidden = true; aviso.textContent = ''; }, erro ? 6000 : 4000);
  }

  // Janela (dialog nativo: foco preso e Esc fecha, menos na J1)
  function janela(tit, opcoes) {
    const fixa = opcoes && opcoes.fixa;
    const idT = novoId('jt');
    const voltar = document.activeElement;
    // se a atualização de 30 s redesenhar a tela com a janela aberta, o elemento de origem sai da página:
    // ao fechar, o foco vai para o equivalente redesenhado, achado pelo mesmo data-foco (CA-113)
    const chaveVoltar = voltar && voltar.getAttribute ? voltar.getAttribute('data-foco') : null;
    const d = h('dialog', { 'aria-labelledby': idT });
    d.addEventListener('cancel', e => { if (fixa) e.preventDefault(); });
    d.addEventListener('close', () => {
      d.remove();
      let alvo = voltar && voltar.isConnected ? voltar : null;
      if (!alvo && chaveVoltar) alvo = document.querySelector('[data-foco="' + CSS.escape(chaveVoltar) + '"]');
      if (alvo && alvo.focus) alvo.focus();
    });
    d.titulo = idT;
    d.trocar = function (t) {
      const h2 = h('h2', { id: idT, tabindex: '-1' }, t);
      const corpo = h('div');
      for (let i = 1; i < arguments.length; i++) anexar(corpo, arguments[i]);
      d.replaceChildren(h2, corpo);
      return corpo;
    };
    d.trocar(tit);
    document.body.append(d);
    d.showModal();
    return d;
  }

  // ---------------------------------------------------------------------
  // Datas
  // ---------------------------------------------------------------------
  const dt = v => { const d = new Date(v); return isNaN(d.getTime()) ? null : d; };
  const fData = v => { const d = dt(v); return d ? d.toLocaleDateString('pt-BR') : ''; };
  const fHora = v => { const d = dt(v); return d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''; };
  const fDM = v => { const d = dt(v); return d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : ''; };
  const fDH = v => fData(v) + ' ' + fHora(v);
  const hoje = () => { const d = new Date(); const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
  const commit7 = c => (c ? String(c).slice(0, 7) : '');

  // ---------------------------------------------------------------------
  // Mensagens (seção 6)
  // ---------------------------------------------------------------------
  function categoria(e) {
    if (!e) return 'outro';
    const st = e.status, c = String(e.code || ''), m = String(e.message || '');
    if (e instanceof TypeError || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m) || (st === 0 && !c)) return 'rede';
    if (st === 429 || c === 'over_request_rate_limit') return 'limite';
    if (c === '57014' || st === 504 || st === 408 || /timeout|timed out/i.test(m)) return 'tempo';
    if (st === 500 || st === 502 || st === 503 || /^PGRST00/.test(c)) return 'servico';
    return 'outro';
  }
  function msgCarga(oque, e) {
    switch (categoria(e)) {
      case 'rede': return 'Não foi possível carregar ' + oque + ': sem conexão com o servidor. Confira a sua internet e tente de novo.';
      case 'tempo': return 'Não foi possível carregar ' + oque + ': o servidor demorou para responder. Tente de novo em instantes.';
      case 'servico': return 'Não foi possível carregar ' + oque + ': o serviço está instável agora. Tente de novo em alguns minutos.';
      case 'limite': return 'Muitas consultas em pouco tempo. Aguarde alguns minutos e tente de novo.';
      default: return 'Não foi possível carregar ' + oque + '. Tente de novo; se continuar, avise um administrador do painel.';
    }
  }
  function msgGravar(acao, e) {
    switch (categoria(e)) {
      case 'rede': return 'Não foi possível ' + acao + ': sem conexão com o servidor. Confira a sua internet e tente de novo.';
      case 'tempo': return 'O servidor demorou e não confirmou se ' + acao + ' deu certo. Recarregue a lista para conferir antes de repetir.';
      case 'servico': return 'Não foi possível ' + acao + ': o serviço está instável agora. Tente de novo em alguns minutos.';
      case 'limite': return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
      default: return 'Não foi possível ' + acao + '. Tente de novo; se continuar, avise um administrador do painel.';
    }
  }
  function msgAuth(e, etapa) {
    const c = String((e && e.code) || ''), st = e && e.status;
    if (categoria(e) === 'rede' || (e && e.name === 'AuthRetryableFetchError' && !st)) return 'Sem conexão com o servidor. Confira a sua internet e tente de novo.';
    if (st === 429 || c === 'over_request_rate_limit') return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
    if (c === 'invalid_credentials') return 'E-mail ou senha incorretos.';
    if (c === 'user_banned') return 'Este login está bloqueado. Fale com um administrador do painel.';
    if (c === 'email_not_confirmed') return 'Este login ainda não foi confirmado. Fale com um administrador do painel.';
    if (etapa === 'codigo' || c === 'mfa_verification_failed' || c === 'mfa_challenge_expired')
      return 'Código incorreto ou vencido. Confira se o relógio do celular está certo e digite o código que aparece agora.';
    if (etapa === 'cadastro' || c === 'too_many_enrolled_mfa_factors') return 'Não foi possível começar o cadastro do autenticador. Aguarde alguns minutos e tente de novo.';
    return 'Não foi possível entrar agora. Tente de novo em instantes; se continuar, fale com um administrador do painel.';
  }

  const SIT = {
    aberto: ['Aberto', '○'], andamento: ['Em andamento', '◐'], aguardando: ['Aguardando', '⏸'],
    vigiar: ['Vigiar', '◉'], concluido: ['Concluído', '✓']
  };
  const SIT_ORDEM = ['aberto', 'andamento', 'aguardando', 'vigiar', 'concluido'];
  const rotSit = s => (SIT[s] ? SIT[s][0] : (s || ''));
  const rotPrio = p => (p ? 'P' + p : 'sem prioridade');

  const MOTIVO = {
    formato_invalido: 'o arquivo não está no formato esperado',
    commit_diferente: 'a cópia não corresponde ao commit enviado',
    campo_desconhecido: 'há uma coluna que o leitor não conhece',
    tipo_invalido: 'há um campo com tipo de valor errado',
    texto_longo: 'há um texto maior que o permitido',
    dado_sensivel: 'há texto com cara de e-mail ou de chave de acesso',
    prioridade_invalida: 'há uma prioridade fora de 1, 2 ou 3',
    id_invalido: 'há um identificador fora do formato (ex.: BL-12)',
    id_repetido: 'há um identificador repetido',
    valor_fora_da_lista: 'há grupo ou título vazio, ou situação fora da lista',
    criterio_invalido: 'os critérios de prioridade do topo não estão no formato esperado',
    repositorio_publico_com_item_de_seguranca: 'o repositório é público e o arquivo tem item de segurança',
    conteudo_recusado: 'o conteúdo do arquivo não foi aceito',
    token_repetido: 'a mesma autorização foi usada duas vezes',
    erro_interno: 'o servidor não conseguiu gravar; tente o reenvio manual'
  };
  function fraseMotivo(m) {
    if (!m) return 'motivo não informado';
    const r = /^([a-z_]{1,60})(?: (item|passo) ([0-9]{1,6}))?$/.exec(String(m));
    if (!r) return 'motivo não reconhecido';
    const base = MOTIVO[r[1]] || ('motivo não reconhecido (' + r[1] + ')');
    return r[2] ? base + ', no ' + r[3] + 'º ' + r[2] + ' do arquivo' : base;
  }

  // ---------------------------------------------------------------------
  // Chamadas ao banco (schema time_agentes_api)
  // ---------------------------------------------------------------------
  const ERRO_SESSAO = { sessao: true };
  function eSessao(r) {
    const e = r.error || {};
    return r.status === 401 || e.code === 'PGRST301' || e.code === 'PGRST303' || /JWT/i.test(String(e.message || ''));
  }
  // Leitura: renova a sessão e repete uma vez. Gravação: nunca repete sozinha.
  async function rpc(nome, args, gravacao) {
    let r = await sb.rpc(nome, args || {});
    if (r.error && eSessao(r)) {
      const rf = await sb.auth.refreshSession();
      if (rf.error || !rf.data || !rf.data.session) { sessaoTerminou(); throw ERRO_SESSAO; }
      if (gravacao) throw { status: 0, code: 'renovada', message: '' };
      r = await sb.rpc(nome, args || {});
      if (r.error && eSessao(r)) { sessaoTerminou(); throw ERRO_SESSAO; }
    }
    if (r.error) {
      const e = { status: r.status, code: r.error.code || '', message: r.error.message || '' };
      console.warn('[ta-gestao]', nome, e.code || e.status); // só o código, nunca dados
      throw e;
    }
    return r.data;
  }
  const negado = d => !!(d && d.erro === 'acesso_negado');

  // ---------------------------------------------------------------------
  // Sessão
  // ---------------------------------------------------------------------
  sb.auth.onAuthStateChange(ev => {
    if (ev === 'SIGNED_OUT' && S.logado && !S.saindo) sessaoTerminou();
  });
  let j1 = null;
  function sessaoTerminou(texto) {
    ARM.limpar();
    USO.comSessao = false;
    if (j1 || S.saindo) return;
    S.logado = false;
    pararAuto();
    j1 = janela('A sua sessão terminou', { fixa: true });
    const b = botao('Entrar de novo', 'p', () => { S.saindo = true; location.replace(BASE + '#sessao-terminou'); location.reload(); });
    j1.trocar('A sua sessão terminou', h('p', null, texto || 'Entre de novo para continuar.'), h('div', { class: 'botoes' }, b));
    b.focus();
  }
  async function sair() {
    S.saindo = true;
    USO.comSessao = false;
    pararAuto();
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* sem internet: recarrega do mesmo jeito */ }
    ARM.limpar(); // sem internet, o signOut não apaga: apaga aqui de todo jeito
    location.replace(BASE);
  }
  async function encerrarSemRecarregar() {
    USO.comSessao = false;
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* segue */ }
    ARM.limpar();
    S.user = null; S.logado = false; S.cadastrado = null;
  }
  // signOut({ scope: 'local' }) no supabase-js 2.120: apaga a sessão do armazenamento e chama
  // POST /auth/v1/logout?scope=local com o token desta sessão, que o servidor revoga (só esta
  // sessão; outras entradas da mesma pessoa, em outro aparelho, continuam). Sem internet, a
  // revogação não acontece, mas a aba fica limpa do mesmo jeito.
  async function encerrarPorInatividade() {
    if (USO.encerrando) return;
    USO.encerrando = true;
    S.logado = false; // o SIGNED_OUT do signOut não abre a janela genérica
    pararAuto(); // nenhuma atualização do Fluxo já agendada chega ao servidor depois do signOut
    try {
      await encerrarSemRecarregar();
      sessaoTerminou('Por inatividade, a sua sessão foi encerrada. Entre de novo para continuar.');
    } finally { USO.encerrando = false; }
  }
  async function voltouPeloHistorico() {
    if (!USO.comSessao && !ARM.temSessao()) return;
    pararAuto(); // a página voltou do cache com o ciclo do Fluxo armado
    S.logado = false;
    await encerrarSemRecarregar();
    if (j1) { j1.close(); j1 = null; }
    S.rotaPedida = '';
    telaEntrada({ sessaoTerminou: true });
  }
  // a partir daqui a página guarda uma sessão: o relógio de inatividade começa a contar
  function comecarRelogio() { USO.comSessao = true; marcarUso(); }
  // Depois do F5: a sessão guardada na aba passa pela mesma decisão de depois da senha,
  // conferida no servidor (listFactors consulta o login). Só aal2 entra direto no painel.
  async function retomarSessao() {
    const col = telaSimples('Carregando');
    col.append(carregando('Conferindo a sua sessão...'));
    let s;
    try { s = await sb.auth.getSession(); } catch (e) { s = { error: e }; }
    const sessao = s && s.data && s.data.session;
    if (!sessao) { await encerrarSemRecarregar(); return telaEntrada({ sessaoTerminou: true }); }
    S.user = sessao.user || null;
    if (!USO.comSessao) {
      // depois do F5, o relógio continua de onde parou; sem horário guardado, vale como vencido
      USO.comSessao = true;
      USO.ultimo = usoGuardado();
      if (inativo()) { telaEntrada(); return encerrarPorInatividade(); }
    }
    await decidirFator(S.user && S.user.email, true);
  }
  function telaSemConexao() {
    const col = telaSimples('Sem conexão');
    const tentar = botao('Tentar de novo', 'p', retomarSessao);
    anexar(col, [h('div', { class: 'vazio', role: 'alert' },
      h('p', null, 'Não foi possível conferir a sua sessão: sem conexão com o servidor. Confira a sua internet e tente de novo.'), tentar),
    h('div', { class: 'botoes' }, botao('Sair', 'discreto', sair))]);
    tentar.focus();
  }
  const semConexao = e => categoria(e) === 'rede' || !!(e && e.name === 'AuthRetryableFetchError' && !e.status);

  // ---------------------------------------------------------------------
  // T1. Entrada
  // ---------------------------------------------------------------------
  function campoTexto(rot, attrs, ajuda, tag) {
    const id = novoId('c'), idE = id + '-e', idA = ajuda ? id + '-a' : null;
    const input = h(tag || 'input', Object.assign({ id, 'aria-describedby': [idA, idE].filter(Boolean).join(' ') }, attrs));
    const err = h('div', { class: 'erro-t', id: idE });
    const wrap = h('div', { class: 'campo' }, h('label', { for: id }, rot), input, ajuda ? h('div', { class: 'ajuda', id: idA }, ajuda) : null, err);
    wrap.input = input;
    wrap.erro = t => { err.textContent = t ? '⚠ ' + t : ''; wrap.classList.toggle('erro', !!t); input.setAttribute('aria-invalid', t ? 'true' : 'false'); };
    return wrap;
  }

  function telaEntrada(op) {
    op = op || {};
    const col = telaSimples('Entrar', false, h('ul', { class: 'ajuda-entrada' },
      h('li', null, h('span', { 'aria-hidden': 'true' }, '🔒'), h('span', null, 'Por segurança, a sessão fica só nesta aba e termina depois de 30 minutos sem uso. Ao fechar a aba, você entra de novo.')),
      h('li', null, h('span', { 'aria-hidden': 'true' }, '?'), h('span', null, 'Esqueceu a senha ou perdeu o celular com o autenticador? Fale com um administrador do painel. Este painel não envia e-mail.'))));
    const cEmail = campoTexto('E-mail', { type: 'email', autocomplete: 'username', value: op.email || '' });
    const cSenha = campoTexto('Senha', { type: 'password', autocomplete: 'current-password' });
    const inpSenha = cSenha.input;
    const mostrar = h('button', { type: 'button', class: 'btn discreto', 'aria-pressed': 'false', 'aria-label': 'Mostrar a senha' }, 'Mostrar');
    mostrar.addEventListener('click', () => {
      const ver = inpSenha.type === 'password';
      inpSenha.type = ver ? 'text' : 'password';
      mostrar.setAttribute('aria-pressed', String(ver));
      mostrar.textContent = ver ? 'Ocultar' : 'Mostrar';
    });
    const caixaSenha = h('div', { class: 'senha' });
    cSenha.insertBefore(caixaSenha, inpSenha);
    caixaSenha.append(inpSenha, mostrar);
    const msg = h('div', { class: 'msg-caixa', role: 'alert' });
    const btn = h('button', { type: 'submit', class: 'btn p largo' }, 'Entrar');
    const form = h('form', { novalidate: true }, cEmail, cSenha, msg, btn);
    const faixaSessao = op.sessaoTerminou
      ? h('div', { class: 'faixa', role: 'status' }, h('span', { class: 'ic', 'aria-hidden': 'true' }, '⏱'),
        h('div', null, h('p', null, h('strong', null, 'A sua sessão terminou')),
          h('p', null, 'Entre de novo para continuar.')))
      : null;
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (faixaSessao) faixaSessao.remove();
      msg.textContent = '';
      const email = cEmail.input.value.trim(), senha = inpSenha.value;
      cEmail.erro(email ? '' : 'Informe o e-mail.');
      cSenha.erro(senha ? '' : 'Informe a senha.');
      if (!email) { cEmail.input.focus(); return; }
      if (!senha) { inpSenha.focus(); return; }
      cEmail.input.disabled = inpSenha.disabled = true;
      await ocupado(btn, 'Entrando...', async () => {
        let r;
        ARM.naAba();
        try { r = await sb.auth.signInWithPassword({ email, password: senha }); } catch (e) { r = { error: e }; }
        if (r.error) {
          console.warn('[ta-gestao] entrada', r.error.code || r.error.status);
          cEmail.input.disabled = inpSenha.disabled = false;
          inpSenha.value = '';
          msg.textContent = msgAuth(r.error);
          inpSenha.focus();
          return;
        }
        S.user = r.data.user;
        comecarRelogio();
        await decidirFator(email);
      });
    });
    anexar(col, [faixaSessao, h('h2', null, 'Entrar'),
      h('p', { class: 'muted' }, 'Use o e-mail e a senha do seu login. Em seguida, vamos pedir o código do autenticador.'), form]);
    if (op.erro) msg.textContent = op.erro;
    (op.email ? inpSenha : cEmail.input).focus();
  }

  // Decisão depois da senha (2.3). restaurada: sessão que veio da aba depois do F5.
  async function decidirFator(email, restaurada) {
    let r;
    try { r = await sb.auth.mfa.listFactors(); } catch (e) { r = { error: e }; }
    if (r.error || !r.data) {
      if (restaurada && semConexao(r.error)) return telaSemConexao();
      await encerrarSemRecarregar();
      return restaurada ? telaEntrada({ sessaoTerminou: true }) : telaEntrada({ email, erro: msgAuth(r.error) });
    }
    const todos = r.data.all || [];
    const verificados = todos.filter(f => f.status === 'verified');
    const totpVer = verificados.filter(f => f.factor_type === 'totp');
    if (verificados.length === 0) return telaCadastro();
    if (verificados.length === 1 && totpVer.length === 1) {
      // o banco recusa aal1 de todo jeito; aqui é para não mostrar o painel sem o código
      if (restaurada && (await nivelDaSessao()) === 'aal2') return carregarInicio();
      return telaCodigo(totpVer[0], email);
    }
    return telaBloqueio();
  }
  async function nivelDaSessao() {
    try { const a = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); return (a && a.data && a.data.currentLevel) || null; } catch (e) { return null; }
  }

  // Campo de código: um só, 6 números, aceita colar "123 456"
  function campoCodigo(rot, aoCompletar) {
    const c = campoTexto(rot, { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', class: 'codigo', pattern: '[0-9]*' });
    const inp = c.input;
    inp.addEventListener('paste', ev => {
      const t = (ev.clipboardData && ev.clipboardData.getData('text')) || '';
      ev.preventDefault();
      inp.value = t.replace(/\D/g, '').slice(0, 6);
      inp.dispatchEvent(new Event('input'));
    });
    inp.addEventListener('input', () => {
      const limpo = inp.value.replace(/\D/g, '').slice(0, 6);
      if (limpo !== inp.value) inp.value = limpo;
      if (limpo.length === 6) aoCompletar();
    });
    return c;
  }

  // ---------------------------------------------------------------------
  // T2. Código do autenticador
  // ---------------------------------------------------------------------
  function telaCodigo(fator, email) {
    const col = telaSimples('Código do autenticador');
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const btn = h('button', { type: 'submit', class: 'btn p' }, 'Confirmar');
    let enviando = false;
    const enviar = async () => {
      const code = cCod.input.value;
      if (enviando) return;
      if (!/^[0-9]{6}$/.test(code)) { cCod.erro('Digite os 6 números do código.'); cCod.input.focus(); return; }
      cCod.erro('');
      enviando = true; msg.textContent = '';
      await ocupado(btn, 'Conferindo...', async () => {
        let r;
        try { r = await sb.auth.mfa.challengeAndVerify({ factorId: fator.id, code }); } catch (e) { r = { error: e }; }
        if (r.error) {
          console.warn('[ta-gestao] codigo', r.error.code || r.error.status);
          msg.textContent = msgAuth(r.error, 'codigo');
          cCod.input.value = ''; cCod.input.focus();
          return;
        }
        await aposSegundoFator();
      });
      enviando = false;
    };
    const cCod = campoCodigo('Código', enviar);
    const form = h('form', { novalidate: true }, cCod, btn, msg);
    form.addEventListener('submit', ev => { ev.preventDefault(); enviar(); });
    anexar(col, [h('h2', null, 'Código do autenticador'),
      h('p', null, 'Abra o aplicativo autenticador no celular e digite o código de 6 números que aparece para o Time de agentes.'),
      form,
      botao('Voltar', 'discreto', async () => { await encerrarSemRecarregar(); telaEntrada({ email }); })]);
    cCod.input.focus();
  }

  async function aposSegundoFator() {
    try {
      const s = await sb.auth.getSession();
      if (s.data && s.data.session) S.user = s.data.session.user;
    } catch (e) { /* segue */ }
    await carregarInicio();
  }

  // ---------------------------------------------------------------------
  // T3. Cadastro do autenticador (sem prazo de ativação: decisão de 15/12/2026)
  // ---------------------------------------------------------------------
  function nomeAutenticador(d, comSegundos) {
    const z = n => String(n).padStart(2, '0');
    return 'Painel ' + z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) + (comSegundos ? ':' + z(d.getSeconds()) : '');
  }
  async function telaCadastro() {
    const col = telaSimples('Cadastrar o autenticador', true);
    const area = h('div', null, carregando('Preparando o QR code...'));
    const cancelar = botao('Cancelar o cadastro', 'discreto', async () => {
      if (fatorId) { try { await sb.auth.mfa.unenroll({ factorId: fatorId }); } catch (e) { /* segue */ } }
      await encerrarSemRecarregar();
      telaEntrada({ email: S.user && S.user.email });
    });
    anexar(col, [h('h2', null, 'Cadastrar o autenticador'),
      faixa('info', 'ℹ', 'Faça este cadastro com um administrador do painel ao seu lado. Depois de cadastrar, mostre a ele o nome do autenticador: ele confere e ativa o seu acesso.'),
      area, cancelar]);
    let fatorId = null;

    // desfaz TOTP não verificado que tenha sobrado de tentativa anterior
    try {
      const lf = await sb.auth.mfa.listFactors();
      const sobras = ((lf.data && lf.data.all) || []).filter(f => f.factor_type === 'totp' && f.status !== 'verified');
      for (const f of sobras) await sb.auth.mfa.unenroll({ factorId: f.id });
    } catch (e) { /* o enroll abaixo mostra o erro, se houver */ }

    const criado = new Date();
    let nome = nomeAutenticador(criado, false);
    let r;
    try { r = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: nome, issuer: 'Time de agentes Realbem' }); } catch (e) { r = { error: e }; }
    if (r.error && /name|conflict|exist/i.test(String(r.error.code || '') + ' ' + String(r.error.message || ''))) {
      nome = nomeAutenticador(criado, true);
      try { r = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: nome, issuer: 'Time de agentes Realbem' }); } catch (e) { r = { error: e }; }
    }
    if (r.error || !r.data || !r.data.totp) {
      console.warn('[ta-gestao] cadastro', r.error && (r.error.code || r.error.status));
      area.replaceChildren(h('div', { class: 'msg-erro', role: 'alert' }, msgAuth(r.error, 'cadastro')),
        botao('Tentar de novo', '', () => telaCadastro()));
      return;
    }
    fatorId = r.data.id;
    const totp = r.data.totp;
    const qr = String(totp.qr_code || '');
    const img = /^data:image\//.test(qr) ? h('img', { class: 'qr', alt: 'QR code para cadastrar o autenticador', width: '216', height: '216' }) : null;
    if (img) img.src = qr;
    const chave = String(totp.secret || '');
    const chaveAgrupada = chave.replace(/(.{4})/g, '$1 ').trim();
    const uri = String(totp.uri || '');
    const abrirApp = /^otpauth:\/\/totp\//.test(uri) ? h('a', { class: 'btn so-cel', href: uri }, 'Abrir no aplicativo autenticador') : null;
    const copiar = botao('Copiar a chave', '', async () => {
      try { await navigator.clipboard.writeText(chave); avisar('Chave copiada.'); }
      catch (e) { avisar('Não foi possível copiar. Selecione a chave e copie à mão.', true); }
    });
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const btn = h('button', { type: 'submit', class: 'btn p' }, 'Confirmar o cadastro');
    let enviando = false;
    const enviar = async () => {
      const code = cCod.input.value;
      if (enviando) return;
      if (!/^[0-9]{6}$/.test(code)) { cCod.erro('Digite os 6 números do código.'); cCod.input.focus(); return; }
      cCod.erro(''); enviando = true; msg.textContent = '';
      await ocupado(btn, 'Conferindo...', async () => {
        let v;
        try { v = await sb.auth.mfa.challengeAndVerify({ factorId: fatorId, code }); } catch (e) { v = { error: e }; }
        if (v.error) {
          console.warn('[ta-gestao] cadastro-codigo', v.error.code || v.error.status);
          msg.textContent = msgAuth(v.error, 'codigo');
          cCod.input.value = ''; cCod.input.focus();
          return;
        }
        S.cadastrado = { nome, em: criado };
        await aposSegundoFator();
      });
      enviando = false;
    };
    const cCod = campoCodigo('Código', enviar);
    const form = h('form', { novalidate: true }, cCod, btn, msg);
    form.addEventListener('submit', ev => { ev.preventDefault(); enviar(); });
    (area.replaceChildren(), anexar(area, [
      h('h3', null, '1. Leia o QR code com o aplicativo'),
      img,
      h('p', null, 'Não consegue ler o QR code? Digite esta chave no aplicativo:'),
      abrirApp,
      h('p', { class: 'chave' }, chaveAgrupada),
      copiar,
      h('h3', null, '2. Digite o código que o aplicativo mostrar'),
      form]));
    cCod.input.focus();
  }

  // ---------------------------------------------------------------------
  // T4. Acesso não liberado
  // ---------------------------------------------------------------------
  function telaAtivacaoPendente() {
    ARM.soMemoria(); // acesso negado: a sessão não sobrevive ao F5
    const col = telaSimples('Autenticador cadastrado', true);
    const c = S.cadastrado;
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const btn = botao('Já fui ativado, entrar no painel', 'p', () => ocupado(btn, 'Conferindo...', async () => {
      msg.textContent = '';
      const r = await conferirAcesso();
      if (r === 'negado') msg.textContent = 'O acesso ainda não foi ativado. Confira com o administrador e clique de novo.';
      else if (r && r.erro) msg.textContent = r.erro;
    }));
    anexar(col, [h('h2', null, h('span', { 'aria-hidden': 'true' }, '✓ '), 'Autenticador cadastrado'),
      h('p', null, 'Agora um administrador do painel precisa ativar o seu acesso. Mostre a ele esta tela.'),
      h('dl', { class: 'destaque-box' },
        h('dt', null, 'Nome do autenticador'), h('dd', null, c.nome),
        h('dt', null, 'Cadastrado às'), h('dd', null, fHora(c.em))),
      h('p', null, 'Depois que o administrador ativar, clique no botão abaixo.'),
      h('div', { class: 'botoes' }, btn, botao('Sair', 'discreto', sair)), msg]);
    btn.focus();
  }

  function telaNaoLiberado() {
    ARM.soMemoria(); // acesso negado (na entrada ou no meio do uso): a sessão não sobrevive ao F5
    const col = telaSimples('Acesso não liberado', true);
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const btn = botao('Conferir de novo', '', () => ocupado(btn, 'Conferindo...', async () => {
      msg.textContent = '';
      const r = await conferirAcesso();
      if (r === 'negado') msg.textContent = 'O acesso ainda não está liberado. Fale com um administrador do painel.';
      else if (r && r.erro) msg.textContent = r.erro;
    }));
    const apagar = botao('Apagar o autenticador e cadastrar outro', 'perigo', () => {
      const d = janela('Apagar o autenticador?');
      const ok = botao('Apagar e cadastrar outro', 'perigo', () => ocupado(ok, 'Apagando...', async () => {
        ARM.soMemoria();
        try {
          const lf = await sb.auth.mfa.listFactors();
          for (const f of ((lf.data && lf.data.all) || []).filter(x => x.factor_type === 'totp')) {
            const u = await sb.auth.mfa.unenroll({ factorId: f.id });
            if (u.error) throw u.error;
          }
        } catch (e) {
          console.warn('[ta-gestao] apagar-proprio', e && (e.code || e.status));
          avisar('Não foi possível apagar o autenticador. Tente de novo; se continuar, fale com um administrador do painel.', true);
          return;
        }
        d.close();
        telaCadastro();
      }));
      d.trocar('Apagar o autenticador?',
        h('p', null, 'O aplicativo deixa de funcionar para este painel. Você vai cadastrar um novo agora e o administrador precisa ativá-lo.'),
        h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => d.close())));
    });
    anexar(col, [h('h2', null, h('span', { 'aria-hidden': 'true' }, '🔒 '), 'O seu acesso ao painel não está liberado'),
      h('p', null, 'O login e o código estão certos, mas este login não tem acesso ao painel agora. Isso acontece quando o acesso ainda não foi ativado, foi desativado, ou quando o autenticador mudou depois da ativação.'),
      h('p', null, 'Fale com um administrador do painel.'),
      btn, msg,
      h('details', { class: 'criterios' }, h('summary', null, 'Precisa cadastrar o autenticador de novo?'),
        h('p', null, 'Só faça isto com um administrador do painel ao seu lado: ele precisa ativar o novo autenticador.'), apagar),
      h('div', { class: 'botoes' }, botao('Sair', 'discreto', sair))]);
    btn.focus();
  }

  function telaBloqueio() {
    ARM.soMemoria();
    const col = telaSimples('Acesso bloqueado');
    const b = botao('Sair', '', sair);
    anexar(col, [h('h2', null, h('span', { 'aria-hidden': 'true' }, '🔒 '), 'Acesso bloqueado por segurança'),
      h('p', null, 'Este login tem mais de um autenticador cadastrado. Para proteger o painel, o acesso fica bloqueado até um administrador conferir. Fale com um administrador do painel.'), b]);
    b.focus();
  }

  // Chama meus_projetos(): 'negado', {erro: texto} ou entra no painel.
  async function conferirAcesso() {
    let d;
    try { d = await rpc('meus_projetos'); } catch (e) { if (e === ERRO_SESSAO) return null; return { erro: msgCarga('os seus projetos', e) }; }
    if (negado(d)) return 'negado';
    entrarNoPainel(d);
    return 'ok';
  }

  async function carregarInicio() {
    const col = telaSimples('Carregando');
    col.append(carregando('Carregando os seus projetos...'));
    let d;
    try { d = await rpc('meus_projetos'); } catch (e) {
      if (e === ERRO_SESSAO) return;
      col.replaceChildren(erroCarga('os seus projetos', e, carregarInicio), botao('Sair', 'discreto', sair));
      return;
    }
    if (negado(d)) return S.cadastrado ? telaAtivacaoPendente() : telaNaoLiberado();
    entrarNoPainel(d);
  }

  function entrarNoPainel(d) {
    S.meus = d; S.meusFresco = true; S.admin = !!d.admin_painel; S.logado = true;
    const pedida = S.rotaPedida; S.rotaPedida = '';
    if (pedida && /^#\/(projeto\/|admin\/|fluxo$|registro$)/.test(pedida)) return ir(pedida);
    // a visão geral abre sempre, mesmo com um projeto só (adendo v2, 3.6)
    ir('#/');
  }

  // ---------------------------------------------------------------------
  // Rotas (só no #; sem identificador de item)
  // ---------------------------------------------------------------------
  function ir(hash) { if (location.hash === hash) rotear(); else location.hash = hash; }
  window.addEventListener('hashchange', () => { if (S.logado) rotear(); });
  function rotear() {
    S.navTok++;
    // sair do Fluxo para a atualização automática
    pararAuto(); S.fluxoUI = null;
    const eraVG = S.emVG; S.emVG = false;
    const r = location.hash.replace(/^#/, '') || '/';
    let m;
    if (r === '/') return telaVisaoGeral(null, eraVG);
    // Fluxo e Registro só existem para quem vê a atividade; para os outros, a visão geral, sem mensagem
    if ((m = /^\/(fluxo|registro)$/.exec(r))) return VISOES().indexOf(m[1]) >= 0 ? telaVisaoGeral(m[1], eraVG) : ir('#/');
    if ((m = /^\/projeto\/([a-z0-9][a-z0-9-]{1,39})(?:\/(passos|diario))?$/.exec(r))) return telaBacklog(m[1], m[2] || 'itens');
    if ((m = /^\/admin\/(projetos|membros|acessos)$/.exec(r))) return telaAdmin(m[1]);
    ir('#/');
  }

  // 6.3: acesso negado no meio do uso
  async function tratarNegado(onde) {
    const tok = S.navTok;
    let d;
    try { d = await rpc('meus_projetos'); } catch (e) {
      if (e === ERRO_SESSAO) return;
      return pagina(onde === 'admin' ? 'admin' : 'projetos', 'Sem acesso', erroCarga('os seus projetos', e, rotear));
    }
    if (tok !== S.navTok) return;
    if (negado(d)) { S.logado = false; S.cadastrado = null; return telaNaoLiberado(); }
    S.meus = d; S.admin = !!d.admin_painel;
    const ver = h('a', { href: '#/' }, 'Ver os seus projetos');
    if (onde === 'admin') return pagina('admin', 'Administração', h('h1', null, 'Administração'), vazio('Esta área é só para administradores do painel.', ver));
    pagina('projetos', 'Sem acesso', vazio('Você não tem acesso a este projeto agora. Se precisar, fale com um administrador do painel.', ver));
  }

  // ---------------------------------------------------------------------
  // Cópia e alertas (6.5)
  // ---------------------------------------------------------------------
  function linhaCopia(c) {
    const u = c && c.ultima_copia;
    if (!u || !u.em) return 'Ainda sem cópia';
    const n = c.dias_desde_ultima_copia;
    if (n === 0) return 'Cópia de hoje, ' + fHora(u.em);
    if (n === 1) return 'Cópia de ontem';
    return 'Cópia de ' + fData(u.em) + (typeof n === 'number' ? ' (há ' + n + ' dias)' : '');
  }
  const alertas = c => (c && Array.isArray(c.alertas) ? c.alertas : []);
  const parado = c => {
    const a = alertas(c);
    return typeof (c && c.dias_desde_ultima_copia) === 'number' && c.dias_desde_ultima_copia >= LIMITE_DIAS_PARADO
      && a.indexOf('ultima_copia_recusada') < 0 && a.indexOf('sem_copia') < 0 && a.indexOf('itens_sumidos') < 0;
  };
  function linhasAlertaCartao(c) {
    const a = alertas(c), out = [];
    const linha = t => h('div', { class: 'linha-alerta' }, h('span', { 'aria-hidden': 'true' }, '⚠'), t);
    if (a.indexOf('ultima_copia_recusada') >= 0) out.push(linha('Última cópia recusada'));
    if (a.indexOf('itens_sumidos') >= 0) out.push(linha('Itens que sumiram do arquivo'));
    if (parado(c)) out.push(linha('Arquivo sem mudança há ' + c.dias_desde_ultima_copia + ' dias'));
    return out;
  }

  function faixaAlertaAutenticador() {
    const a = S.admin && S.meus && S.meus.alerta_autenticador;
    if (!a) return null;
    const n = Number(a.membros_suspensos) || 0, r = Number(a.recusas_7_dias) || 0;
    const at = Number(a.ativacoes_7_dias) || 0, rs = Number(a.resets_autenticador_7_dias) || 0;
    if (!n && !r && !at && !rs) return null;
    let t = '';
    if (n) t += n + (n === 1 ? ' membro suspenso' : ' membros suspensos') + ' porque o autenticador mudou. ';
    if (r) t += r + (r === 1 ? ' recusa' : ' recusas') + ' por autenticador diferente nos últimos 7 dias' + (a.ultima_recusa_em ? ', a última em ' + fDH(a.ultima_recusa_em) : '') + '. ';
    if (n || r) t += 'Se não foi a própria pessoa que trocou de celular, trate como tentativa de acesso indevido. ';
    const mov = [];
    if (at) mov.push(at + (at === 1 ? ' ativação de membro' : ' ativações de membro'));
    if (rs) mov.push(rs + (rs === 1 ? ' autenticador apagado' : ' autenticadores apagados'));
    if (mov.length) t += 'Nos últimos 7 dias: ' + mov.join(' e ') + '. Se não reconhecer alguma, confira o registro de acessos.';
    const acao = (n || r) ? h('a', { href: '#/admin/membros' }, 'Ver os membros') : h('a', { href: '#/admin/acessos' }, 'Ver o registro de acessos');
    return faixa((n || r) ? 'atencao' : 'info', (n || r) ? '⚠' : 'ℹ', t.trim(), acao);
  }

  // ---------------------------------------------------------------------
  // Visão geral (adendo v2, seção 3): substitui a T5 "Projetos"
  // ---------------------------------------------------------------------
  // Vistas da página inicial (adendo v3, 3.2). A barra de abas só aparece com duas ou mais.
  // Backlog: quem tem projeto, o administrador, ou quem não tem mais nada para ver (estado vazio da v2).
  // Fluxo e Registro: quem tem ve_atividade (o administrador também). Quem decide é o banco;
  // esconder aqui é conforto.
  const veAtividade = () => !!(S.meus && (S.meus.ve_atividade === true || S.meus.admin_painel === true));
  function VISOES() {
    const ps = S.meus && Array.isArray(S.meus.projetos) ? S.meus.projetos : [];
    const v = [];
    if (S.admin || ps.length || !veAtividade()) v.push('backlog');
    if (veAtividade()) v.push('fluxo', 'registro');
    return v;
  }
  const fmtN = n => Number(n).toLocaleString('pt-BR');
  const temNumeros = p => !!(p && p.numeros && typeof p.numeros === 'object');
  const diaLocal = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  function dataCurta(v) {
    const d = dt(v);
    if (!d) return '';
    const dias = Math.round((diaLocal(new Date()) - diaLocal(d)) / 86400000);
    if (dias === 0) return 'hoje, ' + fHora(v);
    if (dias === 1) return 'ontem, ' + fHora(v);
    return fData(v);
  }
  const comAlerta = p => alertas(p.copia).length > 0 || parado(p.copia);

  // um cartão de número: dt = rótulo, dd = valor, segundo dd = complemento
  function cartaoNumero(rotulo, valor, compl, opcoes) {
    const o = opcoes || {};
    return h('div', { class: 'num' },
      h('dt', null, rotulo),
      h('dd', { class: 'valor' + (o.texto ? ' valor-texto' : '') }, valor === null || valor === undefined ? vazioTraco() : valor),
      compl ? h('dd', { class: 'compl' + (o.tipo ? ' ' + o.tipo : '') }, o.ic ? h('span', { 'aria-hidden': 'true' }, o.ic + ' ') : null, compl) : null);
  }

  function fileiraNumeros(ps) {
    const n = ps.length;
    const comN = ps.filter(temNumeros);
    const semCopia = n - comN.length;
    const soma = k => comN.reduce((t, p) => t + (Number(p.numeros[k]) || 0), 0);
    const nenhum = comN.length === 0;
    const k = ps.filter(comAlerta).length;
    const desde = new Date(Date.now() - 30 * 86400000);
    const complAbertos = nenhum ? 'Aparece quando chegar a primeira cópia'
      : (semCopia ? 'Em ' + comN.length + ' de ' + n + ' projetos; ' + semCopia + ' ainda sem cópia' : 'Aberto, em andamento ou aguardando');
    const val = key => (nenhum ? null : fmtN(soma(key)));
    const complN = t => (nenhum ? 'Aparece quando chegar a primeira cópia' : t);
    // última cópia: a mais recente e a mais antiga
    const copias = ps.filter(p => p.copia && p.copia.ultima_copia && dt(p.copia.ultima_copia.em))
      .map(p => ({ p, em: p.copia.ultima_copia.em, t: dt(p.copia.ultima_copia.em).getTime() }));
    copias.sort((a, b) => b.t - a.t);
    const nuncaCopia = n - copias.length;
    let complCopia = null;
    if (nuncaCopia) complCopia = nuncaCopia + (nuncaCopia === 1 ? ' projeto ainda sem cópia' : ' projetos ainda sem cópia');
    else if (copias.length > 1) { const v = copias[copias.length - 1]; complCopia = 'A mais antiga: ' + dataCurta(v.em) + ', ' + v.p.nome; }
    return h('dl', { class: 'fileira' },
      cartaoNumero('Projetos', fmtN(n), k ? k + ' com alerta na cópia' : 'Cópias sem alerta', { tipo: k ? 'c-warn' : 'c-ok', ic: k ? '⚠' : '✓' }),
      cartaoNumero('Itens em aberto', val('abertos'), complAbertos),
      cartaoNumero('Prioridade 1', val('prioridade_1'), complN('Em aberto')),
      cartaoNumero('Em andamento', val('andamento'), complN('Dos itens em aberto')),
      cartaoNumero('Concluídos em 30 dias', val('concluidos_30_dias'), complN('Desde ' + fData(desde))),
      cartaoNumero('Última cópia', copias.length ? dataCurta(copias[0].em) : null, complCopia, { texto: true }));
  }

  function numerosProjeto(p) {
    if (!temNumeros(p)) return h('p', { class: 'small muted' }, 'Os números aparecem quando chegar a primeira cópia.');
    const v = k => (p.numeros[k] === null || p.numeros[k] === undefined ? null : fmtN(p.numeros[k]));
    const curto = (vis, leitor) => [h('span', { 'aria-hidden': 'true' }, vis), h('span', { class: 'sr' }, leitor)];
    return h('dl', { class: 'num-proj' },
      h('div', null, h('dt', null, 'Em aberto'), h('dd', null, valorOuTraco(v('abertos')))),
      h('div', null, h('dt', null, curto('P1', 'Prioridade 1')), h('dd', null, valorOuTraco(v('prioridade_1')))),
      h('div', null, h('dt', null, 'Em andamento'), h('dd', null, valorOuTraco(v('andamento')))),
      h('div', null, h('dt', null, curto('Concluídos 30 d', 'Concluídos em 30 dias')), h('dd', null, valorOuTraco(v('concluidos_30_dias')))));
  }
  const valorOuTraco = v => (v === null ? vazioTraco() : v);

  function cartaoProjeto(p) {
    return h('a', { class: 'cartao link cartao-proj', href: '#/projeto/' + p.id },
      h('span', { class: 'titulo', title: p.nome }, p.nome),
      h('div', { class: 'mono small muted' }, p.id),
      (p.vitrine_publica || p.ve_seguranca) ? h('div', { class: 'selos' },
        p.vitrine_publica ? h('span', { class: 'selo' }, h('span', { 'aria-hidden': 'true' }, '🌐'), 'Vitrine pública') : null,
        p.ve_seguranca ? h('span', { class: 'selo seg' }, h('span', { 'aria-hidden': 'true' }, '🔒'), 'Você vê itens de segurança') : null) : null,
      numerosProjeto(p),
      h('div', { class: 'small' }, linhaCopia(p.copia)),
      linhasAlertaCartao(p.copia),
      h('span', { class: 'abrir', 'aria-hidden': 'true' }, 'Abrir o backlog →'));
  }

  const NOME_VISTA = { backlog: 'Backlog', fluxo: 'Fluxo', registro: 'Registro' };
  const APOIO_VISTA = {
    fluxo: 'Uso dos agentes do plugin nas máquinas com o envio ligado.',
    registro: 'Cada execução de agente, da mais recente para a mais antiga. O detalhe fica guardado por 90 dias.'
  };
  const hashVista = k => (k === 'backlog' ? '#/' : '#/' + k);
  // a marca ⚠ é só visual; o nome lido vem do aria-label "Fluxo, com alerta"
  function rotuloAbaVista(k) {
    if (k === 'fluxo' && S.meus && S.meus.atividade_alerta === true)
      return ['Fluxo', h('span', { 'aria-hidden': 'true', class: 'marca-alerta' }, ' ⚠')];
    return NOME_VISTA[k];
  }
  // marca de alerta na aba Fluxo (3.2): acende pelos mesmos casos dos alertas de envio
  function marcarAlertaFluxo(ligado) {
    if (!S.meus) return;
    S.meus.atividade_alerta = !!ligado;
    const aba = document.getElementById('vg-fluxo');
    if (aba) {
      aba.replaceChildren(); anexar(aba, rotuloAbaVista('fluxo'));
      if (ligado) aba.setAttribute('aria-label', 'Fluxo, com alerta'); else aba.removeAttribute('aria-label');
    }
  }

  // vista: 'backlog', 'fluxo', 'registro' ou nulo (a primeira liberada). dentroDaVG: troca de aba
  // dentro da visão geral (não chama meus_projetos de novo).
  async function telaVisaoGeral(vista, dentroDaVG) {
    const tok = S.navTok;
    S.proj = null; S.dados = null; S.sinc = null;
    const cab = apoio => h('div', { class: 'cab-vg' }, h('h1', null, 'Visão geral'), apoio ? h('p', { class: 'muted' }, apoio) : null);
    const mostrar = function (tit) { pagina.apply(null, ['projetos', tit].concat([].slice.call(arguments, 1))); document.body.classList.add('fundo-pagina'); };
    if (!S.meusFresco && !(dentroDaVG && S.meus)) {
      mostrar('Visão geral', cab(null), carregando('Carregando a visão geral...'));
      let d;
      try { d = await rpc('meus_projetos'); } catch (e) {
        if (e === ERRO_SESSAO) return;
        return mostrar('Visão geral', cab(null), erroCarga('a visão geral', e, () => telaVisaoGeral(vista)));
      }
      if (tok !== S.navTok) return;
      if (negado(d)) { S.logado = false; return telaNaoLiberado(); }
      S.meus = d; S.admin = !!d.admin_painel;
    }
    S.meusFresco = false;
    if (!veAtividade()) { S.ativ = null; S.reg = null; S.regProjetos = null; }
    const vs = VISOES();
    if (vista && vs.indexOf(vista) < 0) return ir('#/');
    if (!vista) {
      vista = vs[0];
      // gestor sem projeto: #/ abre o Fluxo
      if (vista !== 'backlog') history.replaceState(null, '', BASE + '#/' + vista);
    }
    S.emVG = true;
    const ps = Array.isArray(S.meus.projetos) ? S.meus.projetos : [];
    const n = ps.length;
    const apoioBacklog = !n ? null : (S.admin ? 'Backlog dos ' + n + ' projetos cadastrados.'
      : (n === 1 ? 'Backlog do projeto que você acompanha.' : 'Backlog dos ' + n + ' projetos que você acompanha.'));
    const apoio = vista === 'backlog' ? apoioBacklog : APOIO_VISTA[vista];
    const tit = vista === 'backlog' ? 'Visão geral' : NOME_VISTA[vista];
    if (vs.length < 2) {
      const corpo = h('div');
      mostrar(tit, cab(apoio), faixaAlertaAutenticador(), corpo);
      return montarVistaBacklog(corpo, ps);
    }
    const lista = h('div', { role: 'tablist', class: 'abas', 'aria-label': 'Vistas da visão geral' });
    vs.forEach((k, idx) => {
      const b = h('button', { type: 'button', role: 'tab', id: 'vg-' + k, 'aria-selected': String(k === vista), 'aria-controls': 'painel-vg', tabindex: k === vista ? '0' : '-1' });
      anexar(b, rotuloAbaVista(k));
      if (k === 'fluxo' && S.meus.atividade_alerta === true) b.setAttribute('aria-label', 'Fluxo, com alerta');
      b.addEventListener('click', () => { S.focarAba = true; ir(hashVista(k)); });
      b.addEventListener('keydown', ev => {
        let j = null;
        if (ev.key === 'ArrowRight') j = (idx + 1) % vs.length;
        else if (ev.key === 'ArrowLeft') j = (idx + vs.length - 1) % vs.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = vs.length - 1;
        if (j === null) return;
        ev.preventDefault(); S.focarAba = true; ir(hashVista(vs[j]));
      });
      lista.append(b);
    });
    const painelVG = h('div', { role: 'tabpanel', id: 'painel-vg', 'aria-labelledby': 'vg-' + vista, class: 'painel-vg' });
    mostrar(tit, cab(apoio), faixaAlertaAutenticador(), lista, painelVG);
    if (S.focarAba) { S.focarAba = false; const t = document.getElementById('vg-' + vista); if (t) t.focus(); }
    if (vista === 'fluxo') montarFluxo(painelVG);
    else if (vista === 'registro') montarRegistro(painelVG);
    else montarVistaBacklog(painelVG, ps);
  }

  function montarVistaBacklog(alvo, ps) {
    const n = ps.length;
    if (!n) {
      alvo.append(S.admin
        ? vazio('Nenhum projeto cadastrado ainda.', h('a', { class: 'btn p', href: '#/admin/projetos' }, 'Cadastrar o primeiro projeto'))
        : vazio('Você ainda não tem nenhum projeto liberado. Peça a um administrador do painel para ligar você a um projeto.'));
      return;
    }
    anexar(alvo, [
      h('section', { 'aria-labelledby': 'numeros-t' }, h('h2', { id: 'numeros-t', class: 'sr' }, 'Números do backlog'), fileiraNumeros(ps),
        ps.some(p => p.ve_seguranca) ? h('p', { class: 'small muted nota-seg' }, h('span', { 'aria-hidden': 'true' }, '🔒 '), 'Os números incluem os itens de segurança dos projetos em que você os vê.') : null),
      h('section', { 'aria-labelledby': 'proj-t' },
        h('h2', { id: 'proj-t', class: 'titulo-secao' }, 'Backlog por projeto ', h('span', { class: 'muted' }, '(' + n + ')')),
        h('ul', { class: 'grade' }, ps.map(p => h('li', null, cartaoProjeto(p)))))]);
  }

  // ---------------------------------------------------------------------
  // Atividade dos agentes (fase 2, adendo v3): abas Fluxo e Registro.
  // Regras (1.1): nenhuma visão por pessoa (nenhum total, taxa, ordem ou gráfico
  // por apelido); o apelido só aparece no campo de filtro e, com o filtro aplicado,
  // na coluna "Apelido" do Registro (sem o filtro o servidor não manda e a página
  // não mostra, nem se vier); com o filtro de apelido, nenhuma contagem; aviso de autoria (C6) fixo nas
  // duas abas; período, filtros e apelido só na memória desta aba.
  // ---------------------------------------------------------------------
  // Catálogo de agentes: vem do banco, na ordem do fluxo (atividade_resumo.catalogo e a primeira
  // página de atividade_execucoes; contrato v2, 4.1 e 4.2). A página não guarda lista própria nem de
  // reserva, e não faz a conta da estimativa: ela vem pronta (ADR 0003). Do catálogo, a página fica
  // só com código, nome, apoio, fator, família e ativo; ciclo, dono e versão não aparecem nesta entrega.
  // A família (tipo de entrega, ADR 0005) só aparece em "Como calculamos", com rótulo fixo escolhido
  // pelo valor; qualquer valor fora dos três vira null ("—"). A página nunca deduz o tipo pelo fator.
  // formato do código do agente (contrato, 2.2): o mesmo do banco e da função ta-aviso
  const RE_CODIGO_AGENTE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  const codigoValido = c => typeof c === 'string' && c.length >= 2 && c.length <= 40 && RE_CODIGO_AGENTE.test(c);
  // rótulos fixos do tipo de entrega (contrato do campo familia, 4.1)
  const FAMILIAS = Object.freeze({ documento: 'Documento', codigo: 'Código', misto: 'Misto' });
  function lerCatalogo(v) {
    if (!Array.isArray(v)) return null;
    const vistos = new Set();
    return v.filter(a => a && typeof a === 'object' && codigoValido(a.codigo) && typeof a.nome === 'string' && !vistos.has(a.codigo) && vistos.add(a.codigo))
      .map(a => Object.freeze({ codigo: a.codigo, nome: a.nome, apoio: typeof a.apoio === 'string' ? a.apoio : '',
        fator: typeof a.fator === 'number' && a.fator > 0 ? a.fator : null,
        familia: typeof a.familia === 'string' && Object.prototype.hasOwnProperty.call(FAMILIAS, a.familia) ? a.familia : null,
        ativo: a.ativo !== false }));
  }
  const catalogo = () => S.catalogo || [];
  const agenteDe = c => catalogo().find(a => a.codigo === c) || null;
  const nomeAgente = c => { const a = agenteDe(c); return a ? a.nome : String(c || ''); };
  // agente ainda não cadastrado (pendente): até 5, do mais novo para o mais antigo
  const pendentesDe = r => (r && Array.isArray(r.pendentes) ? r.pendentes.filter(x => x && typeof x === 'object' && typeof x.agente === 'string' && x.agente).slice(0, 5) : []);
  const CAMINHO_CATALOGO = 'time_agentes/catalogo_agentes.sql';
  const comandoDescarte = c => "select time_agentes._pendente_descartar('" + c + "');";
  const SIT_EXEC = { rodando: ['Rodando', '●'], ok: ['Concluída', '✓'], falhou: ['Falhou', '✕'], interrompido: ['Interrompida', '■'], sem_sinal: ['Sem sinal', '◌'] };
  const SIT_EXEC_ORDEM = ['rodando', 'ok', 'falhou', 'interrompido', 'sem_sinal'];
  const PERIODOS = [[7, 'Últimos 7 dias'], [30, 'Últimos 30 dias'], [90, 'Últimos 90 dias']];
  const LIMITE_DIAS_SEM_AVISO = 3;
  const ATUALIZACAO_MS = 30000;
  // B3 do gate da fase 2: sem interação na página por 15 min, a atualização automática pausa
  const INATIVIDADE_MS = 15 * 60000;
  const MIN_TERMINADAS_PCT = 10;
  const AVISO_AUTORIA = 'Estes registros vêm das máquinas sem prova de autoria; não servem para atribuir um fato a uma pessoa.';
  // "Como calculamos" (mockup docs/design/fatores, aprovado em 21/12/2026). Os valores do parágrafo 3 são
  // texto fixo: se um PR mudar o fator de uma família no catálogo, o mesmo PR muda este texto (contrato, 4.4).
  const TEXTO_ESTIMATIVA = 'É uma estimativa, não uma medição. Serve só para mostrar a ordem de grandeza do uso da ferramenta.';
  const TEXTO_CONTA = 'Conta, em cada papel: duração somada das execuções concluídas no período × fator do papel. O total soma os papéis que têm fator. Nunca é calculada por apelido.';
  const TEXTO_PREMISSA = 'O fator é uma premissa, não foi medido. Diz quantas horas uma pessoa levaria, sem IA, para cada hora de trabalho do agente. Depende do tipo de entrega do papel: documento × 60, misto × 50, código × 40. O resultado pode errar em 2 a 3 vezes, para mais ou para menos.';
  const TEXTO_NAO_MEDE = 'Não serve para avaliar pessoas. Também não mede horas economizadas: não desconta o tempo de quem pede, revisa e corrige o trabalho dos agentes.';
  // mesma regra do banco (apelido sem espaço e sem acento; comparação sem maiúsculas)
  const RE_APELIDO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
  const PROJ_ESPECIAL = ['(outro)', '(sem projeto)'];
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const ativPadrao = () => ({ dias: 30, resumo: null, em: null, mensal: null, mensalAgente: '' });
  const regPadrao = () => ({ dias: 30, agente: '', projeto: '', sit: new Set(SIT_EXEC_ORDEM), apelido: '', aberto: false });
  const A = () => (S.ativ || (S.ativ = ativPadrao()));
  const R = () => (S.reg || (S.reg = regPadrao()));
  const num = v => { const n = Number(v); return isFinite(n) && n > 0 ? n : 0; };
  const hms = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fDMH = v => fDM(v) + ' ' + fHora(v);
  // faixa de agente não cadastrado: "18/12, 09:12", com vírgula (CA-72, mockup v2 da gestão)
  const fDMHv = v => fDM(v) + ', ' + fHora(v);

  // Duração (4.2): "45 s", "12 min", "1 h 05 min"; 100 h ou mais: "123 h".
  function fDur(seg) {
    const s = Math.max(0, Math.round(Number(seg) || 0));
    if (s === 0) return '0 min';
    if (s < 60) return s + ' s';
    const min = Math.floor(s / 60);
    if (min < 60) return min + ' min';
    const hh = Math.floor(min / 60), mm = min % 60;
    if (hh >= 100) return fmtN(hh) + ' h';
    return hh + ' h ' + String(mm).padStart(2, '0') + ' min';
  }
  // Estimativa de horas de uma squad humana: vem pronta do banco, por papel (nunca por apelido)
  const estimativaSeg = l => (typeof l.estimativa_seg === 'number' && isFinite(l.estimativa_seg) ? Math.max(0, l.estimativa_seg) : null);

  function faixaFixa(ic, partes, tipo) {
    // sem role: as faixas do Fluxo são redesenhadas a cada 30 s e não devem ser anunciadas toda vez
    const p = h('p');
    anexar(p, partes);
    return h('div', { class: 'faixa' + (tipo ? ' ' + tipo : '') }, h('span', { class: 'ic', 'aria-hidden': 'true' }, ic), h('div', null, p));
  }
  // faixa com mais de um parágrafo, lista e caixa de comando (agente não cadastrado)
  function faixaCorpo(ic, filhos, tipo) {
    return h('div', { class: 'faixa' + (tipo ? ' ' + tipo : '') }, h('span', { class: 'ic', 'aria-hidden': 'true' }, ic), h('div', { class: 'corpo' }, filhos));
  }
  const avisoAutoria = () => faixaFixa('ℹ', AVISO_AUTORIA);
  function celProjeto(x, comId) {
    if (PROJ_ESPECIAL.indexOf(x.projeto) >= 0) return h('span', { class: 'muted' }, x.projeto);
    const nome = x.projeto_nome || x.projeto || '';
    return [h('span', null, nome), comId && x.projeto ? h('div', { class: 'mono small muted' }, x.projeto) : null];
  }
  function vazioNuncaAtividade() {
    return h('div', { class: 'vazio esq' },
      h('h2', null, 'Ainda não chegou nenhuma execução'),
      h('p', null, 'As execuções aparecem aqui quando alguém usa um agente do plugin agentes-realbem (antigo time-de-produto) com o envio ligado.'),
      h('p', null, 'O envio vem ligado por padrão no agentes-realbem e precisa do Node.js 18 ou mais novo na máquina. O apelido é a parte antes do @ do e-mail da conta do Claude e pode ser trocado na configuração do plugin. Para trocar o apelido, desligar o envio ou conferir o que é mandado, veja a seção "Painel de atividade" no README do plugin agentes-realbem.'),
      S.admin ? h('p', null, 'Confira também se as pastas dos projetos estão cadastradas em Administração › Projetos.') : null);
  }

  // Sem permissão no meio do uso (seção 8)
  async function tratarNegadoAtividade() {
    pararAuto(); S.fluxoUI = null;
    const tok = S.navTok;
    let d;
    try { d = await rpc('meus_projetos'); } catch (e) {
      if (e === ERRO_SESSAO) return;
      return pagina('projetos', 'Visão geral', erroCarga('os seus projetos', e, rotear));
    }
    if (tok !== S.navTok) return;
    if (negado(d)) { S.logado = false; S.cadastrado = null; return telaNaoLiberado(); }
    S.meus = d; S.admin = !!d.admin_painel; S.emVG = false;
    const cab = h('div', { class: 'cab-vg' }, h('h1', null, 'Visão geral'));
    if (veAtividade()) {
      return pagina('projetos', 'Visão geral', cab, h('div', { class: 'vazio', role: 'alert' },
        h('p', null, 'Não foi possível carregar a atividade dos agentes. Tente de novo; se continuar, avise um administrador do painel.'),
        botao('Tentar de novo', '', rotear)));
    }
    S.ativ = null; S.reg = null; S.regProjetos = null;
    pagina('projetos', 'Visão geral', cab,
      vazio('Você não tem mais acesso à atividade dos agentes. Se precisar, fale com um administrador do painel.', h('a', { href: '#/' }, 'Ver a visão geral')));
  }

  // ---------- atualização automática do Fluxo (decisão 1 de 15/12/2026) ----------
  let autoTimer = null;
  function pararAuto() { if (autoTimer) clearTimeout(autoTimer); autoTimer = null; }
  function fluxoAtivo() { const F = S.fluxoUI; return F && F.tok === S.navTok ? F : null; }
  function agendarAuto(espera) {
    pararAuto();
    const F = fluxoAtivo();
    if (!F || !S.logado || document.hidden || F.pausado) return;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (!S.logado) return; // sessão encerrada (B4, Sair, sessão terminada) depois de agendar
      // B3: tela esquecida aberta não continua mostrando o "Agora" sozinha
      if (Date.now() - ultimaInteracao >= INATIVIDADE_MS) return pausarPorInatividade();
      carregarFluxo('auto');
    }, espera === undefined ? ATUALIZACAO_MS : Math.max(0, espera));
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pararAuto(); return; }
    const F = fluxoAtivo();
    if (F && !F.pausado && S.ativ && S.ativ.em) agendarAuto(ATUALIZACAO_MS - (Date.now() - S.ativ.em.getTime()));
  });

  // ---------- inatividade (B3 do gate da fase 2) ----------
  // Interação = tecla, clique ou toque, rolagem (roda do mouse, toque ou teclado), foco.
  // O evento "scroll" não entra: a própria página o dispara ao redesenhar (a faixa de pausa
  // empurra o conteúdo), e isso não é uso. O foco que o redesenho devolve ao cartão também não.
  let ultimaInteracao = Date.now();
  let focoProgramatico = false;
  function interagiu(ev) {
    if (ev.type === 'focusin' && focoProgramatico) return;
    ultimaInteracao = Date.now();
    const F = fluxoAtivo();
    // o próprio botão "Retomar" (e a faixa dele) retoma pelo clique, não aqui
    if (F && F.pausado && !(ev.target && ev.target.nodeType === 1 && F.pausa.contains(ev.target))) retomarAuto(false);
  }
  ['keydown', 'pointerdown', 'touchstart', 'touchmove', 'wheel', 'focusin'].forEach(t =>
    document.addEventListener(t, interagiu, { capture: true, passive: true }));
  window.addEventListener('focus', interagiu);

  function pausarPorInatividade() {
    const F = fluxoAtivo();
    if (!F) return;
    pararAuto();
    F.pausado = true;
    const retomar = botao('Retomar', '', () => retomarAuto(true), { 'data-foco': 'retomar' });
    F.pausa.replaceChildren(h('div', { class: 'faixa pausa' }, h('span', { class: 'ic', 'aria-hidden': 'true' }, '⏸'),
      h('div', null, h('p', null, h('strong', null, 'Atualização automática pausada por inatividade.'), ' ',
        'Os números são das ' + (S.ativ && S.ativ.em ? hms(S.ativ.em) : '') + '. "Retomar" atualiza agora e volta a atualizar a cada 30 segundos.'),
        h('div', { class: 'acao' }, retomar))));
  }
  // pelo botão: atualiza na hora e anuncia; por outra interação: some a faixa e atualiza em
  // seguida, em silêncio (com folga para o clique em "Atualizar" que começou essa interação)
  function retomarAuto(peloBotao) {
    const F = fluxoAtivo();
    if (!F || !F.pausado) return;
    ultimaInteracao = Date.now();
    F.pausado = false;
    const tinhaFoco = F.pausa.contains(document.activeElement);
    F.pausa.replaceChildren();
    if (peloBotao) {
      // o botão "Atualizar" fica desabilitado durante a carga; o foco vai para ele depois
      carregarFluxo('manual').then(() => { if (tinhaFoco && fluxoAtivo() === F && F.btnAtu.isConnected) F.btnAtu.focus(); });
    } else agendarAuto(1000);
  }

  // ---------- aba Fluxo ----------
  function montarFluxo(alvo) {
    const a = A();
    const per = h('select', { id: 'f-fluxo-periodo' }, PERIODOS.map(([v, t]) => h('option', { value: String(v) }, t)));
    per.value = String(a.dias);
    const btnAtu = botao('Atualizar', '', () => carregarFluxo('manual'));
    const quando = h('p', { class: 'small muted quando' });
    // anúncio só quando a própria pessoa pede (Atualizar, período); a atualização automática é silenciosa
    const anuncio = h('p', { class: 'sr', role: 'status' });
    const conteudo = h('div', { class: 'fluxo-conteudo' });
    // pausa por inatividade: região viva própria, anunciada uma vez quando a faixa aparece
    const pausa = h('div', { role: 'status' });
    const mensal = secaoMensal();
    const como = comoLer();
    per.addEventListener('change', () => { a.dias = Number(per.value); carregarFluxo('periodo'); });
    anexar(alvo, [
      h('div', { class: 'controle' },
        h('div', { class: 'campo' }, h('label', { for: 'f-fluxo-periodo' }, 'Período'), per), btnAtu, quando),
      anuncio, pausa, avisoAutoria(), conteudo, mensal, como]);
    ultimaInteracao = Date.now();
    S.fluxoUI = { tok: S.navTok, seq: 0, per, btnAtu, quando, anuncio, pausa, pausado: false, conteudo, mensal, como };
    carregarFluxo('inicio');
  }

  // modo: 'inicio' e 'periodo' (p_atualizacao falso, mostra "carregando"), 'manual' (falso, mantém a tela)
  // e 'auto' (verdadeiro, a cada 30 s, silencioso)
  async function carregarFluxo(modo) {
    const F = S.fluxoUI;
    if (!F || F.tok !== S.navTok) return;
    pararAuto();
    const a = A(), auto = modo === 'auto';
    // quem pede (Atualizar, período, Tentar de novo) tira a pausa por inatividade
    if (!auto && F.pausado) { F.pausado = false; F.pausa.replaceChildren(); }
    const seq = ++F.seq, dias = a.dias;
    if (modo === 'inicio' || modo === 'periodo' || !a.resumo) {
      a.resumo = null; a.em = null;
      F.quando.textContent = '';
      F.mensal.hidden = F.como.hidden = true;
      F.conteudo.replaceChildren(h('div', { class: 'vazio', 'aria-busy': 'true' }, 'Carregando a atividade dos agentes...'));
    }
    if (modo === 'manual') { F.btnAtu.disabled = true; F.btnAtu.textContent = 'Atualizando...'; }
    let r, falha = null;
    try { r = await rpc('atividade_resumo', { p_dias: dias, p_atualizacao: auto }); } catch (e) { falha = e; }
    if (modo === 'manual' && F.btnAtu.isConnected) { F.btnAtu.disabled = false; F.btnAtu.textContent = 'Atualizar'; }
    if (falha === ERRO_SESSAO) return;
    if (S.fluxoUI !== F || F.tok !== S.navTok || seq !== F.seq) return;
    if (!falha && negado(r)) return tratarNegadoAtividade();
    // sem catálogo é resposta fora do contrato: erro de carga, sem lista de reserva
    if (falha || !r || typeof r !== 'object' || r.erro || !Array.isArray(r.agentes) || !Array.isArray(r.catalogo)) {
      if (a.resumo) {
        // a tela continua com os últimos números; nova tentativa no próximo ciclo
        F.quando.textContent = 'Não foi possível atualizar às ' + hms(new Date()) + '. Os números são das ' + hms(a.em) + '.';
        if (!auto) avisar(msgCarga('a atividade dos agentes', falha), true);
        agendarAuto();
        return;
      }
      F.conteudo.replaceChildren(erroCarga('a atividade dos agentes', falha, () => carregarFluxo('inicio')));
      return;
    }
    a.resumo = r; a.em = new Date();
    S.catalogo = lerCatalogo(r.catalogo);
    marcarAlertaFluxo(alertaDoResumo(r));
    desenharFluxo();
    F.quando.textContent = 'Atualizado às ' + hms(a.em);
    if (modo === 'manual' || modo === 'periodo') F.anuncio.textContent = 'Atividade atualizada às ' + hms(a.em) + '.';
    agendarAuto();
  }

  function alertaDoResumo(r) {
    const al = (r && r.alertas) || {};
    const temAviso = !!(r && r.envio && r.envio.ultimo_aviso_em);
    return (Array.isArray(al.limite) && al.limite.length > 0) || pendentesDe(r).length > 0
      || (temAviso && typeof al.dias_sem_aviso === 'number' && al.dias_sem_aviso >= LIMITE_DIAS_SEM_AVISO);
  }

  // Troca o conteúdo sem perder o foco de quem está navegando pelo teclado (a cada 30 s)
  function trocarMantendoFoco(el, filhos) {
    const ativo = document.activeElement;
    const chave = ativo && el.contains(ativo) ? ativo.getAttribute('data-foco') : null;
    el.replaceChildren();
    anexar(el, filhos);
    if (chave) {
      const novo = el.querySelector('[data-foco="' + CSS.escape(chave) + '"]');
      // o foco devolvido pelo redesenho não conta como interação (inatividade)
      if (novo) { focoProgramatico = true; try { novo.focus({ preventScroll: true }); } finally { focoProgramatico = false; } }
    }
  }

  // cartões (contrato v2, 4.1): os ativos do catálogo, na ordem do fluxo; depois os desativados que
  // tiveram execução no período; por último os códigos que não estão no catálogo (pendentes)
  function linhasAgentes(r) {
    const porCodigo = Object.create(null);
    (Array.isArray(r.agentes) ? r.agentes : []).forEach(l => { if (l && typeof l.agente === 'string') porCodigo[l.agente] = l; });
    const zero = c => ({ agente: c, execucoes: 0, ok: 0, falhou: 0, interrompido: 0, sem_sinal: 0, rodando: 0, duracao_seg: 0, com_duracao: 0, duracao_ok_seg: 0, estimativa_seg: null, ultima_inicio: null });
    const cat = catalogo();
    const out = cat.filter(a => a.ativo).map(a => porCodigo[a.codigo] || zero(a.codigo));
    cat.filter(a => !a.ativo && porCodigo[a.codigo] && num(porCodigo[a.codigo].execucoes) > 0).forEach(a => out.push(porCodigo[a.codigo]));
    Object.keys(porCodigo).filter(c => !agenteDe(c)).sort().forEach(c => out.push(porCodigo[c]));
    return out;
  }

  function desenharFluxo() {
    const F = S.fluxoUI, r = A().resumo;
    const n = (r.periodo && Number(r.periodo.dias)) || A().dias;
    if (!(r.envio && r.envio.ultimo_aviso_em)) {
      F.mensal.hidden = F.como.hidden = true;
      trocarMantendoFoco(F.conteudo, [vazioNuncaAtividade()]);
      return;
    }
    F.mensal.hidden = F.como.hidden = false;
    const linhas = linhasAgentes(r);
    const agora = (Array.isArray(r.agora) ? r.agora : []).filter(x => x && typeof x === 'object');
    const base = dt(r.gerado_em) || A().em;
    const soma = k => linhas.reduce((t, l) => t + num(l[k]), 0);
    const exec = soma('execucoes');
    const partes = [alertasEnvio(r)];
    partes.push(h('section', { 'aria-labelledby': 'num-ativ-t' }, h('h2', { id: 'num-ativ-t', class: 'sr' }, 'Números da atividade'),
      fileiraAtividade(linhas, agora, n, r)));
    if (!exec) {
      partes.push(h('div', { class: 'periodo-vazio' }, h('p', null, 'Nenhuma execução nos últimos ' + n + ' dias.'),
        n !== 90 ? botao('Ver os últimos 90 dias', 'discreto', () => { A().dias = 90; F.per.value = '90'; carregarFluxo('periodo'); }, { 'data-foco': 'ver-90' }) : null));
    }
    partes.push(secaoAgora(agora, base));
    partes.push(secaoAgentes(linhas, agora, n));
    if (exec) partes.push(secaoPorProjeto(r, n));
    trocarMantendoFoco(F.conteudo, partes);
  }

  function alertasEnvio(r) {
    const al = (r && r.alertas) || {}, out = [];
    const lim = Array.isArray(al.limite) ? al.limite.filter(x => x && typeof x === 'object') : [];
    const g = lim.find(x => x.tipo === 'global');
    if (g) {
      out.push(faixaFixa('⚠', [h('strong', null, 'O limite geral de envio foi atingido.'), ' ',
        'Entre ' + fDMH(g.primeira_em) + ' e ' + fDMH(g.ultima_em) + ', todos os avisos acima do limite foram recusados. Os números desse intervalo estão abaixo do real. Se o volume não era esperado, pode ser uso indevido da chave de envio: avise um administrador do painel.'
        + (S.admin ? ' Avalie trocar a chave de envio.' : '')], 'atencao'));
    }
    // teto de execuções novas por dia (contrato final da fase 2): texto próprio, sem apelido nem origem
    const dia = lim.find(x => x.tipo === 'diario');
    if (dia) {
      const v = num(dia.vezes);
      out.push(faixaFixa('⚠', [h('strong', null, 'O teto diário de execuções novas foi atingido.'), ' ',
        'Aconteceu ' + v + (v === 1 ? ' vez' : ' vezes') + ' nos últimos 7 dias, a última em ' + fDMH(dia.ultima_em) + '. Nesses dias, as execuções que começaram depois do teto não foram registradas e os números estão abaixo do real. Se o volume não era esperado, pode ser uso indevido da chave de envio: avise um administrador do painel.'
        + (S.admin ? ' Avalie trocar a chave de envio.' : '')], 'atencao'));
    }
    // agente ainda não cadastrado (contrato v2, 4.1; mockup-gestao-pendente.html v2)
    const pend = pendentesDe(r);
    if (pend.length) out.push(faixaPendentes(pend, lim.find(x => x.tipo === 'pendente')));
    // recusas antigas de agente novo com menos de 5 pendentes: frase própria na faixa de volume;
    // com 5 pendentes, o tipo aparece só na faixa do pendente
    const porTipo = lim.filter(x => x.tipo === 'apelido' || x.tipo === 'origem' || (x.tipo === 'pendente' && pend.length < 5));
    if (porTipo.length) {
      const frases = porTipo.map(x => {
        const v = num(x.vezes);
        const vezes = v + (v === 1 ? ' vez' : ' vezes') + ' nos últimos 7 dias, a última em ' + fDMH(x.ultima_em) + '.';
        if (x.tipo === 'pendente') return 'O limite de 5 agentes não cadastrados foi atingido ' + vezes;
        return 'O limite por ' + x.tipo + ' foi atingido ' + vezes;
      });
      out.push(faixaFixa('⚠', [h('strong', null, 'Avisos recusados por excesso de volume.'), ' ', frases.join(' ') + ' Os avisos acima do limite não aparecem aqui.'], 'atencao'));
    }
    const d = al.dias_sem_aviso;
    if (r.envio && r.envio.ultimo_aviso_em && typeof d === 'number' && d >= LIMITE_DIAS_SEM_AVISO) {
      out.push(faixaFixa('⚠', [h('strong', null, 'Nenhum aviso chega há ' + d + ' dias.'), ' ',
        'O último chegou em ' + fDH(r.envio.ultimo_aviso_em) + '. Se os agentes foram usados nesse tempo, o envio pode estar desligado nas máquinas ou o recebimento pode estar parado.'], 'atencao'));
    }
    return out;
  }

  // Faixa de agente ainda não cadastrado. Todos que veem o Fluxo veem o aviso e o código; só o
  // administrador do painel vê o caminho do arquivo, o comando e o botão "Copiar". Isso é orientação
  // de tela, não controle de acesso: o comando só funciona no SQL Editor, onde só o dono entra.
  const COPIA = { codigo: null, ate: 0, t: null };
  const codigoTexto = c => h('code', null, String(c));
  function faixaPendentes(pend, recusas) {
    const n = pend.length, um = n === 1;
    const execs = x => { const e = num(x.execucoes); return ' · ' + fmtN(e) + (e === 1 ? ' execução' : ' execuções'); };
    const oQue = um ? 'As execuções dele estão guardadas e entram nos números, mas ele não aparece no Modo monitor e fica fora da estimativa de horas.'
      : 'As execuções deles estão guardadas e entram nos números, mas eles não aparecem no Modo monitor e ficam fora da estimativa de horas.';
    const gestor = S.admin ? '' : ' Para cadastrar ou descartar, avise um administrador do painel.';
    // código no formato vai para o comando; fora dele, o comando fica com 'código'
    const caixa = h('code', { class: 'cmd' }, comandoDescarte(um && codigoValido(pend[0].agente) ? pend[0].agente : 'código'));
    const corpo = [];
    if (um) {
      const x = pend[0];
      corpo.push(h('p', null, h('strong', null, 'Agente ainda não cadastrado: ', codigoTexto(x.agente), '.'), ' Apareceu em ' + fDMHv(x.apareceu_em) + execs(x) + '. ' + oQue + gestor));
    } else {
      const primeira = [h('strong', null, n >= 5 ? '5 agentes ainda não cadastrados: o limite foi atingido.' : n + ' agentes ainda não cadastrados.')];
      if (n >= 5) {
        const v = recusas ? num(recusas.vezes) : 0;
        primeira.push(' ' + (recusas
          ? 'Enquanto houver 5, as execuções de qualquer outro agente novo são recusadas e se perdem. Isso já aconteceu ' + v + (v === 1 ? ' vez' : ' vezes') + ' nos últimos 7 dias, a última em ' + fDMHv(recusas.ultima_em) + '.'
          : 'Enquanto houver 5, as execuções de qualquer outro agente novo serão recusadas e não ficam guardadas.'));
      }
      corpo.push(h('p', null, primeira));
      corpo.push(h('ul', { class: 'pend' }, pend.map(x => h('li', null, codigoTexto(x.agente), h('span', null, 'apareceu em ' + fDMHv(x.apareceu_em) + execs(x)),
        S.admin && codigoValido(x.agente) ? botaoCopiar(x.agente, 'Copiar comando', caixa) : null))));
      corpo.push(h('p', null, oQue + (n >= 5 ? ' Cadastre ou descarte pelo menos um para abrir lugar.' : '') + gestor));
    }
    if (S.admin) {
      corpo.push(h('p', null, h('strong', null, 'Para cadastrar:'), (um ? ' inclua o código no arquivo ' : ' inclua os códigos no arquivo '), codigoTexto(CAMINHO_CATALOGO),
        ', com nome, linha de apoio, fator e tipo de entrega, num PR. Depois do merge, aplique o arquivo no SQL Editor do Supabase. As execuções guardadas passam para o nome ' + (um ? 'dele.' : 'de cada um.')));
      if (um) {
        corpo.push(h('p', null, h('strong', null, 'Se o código for um engano,'), ' descarte no SQL Editor. Isso apaga as execuções guardadas dele.'));
        corpo.push(h('div', { class: 'cmd-linha' }, caixa, codigoValido(pend[0].agente) ? botaoCopiar(pend[0].agente, 'Copiar', caixa) : null));
      } else {
        corpo.push(h('p', null, h('strong', null, 'Se algum código for um engano,'),
          ' descarte no SQL Editor: "Copiar comando", na linha dele, já copia o comando com o código. Isso apaga as execuções guardadas dele. O formato é este, trocando ',
          codigoTexto('código'), ' por um da lista:', caixa));
      }
    }
    return faixaCorpo('⚠', corpo, 'atencao');
  }
  function pintarCopiar(b, copiado) {
    b.replaceChildren();
    b.classList.toggle('copiado', copiado);
    if (copiado) anexar(b, [h('span', { 'aria-hidden': 'true' }, '✓ '), 'Copiado']);
    else b.append(b.getAttribute('data-texto'));
  }
  // o redesenho de 30 s refaz o botão já com "✓ Copiado" enquanto não passam os 3 s, e devolve o foco (data-foco)
  function botaoCopiar(codigo, texto, caixa) {
    const b = h('button', { type: 'button', class: 'btn copiar', 'aria-label': 'Copiar o comando que descarta ' + codigo, 'data-foco': 'copiar-' + codigo, 'data-texto': texto });
    pintarCopiar(b, COPIA.codigo === codigo && Date.now() < COPIA.ate);
    b.addEventListener('click', () => copiarComando(codigo, b, caixa));
    return b;
  }
  function anunciarFluxo(txt) {
    const F = fluxoAtivo();
    if (!F) return;
    F.anuncio.textContent = '';
    setTimeout(() => { if (F.anuncio.isConnected) F.anuncio.textContent = txt; }, 50);
  }
  async function copiarComando(codigo, b, caixa) {
    const cmd = comandoDescarte(codigo);
    const corpo = b.closest('.corpo');
    const velha = corpo && corpo.querySelector('.falha-copia');
    if (velha) velha.remove();
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('sem área de transferência');
      await navigator.clipboard.writeText(cmd);
    } catch (e) {
      // plano B: o comando fica selecionado na caixa, para Ctrl+C
      if (!caixa.isConnected) return;
      caixa.textContent = cmd;
      caixa.classList.add('selecionado');
      const sel = window.getSelection(), faixa = document.createRange();
      faixa.selectNodeContents(caixa);
      sel.removeAllRanges(); sel.addRange(faixa);
      const msg = h('p', { class: 'falha-copia' }, 'Não deu para copiar. O comando está selecionado: use Ctrl+C (no Mac, Cmd+C).');
      if (corpo) corpo.append(msg);
      anunciarFluxo(msg.textContent);
      // some quando a pessoa clica em outro lugar
      document.addEventListener('pointerdown', ev => { if (!b.contains(ev.target) && !caixa.contains(ev.target)) { msg.remove(); caixa.classList.remove('selecionado'); } }, { capture: true, once: true });
      return;
    }
    COPIA.codigo = codigo; COPIA.ate = Date.now() + 3000;
    clearTimeout(COPIA.t);
    const atual = () => document.querySelector('[data-foco="copiar-' + CSS.escape(codigo) + '"]');
    if (atual()) pintarCopiar(atual(), true);
    anunciarFluxo('Comando copiado.');
    COPIA.t = setTimeout(() => { COPIA.codigo = null; COPIA.t = null; const el = atual(); if (el) pintarCopiar(el, false); }, 3000);
  }

  // "Não inclui …, sem fator." (proposta v4): nomes do catálogo; código pendente aparece como código
  function textoSemFator(codigos) {
    if (!codigos.length) return null;
    if (codigos.length >= 3) return 'Não inclui ' + codigos.length + ' papéis sem fator. ';
    const nome = c => { const a = agenteDe(c); return a ? a.nome : h('span', { class: 'mono' }, c); };
    return ['Não inclui ', nome(codigos[0]), codigos.length === 2 ? [' e ', nome(codigos[1])] : null, ', sem fator. '];
  }

  function fileiraAtividade(linhas, agora, n, r) {
    const soma = k => linhas.reduce((t, l) => t + num(l[k]), 0);
    const exec = soma('execucoes'), ok = soma('ok'), falhou = soma('falhou'), inter = soma('interrompido'), semSinal = soma('sem_sinal');
    const nao = falhou + inter + semSinal, terminadas = ok + nao;
    const usados = linhas.filter(l => num(l.execucoes) > 0).length;
    const agentesAgora = new Set(agora.map(x => x.agente)).size;
    const dur = soma('duracao_seg'), comDur = soma('com_duracao');
    // estimativa pronta do banco: a página não multiplica (ADR 0003)
    const E = r && r.estimativa && typeof r.estimativa === 'object' ? r.estimativa : null;
    const est = E && typeof E.segundos === 'number' && isFinite(E.segundos) ? E.segundos : null;
    const semFator = E && Array.isArray(E.sem_fator) ? E.sem_fator.filter(c => typeof c === 'string' && c) : [];
    const textoFator = textoSemFator(semFator);
    let complOk;
    if (!exec) complOk = vazioTraco();
    else if (terminadas >= MIN_TERMINADAS_PCT) complOk = Math.round(ok * 100 / terminadas) + '% das que terminaram';
    else complOk = 'Das ' + terminadas + ' que terminaram';
    const como = botao('Como calculamos', 'discreto', () => janelaComoCalculamos(semFator), { 'aria-label': 'Como calculamos a estimativa de horas de uma squad humana', 'data-foco': 'como-calculamos' });
    return h('dl', { class: 'fileira f7' },
      cartaoNumero('Agentes no time', fmtN(catalogo().filter(a => a.ativo).length), usados ? usados + (usados === 1 ? ' usado no período' : ' usados no período') : 'Nenhum usado no período'),
      cartaoNumero('Rodando agora', fmtN(agora.length), agora.length ? 'Em ' + agentesAgora + (agentesAgora === 1 ? ' agente' : ' agentes') : 'Nenhum agente rodando',
        agora.length ? { tipo: 'c-run', ic: '●' } : null),
      cartaoNumero('Execuções', fmtN(exec), 'Nos últimos ' + n + ' dias'),
      cartaoNumero('Concluídas', fmtN(ok), complOk),
      cartaoNumero('Não concluídas', fmtN(nao), nao ? 'Falhou ' + falhou + ' · Interrompidas ' + inter + ' · Sem sinal ' + semSinal : 'Nenhuma',
        nao ? null : { tipo: 'c-ok', ic: '✓' }),
      cartaoNumero('Horas de trabalho dos agentes', fDur(dur), comDur ? 'Média de ' + fDur(dur / comDur) + ' por execução' : vazioTraco(), { texto: true }),
      cartaoNumero('Horas de uma squad humana (estimativa)', est === null ? null : fDur(est),
        [textoFator ? h('span', { class: 'bloco' }, textoFator) : null, como], { texto: true }));
  }

  // semFator: estimativa.sem_fator do resumo que está na tela (o mesmo do texto do cartão). Os códigos que
  // não estão no catálogo viram linhas de "agente ainda não cadastrado", no fim, na ordem do banco (no máximo 5).
  function janelaComoCalculamos(semFator) {
    const j = janela('Como calculamos as horas de uma squad humana');
    const fechar = botao('Fechar', 'p', () => j.close());
    const semTipo = () => [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr' }, 'sem tipo')];
    const FORA = 'Sem fator: fora da soma';
    const naoCadastrados = [...new Set((semFator || []).filter(c => codigoValido(c) && !agenteDe(c)))].slice(0, 5);
    const catSemFator = catalogo().some(a => !a.fator);
    const linhasCat = catalogo().map(a => h('tr', null, h('td', null, a.nome),
      h('td', null, a.fator && a.familia ? FAMILIAS[a.familia] : semTipo()),
      h('td', { class: 'n' }, a.fator ? '× ' + a.fator : FORA)));
    const linhasPend = naoCadastrados.map(c => h('tr', null,
      h('td', null, h('span', { class: 'mono' }, c), h('span', { class: 'pend-rot' }, h('span', { 'aria-hidden': 'true' }, '⚠ '), 'Ainda não cadastrado')),
      h('td', null, semTipo()), h('td', { class: 'n' }, FORA)));
    const nota = naoCadastrados.length ? 'Agente ainda não cadastrado fica sem fator e fora da soma. Quando for cadastrado, recebe o fator do seu tipo de entrega.'
      : catSemFator ? 'Papel sem fator fica fora da soma.' : null;
    j.trocar('Como calculamos as horas de uma squad humana',
      h('p', null, TEXTO_ESTIMATIVA),
      h('p', null, TEXTO_CONTA),
      h('p', null, TEXTO_PREMISSA),
      h('p', null, TEXTO_NAO_MEDE),
      h('table', { class: 'fatores' },
        h('caption', { class: 'sr' }, 'Tipo de entrega e fator de cada papel'),
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Papel'), h('th', { scope: 'col' }, 'Tipo de entrega'), h('th', { scope: 'col', class: 'n' }, 'Fator'))),
        h('tbody', null, linhasCat, linhasPend)),
      nota ? h('p', { class: 'nota-fora' }, nota) : null,
      h('div', { class: 'botoes' }, fechar));
    fechar.focus();
  }

  function secaoAgora(agora, base) {
    const minDesde = v => { const d = dt(v); return d && base ? Math.max(0, Math.floor((base.getTime() - d.getTime()) / 60000)) : null; };
    const desde = x => {
      const m = minDesde(x.inicio);
      if (m === null) return vazioTraco();
      const ha = 'desde ' + fHora(x.inicio) + ' (há ' + fDur(m * 60) + ')';
      return m >= 120 ? [ha + ' ', h('span', { 'aria-hidden': 'true' }, '⏱ '), '(sem aviso de fim ainda)'] : ha;
    };
    return h('section', { 'aria-labelledby': 'agora-t' }, h('h2', { id: 'agora-t', class: 'titulo-secao' }, 'Agora'),
      agora.length
        ? h('div', { class: 'tabela' }, h('table', { class: 'resp' },
          h('caption', { class: 'sr' }, 'Agentes rodando agora'),
          h('thead', null, h('tr', null, ['Agente', 'Projeto', 'Desde'].map(t => h('th', { scope: 'col' }, t)))),
          // só agente, projeto e início: o "agora" nunca mostra apelido (1.1.2), mesmo que o servidor mande
          h('tbody', null, agora.map(x => h('tr', null,
            h('td', { 'data-r': 'Agente' }, h('span', { class: 'ponto', 'aria-hidden': 'true' }), h('strong', null, nomeAgente(x.agente))),
            h('td', { 'data-r': 'Projeto' }, celProjeto(x, false)),
            h('td', { 'data-r': 'Desde' }, desde(x)))))))
        : h('p', { class: 'muted' }, 'Nenhum agente rodando agora.'));
  }

  function secaoAgentes(linhas, agora, n) {
    const usados = linhas.filter(l => num(l.execucoes) > 0);
    const maxE = usados.reduce((m, l) => Math.max(m, num(l.execucoes)), 0);
    const comBarra = usados.length >= 2;
    const rodandoDe = c => agora.filter(x => x.agente === c).length;
    return h('section', { 'aria-labelledby': 'agentes-t' },
      h('h2', { id: 'agentes-t', class: 'titulo-secao' }, 'Agentes ', h('span', { class: 'muted small' }, 'nos últimos ' + n + ' dias')),
      h('ul', { class: 'agentes' }, linhas.map(l => h('li', null, cartaoAgente(l, rodandoDe(l.agente), comBarra ? maxE : 0, n)))));
  }

  function cartaoAgente(l, rodando, maxE, n) {
    const cat = agenteDe(l.agente);
    const e = num(l.execucoes), ok = num(l.ok), nao = num(l.falhou) + num(l.interrompido) + num(l.sem_sinal);
    const comDur = num(l.com_duracao), dur = num(l.duracao_seg);
    const est = estimativaSeg(l);
    const nome = cat ? cat.nome : String(l.agente);
    const desativado = !!cat && !cat.ativo;
    const tempo = 'Tempo: ' + fDur(dur) + (comDur ? ' · média ' + fDur(dur / comDur) : '');
    const estTxt = 'Estimativa de squad humana: ' + (est === null ? 'sem estimativa' : fDur(est));
    const rotulo = nome + (desativado ? ' (desativado)' : cat ? '' : ' (ainda não cadastrado)') + ': ' + e + (e === 1 ? ' execução' : ' execuções') + ' nos últimos ' + n + ' dias, ' + ok + ' concluídas, ' + nao + ' não concluídas'
      + (rodando ? ', ' + rodando + ' rodando agora' : '') + '. ' + estTxt + '. Ver as execuções.';
    const a = h('a', { class: 'ag' + (rodando ? ' rodando' : '') + (e ? '' : ' zero'), href: '#/registro', 'aria-label': rotulo, 'data-foco': 'ag-' + l.agente });
    a.addEventListener('click', ev => {
      ev.preventDefault();
      // Registro já filtrado pelo agente e pelo período do Fluxo; o resto volta ao padrão (sem apelido)
      S.reg = Object.assign(regPadrao(), { agente: String(l.agente), dias: A().dias });
      ir('#/registro');
    });
    const barra = maxE && e ? h('div', { class: 'barra', 'aria-hidden': 'true' }, h('i')) : null;
    if (barra) barra.firstChild.style.width = Math.max(4, Math.round(e * 100 / maxE)) + '%';
    anexar(a, [
      h('span', { class: 'nome' + (cat ? '' : ' mono') }, nome),
      !cat ? h('span', { class: 'apoio pendente' }, h('span', { 'aria-hidden': 'true' }, '⚠ '), 'Ainda não cadastrado')
        : desativado ? h('span', { class: 'apoio' }, h('span', { class: 'desativado' }, 'Desativado'), cat.apoio ? ' · ' + cat.apoio : '')
          : h('span', { class: 'apoio' }, cat.apoio),
      rodando ? h('span', { class: 'luz' }, rodando > 1 ? 'Rodando: ' + rodando : 'Rodando') : h('span', { class: 'parado' }, 'Parado'),
      h('dl', null,
        h('div', null, h('dt', null, 'Execuções'), h('dd', null, fmtN(e))),
        h('div', null, h('dt', null, 'Concluídas'), h('dd', null, fmtN(ok))),
        h('div', null, h('dt', null, 'Não concluídas'), h('dd', null, fmtN(nao)))),
      barra,
      h('span', { class: 'resumo-cel' }, fmtN(e) + (e === 1 ? ' execução · ' : ' execuções · ') + fDur(dur), h('br'), 'Concluídas ' + ok + ' · Não concluídas ' + nao),
      h('span', { class: 'small tempo' }, tempo),
      h('span', { class: 'small est' }, estTxt),
      h('span', { class: 'small ult' }, e && l.ultima_inicio ? 'Última: ' + dataCurta(l.ultima_inicio) : 'Nenhuma execução no período'),
      h('span', { class: 'ver', 'aria-hidden': 'true' }, 'Ver as execuções →')]);
    return a;
  }

  function secaoPorProjeto(r, n) {
    const ps = (Array.isArray(r.projetos) ? r.projetos : []).filter(x => x && typeof x === 'object' && num(x.execucoes) > 0);
    if (!ps.length) return null;
    const especiais = ps.filter(x => PROJ_ESPECIAL.indexOf(x.projeto) >= 0).map(x => x.projeto);
    const notas = [];
    if (especiais.indexOf('(outro)') >= 0) notas.push(h('p', null, '(outro): o agente rodou numa pasta que não está cadastrada em nenhum projeto.'));
    if (especiais.indexOf('(sem projeto)') >= 0) notas.push(h('p', null, '(sem projeto): o agente rodou fora de uma pasta de projeto (pasta pessoal, raiz ou temporária).'));
    if (notas.length && S.admin) notas.push(h('p', null, 'Para um projeto aparecer pelo nome, cadastre a pasta dele em Administração › Projetos. Vale para as execuções que chegarem depois. ',
      h('a', { href: '#/admin/projetos' }, 'Ir aos projetos')));
    return h('section', { 'aria-labelledby': 'projetos-ativ-t' },
      h('h2', { id: 'projetos-ativ-t', class: 'titulo-secao' }, 'Por projeto ', h('span', { class: 'muted small' }, 'nos últimos ' + n + ' dias')),
      h('div', { class: 'tabela' }, h('table', { class: 'resp' },
        h('caption', { class: 'sr' }, 'Execuções por projeto'),
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Projeto'),
          ['Execuções', 'Concluídas', 'Não concluídas', 'Tempo'].map(t => h('th', { scope: 'col', class: 'n' }, t)), h('th', { scope: 'col' }, 'Última'))),
        h('tbody', null, ps.map(x => h('tr', null,
          h('td', { 'data-r': 'Projeto' }, celProjeto(x, true)),
          h('td', { 'data-r': 'Execuções', class: 'n' }, fmtN(num(x.execucoes))),
          h('td', { 'data-r': 'Concluídas', class: 'n' }, fmtN(num(x.ok))),
          h('td', { 'data-r': 'Não concluídas', class: 'n' }, fmtN(num(x.nao_concluidas))),
          h('td', { 'data-r': 'Tempo', class: 'n' }, fDur(x.duracao_seg)),
          h('td', { 'data-r': 'Última' }, x.ultima_inicio ? dataCurta(x.ultima_inicio) : vazioTraco())))))),
      notas.length ? h('div', { class: 'nota' }, notas) : null);
  }

  // Totais por mês (5.7): só ao clicar, porque cada chamada fica registrada
  function secaoMensal() {
    const a = A();
    const area = h('div');
    const sec = h('section', { 'aria-labelledby': 'mensal-t', hidden: true },
      h('h2', { id: 'mensal-t', class: 'titulo-secao' }, 'Totais por mês'),
      h('p', { class: 'muted small' }, 'Depois de 90 dias, cada execução vira só um número no total do mês, por agente, sem apelido e sem projeto.'),
      area);
    const mostrarBotao = () => area.replaceChildren(botao('Mostrar os totais por mês', '', carregar));
    async function carregar() {
      const tok = S.navTok;
      area.replaceChildren(h('div', { class: 'vazio', 'aria-busy': 'true', role: 'status' }, 'Carregando os totais por mês...'));
      let r;
      try { r = await rpc('atividade_mensal'); } catch (e) {
        if (e === ERRO_SESSAO) return;
        area.replaceChildren(erroCarga('os totais por mês', e, carregar)); return;
      }
      if (tok !== S.navTok) return;
      if (negado(r)) return tratarNegadoAtividade();
      if (!r || !Array.isArray(r.meses)) { area.replaceChildren(erroCarga('os totais por mês', null, carregar)); return; }
      a.mensal = r.meses.filter(x => x && typeof x === 'object' && /^\d{4}-\d{2}$/.test(String(x.mes)));
      desenhar(true);
    }
    function desenhar(focar) {
      const ms = a.mensal;
      if (!ms.length) { area.replaceChildren(h('p', { class: 'muted' }, 'Ainda não há totais por mês.')); return; }
      const desconhecidos = [...new Set(ms.map(x => x.agente).filter(c => !agenteDe(c)))].sort();
      const sel = h('select', { id: 'f-mensal-agente' }, h('option', { value: '' }, 'Todos os agentes'),
        catalogo().map(x => h('option', { value: x.codigo }, x.nome)), desconhecidos.map(c => h('option', { value: String(c) }, String(c))));
      sel.value = a.mensalAgente;
      if (sel.value !== a.mensalAgente) { a.mensalAgente = ''; sel.value = ''; }
      const tab = h('div');
      const tabela = () => {
        const linhas = ms.filter(x => !a.mensalAgente || x.agente === a.mensalAgente);
        const porMes = new Map();
        linhas.forEach(x => {
          const m = porMes.get(x.mes) || { mes: x.mes, parcial: false, execucoes: 0, ok: 0, nao: 0, dur: 0 };
          m.parcial = m.parcial || x.parcial === true;
          m.execucoes += num(x.execucoes); m.ok += num(x.ok); m.nao += num(x.nao_concluidas); m.dur += num(x.duracao_seg);
          porMes.set(x.mes, m);
        });
        const meses = [...porMes.values()].sort((p, q) => (p.mes < q.mes ? 1 : -1)).slice(0, 12);
        if (!meses.length) { tab.replaceChildren(h('p', { class: 'muted' }, 'Nenhuma execução deste agente nos últimos 12 meses.')); return; }
        const rotMes = m => MESES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(0, 4);
        tab.replaceChildren(h('div', { class: 'tabela' }, h('table', { class: 'resp' },
          h('caption', { class: 'sr' }, 'Totais por mês'),
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Mês'), ['Execuções', 'Concluídas', 'Não concluídas', 'Tempo'].map(t => h('th', { scope: 'col', class: 'n' }, t)))),
          h('tbody', null, meses.map(m => h('tr', null,
            h('td', { 'data-r': 'Mês' }, rotMes(m.mes) + (m.parcial ? ' (até hoje)' : '')),
            h('td', { 'data-r': 'Execuções', class: 'n' }, fmtN(m.execucoes)),
            h('td', { 'data-r': 'Concluídas', class: 'n' }, fmtN(m.ok)),
            h('td', { 'data-r': 'Não concluídas', class: 'n' }, fmtN(m.nao)),
            h('td', { 'data-r': 'Tempo', class: 'n' }, fDur(m.dur))))))));
      };
      sel.addEventListener('change', () => { a.mensalAgente = sel.value; tabela(); });
      area.replaceChildren(h('div', { class: 'campo campo-curto' }, h('label', { for: 'f-mensal-agente' }, 'Agente'), sel), tab);
      tabela();
      if (focar) sel.focus();
    }
    if (a.mensal) desenhar(false); else mostrarBotao();
    return sec;
  }

  function comoLer() {
    return h('details', { class: 'criterios como', hidden: true }, h('summary', null, 'Como ler estes números'),
      h('ul', null,
        h('li', null, 'Execução é uma vez em que um agente do plugin trabalhou, do aviso de início ao aviso de fim.'),
        h('li', null, 'O tempo é medido pelo relógio do servidor, do início ao fim. Inclui a espera por ferramentas; não é tempo de trabalho de uma pessoa.'),
        h('li', null, 'Só entram as máquinas com o envio ligado. Avisos recusados por limite de volume não entram.'),
        h('li', null, 'Execução sem aviso de fim por mais de 3 horas passa a "Sem sinal": a máquina pode ter dormido, a sessão pode ter caído ou o aviso de fim não chegou. Ela não entra no tempo.'),
        h('li', null, 'Interrompida quer dizer que a execução foi parada antes do fim, muitas vezes pela própria pessoa.'),
        h('li', null, 'As horas de uma squad humana são uma estimativa por papel, não uma medição: veja "Como calculamos".'),
        h('li', null, 'Esta aba se atualiza sozinha a cada 30 segundos enquanto está aberta e visível. Depois de 15 minutos sem nenhum uso da página, a atualização pausa até você voltar a usá-la.'),
        h('li', null, 'O detalhe de cada execução fica guardado por 90 dias. Depois, só os totais por mês e por agente.')));
  }

  // ---------- aba Registro ----------
  const seloExec = s => h('span', { class: 'selo x-' + (SIT_EXEC[s] ? s : 'sem_sinal') },
    h('span', { 'aria-hidden': 'true' }, SIT_EXEC[s] ? SIT_EXEC[s][1] : '•'), SIT_EXEC[s] ? SIT_EXEC[s][0] : String(s || ''));
  function regEhPadrao(f) {
    const p = regPadrao();
    return f.dias === p.dias && !f.agente && !f.projeto && !f.apelido && f.sit.size === SIT_EXEC_ORDEM.length;
  }
  function regAtivos(f) {
    let n = 0;
    if (f.dias !== 30) n++;
    if (f.agente) n++;
    if (f.projeto) n++;
    if (f.sit.size !== SIT_EXEC_ORDEM.length) n++;
    if (f.apelido) n++;
    return n;
  }
  // projetos do filtro, sem chamada própria: os do gestor, os que vieram com as execuções
  // (projetos_90_dias da primeira página, para quem abre #/registro direto) e os do último Fluxo
  function projetosDoFiltro() {
    const vistos = new Map();
    const add = (id, nome) => { if (typeof id === 'string' && id && !vistos.has(id)) vistos.set(id, typeof nome === 'string' && nome ? nome : id); };
    ((S.meus && S.meus.projetos) || []).forEach(p => add(p.id, p.nome));
    (S.regProjetos || []).forEach(p => add(p.projeto, p.projeto_nome));
    const r = S.ativ && S.ativ.resumo;
    if (r && Array.isArray(r.projetos_90_dias)) r.projetos_90_dias.forEach(p => p && add(p.projeto, p.projeto_nome));
    if (S.reg && S.reg.projeto) add(S.reg.projeto, S.reg.projeto);
    const cad = [...vistos.entries()].filter(([id]) => PROJ_ESPECIAL.indexOf(id) < 0)
      .sort((p, q) => String(p[1]).localeCompare(String(q[1]), 'pt-BR'));
    return cad.concat(PROJ_ESPECIAL.map(x => [x, x]));
  }
  // opções do filtro de agente: o catálogo e os códigos pendentes vistos (no Fluxo e nas linhas do Registro)
  function agentesDoFiltro(linhas) {
    const out = catalogo().map(a => [a.codigo, a.nome]);
    const r = S.ativ && S.ativ.resumo;
    const extra = new Set();
    (linhas || []).forEach(x => { if (x && codigoValido(x.agente) && !agenteDe(x.agente)) extra.add(x.agente); });
    if (r && Array.isArray(r.agentes)) r.agentes.forEach(l => { if (l && typeof l.agente === 'string' && !agenteDe(l.agente)) extra.add(l.agente); });
    if (S.reg && S.reg.agente && !agenteDe(S.reg.agente)) extra.add(S.reg.agente);
    return out.concat([...extra].sort().map(c => [c, c]));
  }

  function montarRegistro(alvo) {
    const f = R();
    const RU = { tok: S.navTok, seq: 0, linhas: [], proximo: null, temMais: false, total: null, em: null, comApelido: false };
    const sel = (id, opcoes, valor) => { const s = h('select', { id }, opcoes.map(([v, t]) => h('option', { value: String(v) }, t))); s.value = String(valor); return s; };
    const per = sel('f-reg-periodo', PERIODOS, f.dias);
    const ag = sel('f-reg-agente', [['', 'Todos os agentes']].concat(agentesDoFiltro()), f.agente);
    const pj = sel('f-reg-projeto', [['', 'Todos os projetos']].concat(projetosDoFiltro()), f.projeto);
    // refaz as opções quando a resposta traz projetos novos, sem mudar a escolha nem o foco
    const refazerProjetos = () => {
      const ops = [['', 'Todos os projetos']].concat(projetosDoFiltro());
      const atuais = [...pj.options].map(o => o.value + '\u0000' + o.textContent).join('\u0001');
      if (ops.map(([v, t]) => v + '\u0000' + t).join('\u0001') === atuais) return;
      const valor = pj.value;
      pj.replaceChildren(...ops.map(([v, t]) => h('option', { value: String(v) }, t)));
      pj.value = valor;
    };
    // refaz as opções de agente quando chega o catálogo ou um código pendente nas linhas
    const refazerAgentes = () => {
      const ops = [['', 'Todos os agentes']].concat(agentesDoFiltro(RU.linhas));
      const atuais = [...ag.options].map(o => o.value + '\u0000' + o.textContent).join('\u0001');
      if (ops.map(([v, t]) => v + '\u0000' + t).join('\u0001') === atuais) return;
      const valor = ag.value || f.agente;
      ag.replaceChildren(...ops.map(([v, t]) => h('option', { value: String(v) }, t)));
      ag.value = valor;
    };
    per.addEventListener('change', () => { f.dias = Number(per.value); carregar(); });
    ag.addEventListener('change', () => { f.agente = ag.value; carregar(); });
    pj.addEventListener('change', () => { f.projeto = pj.value; carregar(); });
    const ficha = s => {
      const inp = h('input', { type: 'checkbox', checked: f.sit.has(s) });
      inp.addEventListener('change', () => { if (inp.checked) f.sit.add(s); else f.sit.delete(s); carregar(); });
      return h('label', { class: 'ficha' }, inp, h('span', null, SIT_EXEC[s][0]));
    };
    const cApelido = campoTexto('Apelido (exato)', { type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', maxlength: '40', value: f.apelido },
      'Use só para atender o pedido do próprio titular ou para conferir se uma instalação está enviando. Escreva o apelido como foi configurado no plugin (maiúsculas e minúsculas não fazem diferença).');
    const formApelido = h('form', { novalidate: true, class: 'form-apelido' }, cApelido, h('button', { type: 'submit', class: 'btn' }, 'Filtrar'));
    formApelido.addEventListener('submit', ev => {
      ev.preventDefault();
      const v = cApelido.input.value.trim();
      if (v && !RE_APELIDO.test(v)) {
        cApelido.erro('Use até 40 letras sem acento, números, ponto, hífen ou sublinhado, sem espaço, começando por letra ou número.');
        cApelido.input.focus();
        return;
      }
      cApelido.erro('');
      cApelido.input.value = v;
      f.apelido = v;
      carregar();
    });
    const filtros = h('div', { class: 'filtros' + (f.aberto ? '' : ' recolhido'), id: 'filtros-reg' },
      h('div', { class: 'campo' }, h('label', { for: 'f-reg-periodo' }, 'Período'), per),
      h('div', { class: 'campo' }, h('label', { for: 'f-reg-agente' }, 'Agente'), ag),
      h('div', { class: 'campo' }, h('label', { for: 'f-reg-projeto' }, 'Projeto'), pj),
      h('fieldset', null, h('legend', null, 'Situação'), h('div', { class: 'fichas' }, SIT_EXEC_ORDEM.map(ficha))),
      formApelido);
    const botFiltros = h('button', { type: 'button', class: 'btn botao-filtros', 'aria-expanded': String(!!f.aberto), 'aria-controls': 'filtros-reg' });
    botFiltros.addEventListener('click', () => {
      f.aberto = !f.aberto;
      filtros.classList.toggle('recolhido', !f.aberto);
      botFiltros.setAttribute('aria-expanded', String(f.aberto));
    });
    const limpar = botao('Limpar filtros', 'discreto', () => limparTudo());
    const faixaApelido = h('div');
    const contador = h('p', { class: 'contador', 'aria-live': 'polite' });
    const lista = h('div');
    const blocoFiltros = h('div', null, h('div', { class: 'botoes' }, botFiltros), filtros, h('div', null, limpar));
    anexar(alvo, [h('h2', { class: 'titulo-secao primeiro' }, 'Registro de execuções'), avisoAutoria(), blocoFiltros, faixaApelido, contador, lista]);

    function limparTudo() {
      S.reg = Object.assign(regPadrao(), { aberto: f.aberto });
      alvo.replaceChildren();
      montarRegistro(alvo);
    }
    function tirarApelido() {
      f.apelido = ''; cApelido.input.value = ''; cApelido.erro('');
      carregar();
      cApelido.input.focus();
    }
    function cabecalhos() {
      limpar.hidden = regEhPadrao(f);
      botFiltros.textContent = 'Filtros (' + regAtivos(f) + ' ativos)';
      faixaApelido.replaceChildren();
      if (f.apelido) {
        const acoes = h('div', { class: 'acao' }, botao('Tirar o filtro de apelido', 'discreto', tirarApelido),
          S.admin ? botao('Apagar as execuções deste apelido', 'perigo', () => janelaApagarApelido(f.apelido, () => carregar())) : null);
        faixaApelido.append(h('div', { class: 'faixa' }, h('span', { class: 'ic', 'aria-hidden': 'true' }, 'ℹ'),
          h('div', null, h('p', null, 'Mostrando só as execuções com o apelido ', h('strong', null, f.apelido),
            '. Este filtro serve para atender o titular ou conferir uma instalação, não para acompanhar uma pessoa. A consulta fica registrada.'), acoes)));
      }
    }
    function textoContador() {
      // com apelido, nenhuma contagem (1.1.3), nem que o servidor mande o total
      if (f.apelido) return 'Execuções com o apelido ' + f.apelido + ', da mais recente para a mais antiga.';
      if (typeof RU.total === 'number') return 'Mostrando ' + fmtN(RU.linhas.length) + ' de ' + fmtN(RU.total) + (RU.total === 1 ? ' execução' : ' execuções');
      return 'Mostrando ' + fmtN(RU.linhas.length) + (RU.linhas.length === 1 ? ' execução' : ' execuções');
    }
    // a coluna Apelido só existe com o filtro de apelido aplicado na consulta que trouxe as linhas
    function linha(x) {
      const fimMesmoDia = x.fim && x.inicio && fData(x.fim) === fData(x.inicio);
      let dur;
      if (x.situacao === 'rodando') {
        const d = dt(x.inicio), base = RU.em;
        dur = d ? 'há ' + fDur(Math.max(0, Math.floor((base.getTime() - d.getTime()) / 60000)) * 60) : vazioTraco();
      } else if (x.situacao === 'sem_sinal' || x.duracao_seg === null || x.duracao_seg === undefined) dur = vazioTraco();
      else dur = fDur(x.duracao_seg);
      const fim = x.situacao === 'rodando' || x.situacao === 'sem_sinal' || !x.fim ? vazioTraco() : (fimMesmoDia ? fHora(x.fim) : fDMH(x.fim));
      return h('tr', { tabindex: '-1' },
        h('td', { 'data-r': 'Início' }, x.inicio ? fDMH(x.inicio) : vazioTraco()),
        h('td', { 'data-r': 'Agente' }, nomeAgente(x.agente)),
        h('td', { 'data-r': 'Projeto' }, celProjeto(x, false)),
        RU.comApelido ? h('td', { 'data-r': 'Apelido' }, typeof x.apelido === 'string' && x.apelido ? x.apelido : h('span', { class: 'muted' }, 'sem apelido')) : null,
        h('td', { 'data-r': 'Situação' }, seloExec(x.situacao)),
        h('td', { 'data-r': 'Duração' }, dur),
        h('td', { 'data-r': 'Fim' }, fim));
    }
    function desenharLista(novasDesde) {
      contador.textContent = textoContador();
      if (!RU.linhas.length) {
        contador.textContent = '';
        const r = S.ativ && S.ativ.resumo;
        if (regEhPadrao(f) && r && r.envio && !r.envio.ultimo_aviso_em) {
          blocoFiltros.hidden = true;
          lista.replaceChildren(vazioNuncaAtividade());
          return;
        }
        if (f.apelido) {
          lista.replaceChildren(vazio('Nenhuma execução com o apelido ' + f.apelido + ' neste período e com estes filtros. Confira a grafia ou escolha os últimos 90 dias.',
            botao('Tirar o filtro de apelido', '', tirarApelido)));
        } else if (regEhPadrao(f)) {
          lista.replaceChildren(vazio('Nenhuma execução nos últimos ' + f.dias + ' dias.',
            botao('Ver os últimos 90 dias', '', () => { f.dias = 90; per.value = '90'; carregar(); })));
        } else lista.replaceChildren(vazio('Nenhuma execução com estes filtros.', botao('Limpar filtros', '', limparTudo)));
        return;
      }
      blocoFiltros.hidden = false;
      let corpo = lista.querySelector('tbody');
      if (novasDesde === undefined || !corpo) {
        corpo = h('tbody');
        lista.replaceChildren(h('div', { class: 'tabela' }, h('table', { class: 'resp reg' },
          h('caption', { class: 'sr' }, 'Execuções, da mais recente para a mais antiga'),
          h('thead', null, h('tr', null, ['Início', 'Agente', 'Projeto'].concat(RU.comApelido ? ['Apelido'] : [], ['Situação', 'Duração', 'Fim']).map(t => h('th', { scope: 'col' }, t)))),
          corpo)));
        RU.linhas.forEach(x => corpo.append(linha(x)));
      } else RU.linhas.slice(novasDesde).forEach(x => corpo.append(linha(x)));
      const velho = lista.querySelector('.mais');
      if (velho) velho.remove();
      if (RU.temMais) {
        const mais = botao('Mostrar mais 100', 'mais', () => ocupado(mais, 'Carregando...', () => carregar(true)));
        lista.append(mais);
      }
      if (novasDesde !== undefined) { const tr = corpo.children[novasDesde]; if (tr) tr.focus(); }
    }
    async function carregar(mais) {
      if (RU.tok !== S.navTok) return;
      cabecalhos();
      const seq = ++RU.seq;
      if (!f.sit.size) {
        // nenhuma situação marcada: nada a pedir ao servidor
        RU.linhas = []; RU.temMais = false; RU.total = 0;
        desenharLista();
        return;
      }
      if (!mais) { contador.textContent = ''; lista.replaceChildren(h('div', { class: 'vazio', 'aria-busy': 'true' }, 'Carregando as execuções...')); }
      const args = {
        p_dias: f.dias, p_agente: f.agente || null, p_projeto: f.projeto || null,
        p_situacoes: f.sit.size === SIT_EXEC_ORDEM.length ? null : SIT_EXEC_ORDEM.filter(s => f.sit.has(s)),
        p_apelido: f.apelido || null, p_cursor: mais ? RU.proximo : null, p_limite: 100
      };
      let r;
      try { r = await rpc('atividade_execucoes', args); } catch (e) {
        if (e === ERRO_SESSAO || RU.tok !== S.navTok || seq !== RU.seq) return;
        if (mais) { avisar(msgCarga('mais execuções', e), true); return; }
        lista.replaceChildren(erroCarga('as execuções', e, () => carregar())); return;
      }
      if (RU.tok !== S.navTok || seq !== RU.seq) return;
      if (negado(r)) return tratarNegadoAtividade();
      if (r && r.erro === 'dados_invalidos' && f.apelido) {
        // o servidor recusou o apelido: a lista volta sem o filtro e o campo mostra o erro
        f.apelido = '';
        carregar();
        cApelido.erro('O apelido não está num formato aceito. Confira a grafia.');
        cApelido.input.focus();
        return;
      }
      if (!r || typeof r !== 'object' || r.erro || !Array.isArray(r.execucoes)) {
        if (mais) { avisar(msgCarga('mais execuções', null), true); return; }
        lista.replaceChildren(erroCarga('as execuções', null, () => carregar())); return;
      }
      RU.em = new Date();
      if (!mais) RU.comApelido = !!args.p_apelido;
      // a primeira página traz o catálogo (nomes e filtro de agente para quem abre o Registro direto)
      if (!mais && Array.isArray(r.catalogo)) { S.catalogo = lerCatalogo(r.catalogo); refazerAgentes(); }
      if (Array.isArray(r.projetos_90_dias)) {
        S.regProjetos = r.projetos_90_dias.filter(p => p && typeof p === 'object' && typeof p.projeto === 'string')
          .map(p => ({ projeto: p.projeto, projeto_nome: typeof p.projeto_nome === 'string' ? p.projeto_nome : null }));
        refazerProjetos();
      }
      // sem o filtro de apelido, nenhuma linha guarda o apelido, nem que o servidor mande (segunda trava)
      const novas = r.execucoes.filter(x => x && typeof x === 'object').map(x => (RU.comApelido ? x : Object.assign({}, x, { apelido: undefined })));
      const antes = mais ? RU.linhas.length : undefined;
      RU.linhas = mais ? RU.linhas.concat(novas) : novas;
      RU.temMais = r.tem_mais === true && typeof r.proximo === 'string' && r.proximo !== '';
      RU.proximo = RU.temMais ? r.proximo : null;
      if (!mais) RU.total = f.apelido ? null : (typeof r.total === 'number' ? r.total : null);
      refazerAgentes();
      desenharLista(antes);
    }
    carregar();
  }

  // Apagar as execuções de um apelido (7.3): só administrador, a pedido do titular. Nenhuma quantidade.
  function janelaApagarApelido(apelido, depois) {
    const tit = 'Apagar as execuções de ' + apelido + '?';
    const j = janela(tit);
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const idMotivo = novoId('motivo');
    const cConf = campoTexto('Para confirmar, digite o apelido', { type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', maxlength: '40' });
    const ok = botao('Apagar as execuções', 'perigo', () => ocupado(ok, 'Apagando...', async () => {
      msg.textContent = '';
      let r;
      try { r = await rpc('adm_atividade_apagar_apelido', { p_apelido: apelido }, true); } catch (e) {
        if (e === ERRO_SESSAO) { j.close(); return; }
        msg.textContent = msgGravar('apagar as execuções', e); return;
      }
      if (negado(r)) { j.close(); return tratarNegado('admin'); }
      if (r && r.ok === true) { j.close(); avisar('Execuções do apelido ' + apelido + ' apagadas.'); depois(); return; }
      if (r && r.ok === false) { msg.textContent = 'Nenhuma execução com este apelido para apagar. Confira a grafia.'; return; }
      if (r && r.erro === 'dados_invalidos') { msg.textContent = 'O apelido não está num formato aceito. Confira a grafia.'; return; }
      msg.textContent = msgGravar('apagar as execuções', null);
    }), { disabled: true, 'aria-describedby': idMotivo });
    const motivo = h('p', { class: 'small muted', id: idMotivo }, 'Digite o apelido exatamente como no filtro.');
    const igual = () => cConf.input.value.trim().toLowerCase() === apelido.trim().toLowerCase();
    cConf.input.addEventListener('input', () => {
      const bate = igual();
      ok.disabled = !bate;
      motivo.hidden = bate;
    });
    j.trocar(tit,
      h('p', null, 'Apaga todas as execuções guardadas com este apelido, dos últimos 90 dias, em todos os agentes, projetos e situações (os outros filtros não valem aqui). Os totais por mês já fechados não têm apelido e não mudam. Não dá para desfazer.'),
      faixa('atencao', '⚠', 'Atenda só a pedido de quem usa este apelido. Os registros não têm prova de autoria: apagar não confirma nem nega que as execuções sejam dessa pessoa.'),
      cConf, motivo, msg,
      h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
    cConf.input.focus();
  }

  // ---------------------------------------------------------------------
  // T6. Backlog do projeto
  // ---------------------------------------------------------------------
  function filtrosDe(id) {
    if (!S.filtros[id]) S.filtros[id] = filtroPadrao();
    return S.filtros[id];
  }
  function filtroPadrao() {
    return { grupo: '', prio: new Set(['1', '2', '3', '0']), sit: new Set(['aberto', 'andamento', 'aguardando', 'vigiar']), soSumidos: false, aberto: false };
  }
  function ePadrao(f) {
    const p = filtroPadrao();
    return f.grupo === '' && !f.soSumidos && f.prio.size === 4 && f.sit.size === p.sit.size && [...p.sit].every(s => f.sit.has(s));
  }
  function nAtivos(f) {
    const p = filtroPadrao();
    let n = 0;
    if (f.grupo) n++;
    if (f.prio.size !== 4) n++;
    if (!(f.sit.size === p.sit.size && [...p.sit].every(s => f.sit.has(s)))) n++;
    if (f.soSumidos) n++;
    return n;
  }
  const passaFiltro = (f, i) => (!f.grupo || i.grupo === f.grupo) && f.prio.has(i.prioridade ? String(i.prioridade) : '0')
    && f.sit.has(i.situacao) && (!f.soSumidos || i.sumiu);

  async function telaBacklog(id, aba) {
    const tok = S.navTok;
    if (S.proj !== id || !S.dados) {
      S.proj = id; S.dados = null; S.sinc = null;
      pagina('projetos', 'Backlog', carregando('Carregando o backlog...'));
      let d;
      try { d = await rpc('backlog', { p_projeto: id }); } catch (e) {
        S.proj = null;
        if (e === ERRO_SESSAO) return;
        return pagina('projetos', 'Backlog', erroCarga('o backlog', e, () => telaBacklog(id, aba)));
      }
      if (tok !== S.navTok) return;
      if (negado(d)) { S.proj = null; return tratarNegado('projeto'); }
      if (!d || !d.projeto) {
        S.proj = null;
        return pagina('projetos', 'Projeto não encontrado', vazio('Não encontramos este projeto. Ele pode ter sido desativado. Volte à lista de projetos.', h('a', { href: '#/' }, 'Ver os projetos')));
      }
      d.itens = Array.isArray(d.itens) ? d.itens : [];
      d.passos = Array.isArray(d.passos) ? d.passos : [];
      S.dados = d;
    }
    montarBacklog(aba);
  }

  function hashAba(id, aba) { return '#/projeto/' + id + (aba === 'itens' ? '' : '/' + aba); }

  function montarBacklog(aba) {
    const d = S.dados, p = d.projeto, c = d.copia || {};
    const u = c.ultima_copia;
    const apoio = [];
    if (p.atualizado_no_arquivo) apoio.push('Arquivo atualizado em ' + p.atualizado_no_arquivo);
    if (u && u.em) apoio.push('Cópia de ' + fDH(u.em));
    const linhaApoio = h('p', { class: 'muted small' }, apoio.join(' · '));
    if (u && u.commit) linhaApoio.append(apoio.length ? ' · ' : '', 'commit ', h('span', { class: 'mono', title: u.commit }, commit7(u.commit)));
    if (!u) linhaApoio.append('Ainda sem cópia');

    const ABAS = [['itens', 'Itens (' + d.itens.length + ')'], ['passos', 'Próximos passos (' + d.passos.length + ')'], ['diario', 'Diário']];
    const lista = h('div', { role: 'tablist', class: 'abas', 'aria-label': 'Partes do backlog' });
    ABAS.forEach(([k, t], idx) => {
      const b = h('button', { type: 'button', role: 'tab', id: 'aba-' + k, 'aria-selected': String(k === aba), 'aria-controls': 'painel-aba', tabindex: k === aba ? '0' : '-1' }, t);
      b.addEventListener('click', () => { S.focarAba = true; ir(hashAba(p.id, k)); });
      b.addEventListener('keydown', ev => {
        let j = null;
        if (ev.key === 'ArrowRight') j = (idx + 1) % ABAS.length;
        else if (ev.key === 'ArrowLeft') j = (idx + ABAS.length - 1) % ABAS.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = ABAS.length - 1;
        if (j === null) return;
        ev.preventDefault(); S.focarAba = true; ir(hashAba(p.id, ABAS[j][0]));
      });
      lista.append(b);
    });
    const painelAba = h('div', { role: 'tabpanel', id: 'painel-aba', 'aria-labelledby': 'aba-' + aba });
    const crit = Array.isArray(p.criterios) && p.criterios.length
      ? h('details', { class: 'criterios' }, h('summary', null, 'O que cada prioridade quer dizer neste projeto'),
        h('ul', null, p.criterios.map(x => h('li', { class: 'pre' }, 'P' + x.nivel + ': ' + (x.texto || '')))))
      : null;
    const exportar = botao('Exportar', '', () => abrirExportar());
    pagina('projetos', p.nome,
      h('nav', { class: 'trilha', 'aria-label': 'Trilha' }, h('ol', null, h('li', null, h('a', { href: '#/' }, 'Visão geral')), h('li', null, h('span', { 'aria-current': 'page' }, p.nome)))),
      h('div', { class: 'cab' }, h('div', null, h('h1', null, p.nome), linhaApoio), exportar),
      faixasCopia(d), crit, lista, painelAba);
    if (aba === 'itens') montarItens(painelAba);
    else if (aba === 'passos') montarPassos(painelAba);
    else montarDiario(painelAba);
    if (S.focarAba) { S.focarAba = false; const t = document.getElementById('aba-' + aba); if (t) t.focus(); }
  }

  function faixasCopia(d) {
    const c = d.copia || {}, a = alertas(c), out = [], id = d.projeto.id;
    const t = c.ultima_tentativa;
    if (a.indexOf('ultima_copia_recusada') >= 0 && t) {
      const ant = c.ultima_copia && c.ultima_copia.em;
      out.push(faixa('atencao', '⚠', 'A última cópia foi recusada em ' + fDM(t.em) + ' ' + fHora(t.em) + ': ' + fraseMotivo(t.motivo) + '. '
        + (ant ? 'O que você vê aqui é a cópia anterior, de ' + fDM(ant) + '. ' : '') + 'O Product Owner precisa corrigir o arquivo.',
        h('a', { href: hashAba(id, 'diario') }, 'Ver o diário')));
    }
    if (a.indexOf('sem_copia') >= 0) out.push(faixa('info', 'ℹ', 'Este projeto ainda não recebeu nenhuma cópia do backlog.'));
    if (a.indexOf('itens_sumidos') >= 0) {
      const n = d.itens.filter(i => i.sumiu).length;
      const f = filtrosDe(id);
      const acao = f.soSumidos
        ? botao('Mostrar todos', 'discreto', () => { f.soSumidos = false; ir(hashAba(id, 'itens')); })
        : botao('Mostrar só esses', 'discreto', () => { f.soSumidos = true; ir(hashAba(id, 'itens')); });
      out.push(faixa('atencao', '⚠', n + (n === 1 ? ' item sumiu do arquivo. Ele continua aqui, marcado, até voltar.' : ' itens sumiram do arquivo. Eles continuam aqui, marcados, até voltarem.')
        + ' Confira com o Product Owner se ' + (n === 1 ? 'foi apagado' : 'foram apagados') + ' por engano.', acao));
    }
    if (parado(c)) out.push(faixa('info', 'ℹ', 'O arquivo não muda há ' + c.dias_desde_ultima_copia + ' dias. Se o backlog foi alterado nesse tempo, a automação pode estar desligada no repositório.'));
    return out;
  }

  // Selos
  const seloSit = s => h('span', { class: 'selo s-' + (SIT[s] ? s : 'aberto') }, h('span', { 'aria-hidden': 'true' }, SIT[s] ? SIT[s][1] : '○'), rotSit(s));
  const seloPrio = p => p
    ? h('span', { class: 'selo p' + p }, h('span', { 'aria-hidden': 'true' }, 'P' + p), h('span', { class: 'sr' }, 'Prioridade ' + p))
    : h('span', { class: 'selo p0' }, 'Sem prioridade');
  const seloSeg = () => h('span', { class: 'selo seg' }, h('span', { 'aria-hidden': 'true' }, '🔒'), 'Segurança');
  const seloSumiu = () => h('span', { class: 'selo sumiu' }, h('span', { 'aria-hidden': 'true' }, '⚠'), 'Sumiu do arquivo');
  const valor = v => (v === null || v === undefined || v === '' ? vazioTraco() : String(v));

  function montarItens(alvo) {
    const d = S.dados, id = d.projeto.id, f = filtrosDe(id), itens = d.itens;
    if (!itens.length) {
      const semCopia = alertas(d.copia).indexOf('sem_copia') >= 0;
      const caminho = d.projeto.caminho || 'docs/backlog.md';
      alvo.append(vazio(semCopia
        ? 'Este projeto ainda não recebeu a cópia do backlog. Ela chega no próximo merge que mudar o ' + caminho + ' no ramo oficial, ou quando alguém rodar o reenvio manual da automação.'
        : 'O backlog deste projeto não tem itens.'));
      return;
    }
    const grupos = [];
    const contagem = Object.create(null);
    itens.forEach(i => { if (!(i.grupo in contagem)) { contagem[i.grupo] = 0; grupos.push(i.grupo); } contagem[i.grupo]++; });
    if (f.grupo && !(f.grupo in contagem)) f.grupo = '';

    const sel = h('select', { id: 'f-grupo' }, h('option', { value: '' }, 'Todos os grupos'),
      grupos.map(g => h('option', { value: g, selected: g === f.grupo }, g + ' (' + contagem[g] + ')')));
    sel.value = f.grupo;
    sel.addEventListener('change', () => { f.grupo = sel.value; atualizar(); });
    const ficha = (conj, valorF, rot, aria) => {
      const inp = h('input', { type: 'checkbox', checked: conj.has(valorF), 'aria-label': aria || null });
      inp.addEventListener('change', () => { if (inp.checked) conj.add(valorF); else conj.delete(valorF); atualizar(); });
      return h('label', { class: 'ficha' }, inp, h('span', null, rot));
    };
    const filtros = h('div', { class: 'filtros' + (f.aberto ? '' : ' recolhido'), id: 'filtros' },
      h('div', { class: 'campo' }, h('label', { for: 'f-grupo' }, 'Grupo'), sel),
      h('fieldset', null, h('legend', null, 'Prioridade'), h('div', { class: 'fichas' },
        ficha(f.prio, '1', 'P1', 'Prioridade 1'), ficha(f.prio, '2', 'P2', 'Prioridade 2'), ficha(f.prio, '3', 'P3', 'Prioridade 3'), ficha(f.prio, '0', 'Sem prioridade'))),
      h('fieldset', null, h('legend', null, 'Situação'), h('div', { class: 'fichas' }, SIT_ORDEM.map(s => ficha(f.sit, s, rotSit(s))))));
    const limpar = botao('Limpar filtros', 'discreto', () => { S.filtros[id] = Object.assign(filtroPadrao(), { aberto: f.aberto }); montarBacklog('itens'); });
    const botFiltros = h('button', { type: 'button', class: 'btn botao-filtros', 'aria-expanded': String(!!f.aberto), 'aria-controls': 'filtros' });
    botFiltros.addEventListener('click', () => {
      f.aberto = !f.aberto;
      filtros.classList.toggle('recolhido', !f.aberto);
      botFiltros.setAttribute('aria-expanded', String(f.aberto));
    });
    const contador = h('p', { class: 'contador', 'aria-live': 'polite' });
    const listaEl = h('div');
    const atualizar = () => {
      const vis = itens.filter(i => passaFiltro(f, i));
      contador.textContent = 'Mostrando ' + vis.length + ' de ' + itens.length + ' itens';
      limpar.hidden = ePadrao(f);
      botFiltros.textContent = 'Filtros (' + nAtivos(f) + ' ativos)';
      if (!vis.length) {
        listaEl.replaceChildren(vazio('Nenhum item com estes filtros.', botao('Limpar filtros', '', () => { S.filtros[id] = Object.assign(filtroPadrao(), { aberto: f.aberto }); montarBacklog('itens'); })));
        return;
      }
      const blocos = [];
      grupos.forEach(g => {
        const doGrupo = vis.filter(i => i.grupo === g);
        if (!doGrupo.length) return;
        blocos.push(h('section', { class: 'grupo-itens', 'aria-label': g },
          h('h2', { class: 'grupo-t' }, g + ' (' + doGrupo.length + ')'),
          h('div', { class: 'cab-tab', 'aria-hidden': 'true' }, h('span', null, 'Id'), h('span', null, 'Título'), h('span', null, 'Prioridade'), h('span', null, 'Situação'), h('span', null, 'Prazo'), h('span', null, 'Depende de')),
          h('ul', { class: 'itens' }, doGrupo.map(i => h('li', null, linhaItem(i))))));
      });
      listaEl.replaceChildren(...blocos);
    };
    anexar(alvo, [h('div', { class: 'botoes' }, botFiltros), filtros, h('div', null, limpar), contador, listaEl]);
    atualizar();
  }

  function linhaItem(i) {
    const seg = i.classe === 'seguranca';
    const prazo = i.situacao === 'concluido' && i.concluido_em ? 'Concluído em ' + i.concluido_em : i.prazo;
    const b = h('button', { type: 'button', class: 'item' + (i.sumiu ? ' sumiu-i' : ''), 'data-item': '' },
      h('span', { class: 'mono c-id' }, i.id),
      // título como bloco e os selos numa linha abaixo, na mesma célula (não disputam largura com o título)
      h('span', { class: 'c-t' }, h('span', { class: 't' }, i.titulo), (seg || i.sumiu) ? ' ' : null, (seg || i.sumiu) ? h('span', { class: 'selos-t' }, seg ? seloSeg() : null, i.sumiu ? seloSumiu() : null) : null),
      h('span', { class: 'c-sel' }, seloPrio(i.prioridade)),
      h('span', { class: 'c-sel' }, seloSit(i.situacao)),
      h('span', { class: 'small' }, h('span', { class: 'rot-m muted' }, 'Prazo: '), valor(prazo)),
      h('span', { class: 'small col-dep' }, valor(i.depende_de)));
    b.addEventListener('click', () => abrirItem(i, b));
    b.itemRef = i;
    return b;
  }

  // Campos que um item de segurança pode mostrar (o banco já tira o resto; aqui é a segunda trava)
  const CAMPOS_SEG = new Set(['id', 'grupo', 'titulo', 'prioridade', 'prazo', 'situacao', 'depende_de', 'concluido_em', 'classe', 'sumiu']);
  function semDetalheSeg(i) {
    if (i.classe !== 'seguranca') return i;
    const o = {};
    Object.keys(i).forEach(k => { if (CAMPOS_SEG.has(k)) o[k] = i[k]; });
    return o;
  }

  // ---------------------------------------------------------------------
  // T7. Detalhe do item (painel lateral)
  // ---------------------------------------------------------------------
  let painelAberto = null;
  function escPainel(ev) {
    if (ev.key === 'Escape' && painelAberto && !document.querySelector('dialog[open]')) { ev.preventDefault(); fecharPainel(true); }
  }
  function fecharPainel(devolverFoco) {
    const p = document.getElementById('painel-item');
    if (!p) return;
    const origem = painelAberto && painelAberto.origem;
    p.remove();
    document.body.classList.remove('com-painel');
    document.removeEventListener('keydown', escPainel);
    document.querySelectorAll('.item[aria-current]').forEach(x => x.removeAttribute('aria-current'));
    painelAberto = null;
    if (devolverFoco && origem && origem.isConnected) origem.focus();
  }
  function abrirItem(item, origem) {
    const i = semDetalheSeg(item);
    let p = document.getElementById('painel-item');
    if (!p) {
      p = h('aside', { id: 'painel-item', class: 'painel', 'aria-labelledby': 'painel-t' });
      document.body.append(p);
      document.addEventListener('keydown', escPainel);
    }
    document.body.classList.add('com-painel');
    document.querySelectorAll('.item[aria-current]').forEach(x => x.removeAttribute('aria-current'));
    if (origem) origem.setAttribute('aria-current', 'true');
    if (!origem) origem = [...document.querySelectorAll('.item')].find(x => x.itemRef === item) || null;
    painelAberto = { item, origem };
    const seg = i.classe === 'seguranca';
    const campos = [
      ['Grupo', i.grupo], ['Situação no arquivo', i.situacao_texto], ['Prioridade', i.prioridade ? 'P' + i.prioridade : null],
      ['Motivo da prioridade', i.prioridade_motivo], ['Prazo', i.prazo], ['Depende de', i.depende_de], ['Origem', i.origem],
      ['Descrição', i.descricao], ['Concluído em', i.concluido_em], ['Referência', i.referencia]
    ].filter(x => x[1] !== null && x[1] !== undefined && x[1] !== '');
    const dl = h('dl', null, campos.map(([r, v]) => [h('dt', null, r), h('dd', null, String(v))]));
    const histArea = h('div', { 'aria-live': 'polite' });
    const btnHist = botao('Mostrar o histórico', '', () => carregarHistorico());
    async function carregarHistorico() {
      histArea.replaceChildren(carregando('Carregando o histórico...'));
      btnHist.hidden = true;
      let r;
      try { r = await rpc('historico_item', { p_projeto: S.proj, p_item: item.id }); } catch (e) {
        if (e === ERRO_SESSAO) return;
        (histArea.replaceChildren(), anexar(histArea, [h('div', { role: 'alert' }, h('p', null, msgCarga('o histórico', e)), botao('Tentar de novo', '', carregarHistorico))]));
        return;
      }
      if (negado(r)) { fecharPainel(false); return tratarNegado('projeto'); }
      const hs = (r && r.historico) || [];
      if (!hs.length) { histArea.replaceChildren(h('p', { class: 'muted' }, 'Nenhuma mudança registrada para este item nos últimos 12 meses.')); return; }
      (histArea.replaceChildren(), anexar(histArea, [h('ul', { class: 'hist' }, hs.map(x => h('li', null,
        h('span', { class: 'muted small' }, fDH(x.em) + ' · '), fraseHistorico(x),
        x.commit ? [' · commit ', h('span', { class: 'mono', title: x.commit }, commit7(x.commit))] : null)))]));
    }
    const fechar = h('button', { type: 'button', class: 'btn so-comp', 'aria-label': 'Fechar o item', onclick: () => fecharPainel(true) }, '✕');
    const voltar = h('button', { type: 'button', class: 'btn so-cel', onclick: () => fecharPainel(true) }, 'Voltar ao backlog');
    const tit = h('h2', { id: 'painel-t', tabindex: '-1' }, i.titulo);
    (p.replaceChildren(), anexar(p, [
      h('div', { class: 'topo' }, voltar, h('span', { class: 'mono' }, i.id), fechar),
      tit,
      h('div', { class: 'selos' }, seloSit(i.situacao), seloPrio(i.prioridade), seg ? seloSeg() : null, i.sumiu ? seloSumiu() : null),
      seg ? faixa('info', '🔒', 'Item de segurança: aqui aparecem só o título neutro, a prioridade, o prazo e a situação. O detalhe fica no repositório do projeto, com acesso restrito.') : null,
      i.sumiu ? faixa('atencao', '⚠', 'Este item não está mais no arquivo. Ele continua aqui como alerta até voltar ao arquivo. Confira com o Product Owner se foi apagado por engano.') : null,
      dl,
      h('section', { 'aria-labelledby': 'hist-t' }, h('h3', { id: 'hist-t' }, 'Histórico'), btnHist, histArea)]));
    tit.focus();
  }
  function fraseHistorico(x) {
    const sitT = v => rotSit(v) || 'sem situação';
    const prioT = v => (v === null || v === undefined || v === '' ? 'sem prioridade' : 'P' + v);
    switch (x.campo) {
      case 'novo': return 'Entrou no backlog como ' + sitT(x.novo) + '.';
      case 'situacao': return 'Situação: ' + sitT(x.anterior) + ' → ' + sitT(x.novo) + '.';
      case 'prioridade': return 'Prioridade: ' + prioT(x.anterior) + ' → ' + prioT(x.novo) + '.';
      case 'prazo': return 'O prazo mudou.';
      case 'titulo': return 'O título mudou.';
      case 'grupo': return 'Mudou de grupo: ' + (x.anterior || '') + ' → ' + (x.novo || '') + '.';
      case 'classe': return x.novo === 'seguranca' ? 'Passou a ser item de segurança.' : 'Deixou de ser item de segurança.';
      case 'sumiu': return String(x.novo) === 'true' ? 'Sumiu do arquivo.' : 'Voltou ao arquivo.';
      default: return 'Mudança registrada.';
    }
  }

  // Próximos passos
  function montarPassos(alvo) {
    const d = S.dados;
    if (!d.passos.length) { alvo.append(vazio('O backlog deste projeto não tem próximos passos recomendados.')); return; }
    const porId = ref => d.itens.find(i => i.id === ref);
    anexar(alvo, [h('ol', { class: 'passos' }, d.passos.map(s => {
      const seg = s.classe === 'seguranca';
      const alvoItem = s.item_ref ? porId(s.item_ref) : null;
      const ver = alvoItem ? botao('Ver o item ' + s.item_ref, 'discreto', () => abrirItem(alvoItem, null)) : null;
      return h('li', null, seg
        ? [seloSeg(), ' ', 'Passo ligado a um item de segurança. O detalhe está no repositório.', ver ? [' ', ver] : null]
        : [h('span', { class: 'pre' }, s.texto || ''), ver ? [' ', ver] : null]);
    }))]);
  }

  // ---------------------------------------------------------------------
  // T8. Diário das sincronizações
  // ---------------------------------------------------------------------
  async function montarDiario(alvo) {
    const id = S.proj, tok = S.navTok;
    alvo.append(h('p', { class: 'muted' }, 'Cada vez que o ' + (S.dados.projeto.caminho || 'docs/backlog.md') + ' muda no ramo oficial, a automação do repositório envia uma cópia. Aqui estão as 50 tentativas mais recentes; o diário guarda 12 meses.'));
    const area = h('div');
    const atualizar = botao('Atualizar', 'discreto', () => { S.sinc = null; carregar(); });
    alvo.append(atualizar, area);
    async function carregar() {
      if (!S.sinc) {
        area.replaceChildren(carregando('Carregando o diário...'));
        let r;
        try { r = await rpc('sincronizacoes', { p_projeto: id }); } catch (e) {
          if (e === ERRO_SESSAO) return;
          area.replaceChildren(erroCarga('o diário', e, carregar)); return;
        }
        if (tok !== S.navTok) return;
        if (negado(r)) return tratarNegado('projeto');
        S.sinc = (r && r.sincronizacoes) || [];
      }
      const ss = S.sinc;
      if (!ss.length) { area.replaceChildren(vazio('Ainda não chegou nenhuma cópia deste projeto.')); return; }
      const RES = { aceita: ['Aceita', '✓', 'r-ok'], sem_mudanca: ['Sem mudança', '=', 'r-igual'], recusada: ['Recusada', '✕', 'r-rec'] };
      const ORI = { push: 'Mudança no ramo oficial', workflow_dispatch: 'Reenvio manual' };
      (area.replaceChildren(), anexar(area, [h('table', { class: 'resp' },
        h('caption', { class: 'sr' }, 'Diário das sincronizações'),
        h('thead', null, h('tr', null, ['Data', 'Resultado', 'Origem', 'Commit', 'Números ou motivo'].map(t => h('th', { scope: 'col' }, t)))),
        h('tbody', null, ss.map(s => {
          const r = RES[s.resultado] || [s.resultado, '•', ''];
          const num = s.resultado === 'recusada'
            ? 'Motivo: ' + fraseMotivo(s.motivo)
            : (s.lidos ?? 0) + ' itens lidos · ' + (s.novos ?? 0) + ' novos · ' + (s.alterados ?? 0) + ' alterados · ' + (s.concluidos ?? 0) + ' concluídos · ' + (s.sumidos ?? 0) + ' sumiram';
          return h('tr', null,
            h('td', { 'data-r': 'Data' }, fDH(s.em)),
            h('td', { 'data-r': 'Resultado' }, h('span', { class: 'selo ' + r[2] }, h('span', { 'aria-hidden': 'true' }, r[1]), r[0])),
            h('td', { 'data-r': 'Origem' }, ORI[s.evento] || 'Outra origem'),
            h('td', { 'data-r': 'Commit' }, s.commit ? h('span', { class: 'mono', title: s.commit }, commit7(s.commit)) : vazioTraco(), s.versao_leitor ? ' · Leitor ' + s.versao_leitor : null),
            h('td', { 'data-r': 'Detalhe' }, num));
        })))]));
    }
    carregar();
  }

  // ---------------------------------------------------------------------
  // T9. Exportar (sempre com chamada nova, que fica registrada)
  // ---------------------------------------------------------------------
  const CSV_CAB = ['Id', 'Grupo', 'Título', 'Situação', 'Situação no arquivo', 'Prioridade', 'Motivo da prioridade', 'Prazo', 'Depende de', 'Origem', 'Descrição', 'Concluído em', 'Referência', 'Item de segurança', 'Sumiu do arquivo'];
  function campoCsv(v) {
    let s = v === null || v === undefined ? '' : String(v);
    // proteção contra fórmula: = + - @ (também de largura total e depois de espaços), tabulação e quebras de linha
    if (/^[\t\r\n]|^[ \u00A0\u3000]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function montarCsv(itens) {
    const linhas = [CSV_CAB].concat(itens.map(x => {
      const i = semDetalheSeg(x);
      return [i.id, i.grupo, i.titulo, rotSit(i.situacao), i.situacao_texto, i.prioridade || '', i.prioridade_motivo, i.prazo, i.depende_de,
        i.origem, i.descricao, i.concluido_em, i.referencia, i.classe === 'seguranca' ? 'Sim' : 'Não', i.sumiu ? 'Sim' : 'Não'];
    }));
    return '﻿' + linhas.map(l => l.map(campoCsv).join(';')).join('\r\n') + '\r\n';
  }
  function abrirExportar() {
    const d = S.dados, p = d.projeto, f = filtrosDe(p.id);
    const nVis = d.itens.filter(i => passaFiltro(f, i)).length, nTot = d.itens.length;
    const j = janela('Exportar o backlog de ' + p.nome);
    const r1 = h('input', { type: 'radio', name: 'exp', value: 'tela', checked: true, id: 'exp-tela' });
    const r2 = h('input', { type: 'radio', name: 'exp', value: 'todos', id: 'exp-todos' });
    const temSeg = d.ve_seguranca && d.itens.some(i => i.classe === 'seguranca');
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const baixar = botao('Baixar a planilha', 'p', () => ocupado(baixar, 'Preparando a planilha...', async () => {
      msg.textContent = '';
      let r;
      try { r = await rpc('backlog', { p_projeto: p.id, p_exportacao: true }); } catch (e) {
        if (e === ERRO_SESSAO) { j.close(); return; }
        msg.textContent = msgGravar('preparar a planilha', e); return;
      }
      if (negado(r)) { j.close(); return tratarNegado('projeto'); }
      if (!r || !Array.isArray(r.itens)) { msg.textContent = msgGravar('preparar a planilha', null); return; }
      const itens = r2.checked ? r.itens : r.itens.filter(i => passaFiltro(f, i));
      const nome = 'backlog-' + p.id + '-' + hoje() + '.csv';
      const url = URL.createObjectURL(new Blob([montarCsv(itens)], { type: 'text/csv;charset=utf-8' }));
      const a = h('a', { download: nome, hidden: true });
      a.href = url;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      j.close();
      avisar('Planilha baixada: ' + nome + '.');
    }));
    j.trocar('Exportar o backlog de ' + p.nome,
      h('fieldset', null, h('legend', null, 'O que exportar'),
        h('label', { class: 'marcar', for: 'exp-tela' }, r1, 'Os ' + nVis + ' itens que estão na tela, com os filtros atuais'),
        h('label', { class: 'marcar', for: 'exp-todos' }, r2, 'Todos os ' + nTot + ' itens do projeto')),
      h('p', null, 'Formato: planilha CSV (abre no Excel e no Google Planilhas).'),
      temSeg ? h('p', null, 'Itens de segurança saem só com o título neutro, a prioridade, o prazo e a situação.') : null,
      faixa('atencao', '⚠', 'O arquivo sai da proteção do painel. Guarde-o só onde as pessoas do projeto têm acesso e apague quando não precisar mais. A exportação fica registrada.'),
      msg,
      h('div', { class: 'botoes' }, baixar, botao('Cancelar', '', () => j.close())));
    r1.focus();
  }

  // ---------------------------------------------------------------------
  // Administração (T10, T11, T12, T13)
  // ---------------------------------------------------------------------
  const ABAS_ADM = [['projetos', 'Projetos'], ['membros', 'Membros'], ['acessos', 'Registro de acessos']];
  function situacaoMembro(m) {
    if (m.ativo) return { k: 'ativo', t: 'Ativo', ic: '✓', c: 'm-ativo' };
    if (m.motivo_suspensao === 'fator') return { k: 'susp', t: 'Suspenso: o autenticador mudou', ic: '⚠', c: 'm-fator' };
    if (m.motivo_suspensao === 'manual') return { k: 'desat', t: 'Desativado', ic: '—', c: 'm-desat' };
    if (m.motivo_suspensao) return { k: 'susp', t: 'Suspenso: aguardando novo autenticador', ic: '⚠', c: 'm-fator' };
    return { k: 'agu', t: 'Aguardando ativação', ic: '⏳', c: 'm-agu' };
  }

  function telaAdmin(aba) {
    S.proj = null; S.dados = null; S.sinc = null;
    if (!S.admin) {
      return pagina('admin', 'Administração', h('h1', null, 'Administração'),
        vazio('Esta área é só para administradores do painel.', h('a', { href: '#/' }, 'Ver os seus projetos')));
    }
    const aguardando = S.membros ? S.membros.filter(m => situacaoMembro(m).k === 'agu').length : 0;
    const lista = h('div', { role: 'tablist', class: 'abas', 'aria-label': 'Partes da administração' });
    ABAS_ADM.forEach(([k, t], idx) => {
      const rot = k === 'membros' && aguardando > 0 ? 'Membros (' + aguardando + ' aguardando)' : t;
      const b = h('button', { type: 'button', role: 'tab', id: 'aba-' + k, 'aria-selected': String(k === aba), 'aria-controls': 'painel-aba', tabindex: k === aba ? '0' : '-1' }, rot);
      b.addEventListener('click', () => { S.focarAba = true; ir('#/admin/' + k); });
      b.addEventListener('keydown', ev => {
        let j = null;
        if (ev.key === 'ArrowRight') j = (idx + 1) % ABAS_ADM.length;
        else if (ev.key === 'ArrowLeft') j = (idx + ABAS_ADM.length - 1) % ABAS_ADM.length;
        else if (ev.key === 'Home') j = 0;
        else if (ev.key === 'End') j = ABAS_ADM.length - 1;
        if (j === null) return;
        ev.preventDefault(); S.focarAba = true; ir('#/admin/' + ABAS_ADM[j][0]);
      });
      lista.append(b);
    });
    const painelAba = h('div', { role: 'tabpanel', id: 'painel-aba', 'aria-labelledby': 'aba-' + aba });
    pagina('admin', 'Administração', h('h1', null, 'Administração'), faixaAlertaAutenticador(), lista, painelAba);
    if (S.focarAba) { S.focarAba = false; const t = document.getElementById('aba-' + aba); if (t) t.focus(); }
    if (aba === 'projetos') admProjetos(painelAba);
    else if (aba === 'membros') admMembros(painelAba);
    else admAcessos(painelAba);
  }

  function respostaAdm(r, acao, contexto, membro) {
    // devolve null se deu certo; senão, o texto da mensagem
    if (r && r.ok === true) return null;
    if (r && r.ok === false) return 'Nada mudou: o cadastro não foi encontrado. Recarregue a lista.';
    const e = r && r.erro;
    switch (e) {
      case 'dados_invalidos': return contexto === 'projeto'
        ? 'Algum campo não foi aceito. Confira o identificador (letras minúsculas, números e hífen), os números do GitHub e o ramo. Se este repositório e este ramo já estiverem em outro projeto, altere o projeto que já existe.'
        : 'Não foi possível ligar este projeto. Recarregue a lista e tente de novo.';
      case 'login_nao_encontrado': return 'Não há login com este e-mail no projeto. Peça a um administrador do projeto no Supabase para criar o login e tente de novo.';
      case 'nao_permitido': return contexto === 'resetar'
        ? 'Você não pode apagar o seu próprio autenticador. Peça a outro administrador do painel.'
        : 'Você não pode ativar nem desativar o seu próprio acesso. Peça a outro administrador do painel.';
      case 'nao_e_membro': return contexto === 'resetar'
        ? 'Esta pessoa não está mais na lista de membros. Recarregue a lista.'
        : 'Esta pessoa ainda não é membro. Inclua o e-mail antes de ativar.';
      case 'membro_nunca_ativado': return 'Esta pessoa ainda não foi ativada nenhuma vez, por isso o autenticador dela não pode ser apagado por aqui. Peça para ela entrar e cadastrar o autenticador com você ao lado; se ela tiver um autenticador a mais, um administrador do projeto no Supabase precisa apagá-lo.';
      case 'precisa_de_exatamente_um_autenticador': return membro && membro.ativado_em
        ? 'A pessoa ainda não terminou o cadastro do autenticador, ou tem mais de um. Peça para ela entrar no painel e cadastrar agora. Se ela tiver mais de um, use "Apagar autenticador" e peça para ela cadastrar de novo.'
        : 'A pessoa ainda não terminou o cadastro do autenticador, ou tem mais de um. Peça para ela entrar no painel e cadastrar agora. Se ela tiver mais de um, um administrador do projeto no Supabase precisa apagar os autenticadores dela antes.';
      case 'pessoa_nao_entrou_no_painel': return 'A pessoa precisa entrar na página e ver "ainda não ativado" antes de você ativar. Peça para ela entrar de novo e ative em até 30 minutos.';
      case 'autenticador_cadastrado_ha_mais_de_15_minutos': return 'O autenticador ' + (r.autenticador || '') + ' foi cadastrado às ' + fHora(r.cadastrado_em) + ' e o servidor pediu um cadastro mais recente. Use "Apagar autenticador", peça para a pessoa cadastrar de novo e ative em seguida.';
      default:
        if (contexto === 'resetar' && e) return 'O servidor recusou apagar o autenticador desta pessoa. Recarregue a lista e tente de novo; se continuar, avise um administrador do painel.';
        return msgGravar(acao, null);
    }
  }

  // T10 Projetos e vitrine
  async function admProjetos(alvo) {
    const tok = S.navTok;
    alvo.replaceChildren(carregando('Carregando os projetos...'));
    let r;
    try { r = await rpc('adm_projetos'); } catch (e) {
      if (e === ERRO_SESSAO) return;
      alvo.replaceChildren(erroCarga('os projetos', e, () => admProjetos(alvo))); return;
    }
    if (tok !== S.navTok) return;
    if (negado(r)) return tratarNegado('admin');
    S.admProjetos = (r && r.projetos) || [];
    // estado da atividade na vitrine: do próprio adm_projetos; sem o campo (contrato antigo), da vitrine()
    const vitAtiv = r && typeof r.vitrine_atividade === 'boolean' ? r.vitrine_atividade : null;
    const copiaDe = id => { const m = ((S.meus && S.meus.projetos) || []).find(p => p.id === id); return m ? m.copia : null; };
    const cadastrar = botao('Cadastrar projeto', 'p', () => formProjeto(null, () => admProjetos(alvo)));
    if (!S.admProjetos.length) {
      alvo.replaceChildren(cadastrar, vazio('Nenhum projeto cadastrado. Clique em Cadastrar projeto para ligar o primeiro repositório.'), secaoVitrineAtividade(vitAtiv));
      return;
    }
    const linhaPastas = p => {
      if (!Array.isArray(p.pastas)) return null;
      if (!p.pastas.length) return h('div', { class: 'small linha-alerta' }, h('span', { 'aria-hidden': 'true' }, '⚠'), 'Nenhuma pasta: a atividade deste projeto aparece como (outro).');
      return h('div', { class: 'small' }, 'Pastas: ' + p.pastas.map(String).join(', '));
    };
    (alvo.replaceChildren(), anexar(alvo, [cadastrar, h('ul', { class: 'lista-proj' }, S.admProjetos.map(p => h('li', null,
      h('div', null, h('div', null, h('strong', null, p.nome), p.ativo ? null : [' ', h('span', { class: 'selo m-desat' }, 'Inativo')]),
        h('div', { class: 'mono small muted' }, p.id), h('div', { class: 'small' }, linhaCopia(copiaDe(p.id))), linhaPastas(p)),
      chaveVitrine(p),
      botao('Alterar', 'discreto', () => formProjeto(p, () => admProjetos(alvo)), { 'aria-label': 'Alterar o projeto ' + p.nome })))), secaoVitrineAtividade(vitAtiv)]));
  }

  // Atividade dos agentes na vitrine pública (fase 2): liga e desliga para todos os projetos.
  // O estado atual vem de adm_projetos().vitrine_atividade; se o campo não vier (contrato
  // antigo), da própria vitrine() (a chave "atividade" só aparece quando ligada).
  function secaoVitrineAtividade(inicial) {
    const area = h('div');
    const sec = h('section', { 'aria-labelledby': 'vit-ativ-t', class: 'vitrine-ativ' },
      h('h2', { id: 'vit-ativ-t', class: 'titulo-secao' }, 'Atividade dos agentes na vitrine pública'),
      h('p', { class: 'small muted' }, 'Quando ligada, a página pública mostra, por agente, quantos estão rodando agora e quantas execuções houve hoje. Sem pessoa, apelido, projeto nem horário.'),
      h('p', { class: 'small muted' }, 'Os mesmos números aparecem no modo monitor, a página pública para deixar aberta numa tela da equipe, sem login: ',
        h('a', { href: 'monitor.html', target: '_blank', rel: 'noopener noreferrer' }, 'abrir o modo monitor'), ' (abre em outra aba).'),
      area);
    async function ler() {
      const tok = S.navTok;
      area.replaceChildren(h('p', { class: 'small muted', 'aria-busy': 'true' }, 'Conferindo a vitrine pública...'));
      let r;
      try { r = await rpc('vitrine'); } catch (e) {
        if (e === ERRO_SESSAO) return;
        area.replaceChildren(h('div', { role: 'alert' }, h('p', null, msgCarga('a situação da vitrine', e)), botao('Tentar de novo', '', ler)));
        return;
      }
      if (tok !== S.navTok) return;
      desenhar(!!(r && typeof r === 'object' && r.atividade && typeof r.atividade === 'object'));
    }
    function desenhar(ligada) {
      const estado = h('span', null, ligada ? 'Sim' : 'Não');
      const sw = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(ligada) },
        h('span', { class: 'trilho', 'aria-hidden': 'true' }), 'Atividade na vitrine pública', estado);
      const aplicar = async novo => {
        sw.disabled = true;
        let r;
        try { r = await rpc('adm_vitrine_atividade', { p_ligada: novo }, true); } catch (e) {
          sw.disabled = false;
          if (e === ERRO_SESSAO) return false;
          avisar(msgGravar(novo ? 'ligar a atividade na vitrine' : 'desligar a atividade na vitrine', e), true); return false;
        }
        sw.disabled = false;
        if (negado(r)) { tratarNegado('admin'); return false; }
        const m = respostaAdm(r, novo ? 'ligar a atividade na vitrine' : 'desligar a atividade na vitrine');
        if (m) { avisar(m, true); return false; }
        ligada = novo;
        sw.setAttribute('aria-checked', String(novo)); estado.textContent = novo ? 'Sim' : 'Não';
        avisar(novo ? 'Atividade dos agentes ligada na vitrine pública. Pode levar alguns minutos para aparecer.' : 'Atividade dos agentes desligada da vitrine pública.');
        return true;
      };
      sw.addEventListener('click', () => {
        if (ligada) { aplicar(false); return; }
        const j = janela('Ligar a atividade na vitrine pública?');
        const ok = botao('Ligar', 'p', () => ocupado(ok, 'Ligando...', async () => { if (await aplicar(true)) j.close(); }));
        j.trocar('Ligar a atividade na vitrine pública?',
          h('p', null, 'Qualquer pessoa na internet passa a ver, por agente, quantos estão rodando agora e quantas execuções houve hoje. Também vê os totais dos últimos 30 dias (execuções, concluídas, não concluídas, horas dos agentes e estimativa de squad humana) e a ordem dos agentes mais usados. Não aparece pessoa, apelido, projeto nem horário.'),
          h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
        ok.focus();
      });
      area.replaceChildren(sw);
    }
    if (typeof inicial === 'boolean') desenhar(inicial); else ler();
    return sec;
  }

  function chaveVitrine(p) {
    const estado = h('span', null, p.vitrine_publica ? 'Sim' : 'Não');
    const sw = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(!!p.vitrine_publica) },
      h('span', { class: 'trilho', 'aria-hidden': 'true' }), 'Vitrine pública', estado);
    const aplicar = async ligada => {
      sw.disabled = true;
      let r;
      try { r = await rpc('adm_vitrine', { p_projeto: p.id, p_ligada: ligada }, true); } catch (e) {
        sw.disabled = false;
        if (e === ERRO_SESSAO) return false;
        avisar(msgGravar(ligada ? 'ligar a vitrine' : 'desligar a vitrine', e), true); return false;
      }
      sw.disabled = false;
      if (negado(r)) { tratarNegado('admin'); return false; }
      const m = respostaAdm(r, ligada ? 'ligar a vitrine' : 'desligar a vitrine');
      if (m) { avisar(m, true); return false; }
      p.vitrine_publica = ligada;
      sw.setAttribute('aria-checked', String(ligada)); estado.textContent = ligada ? 'Sim' : 'Não';
      avisar(ligada ? 'Vitrine de ' + p.nome + ' ligada. Pode levar alguns minutos para aparecer na página pública.' : 'Vitrine de ' + p.nome + ' desligada.');
      return true;
    };
    sw.addEventListener('click', () => {
      if (p.vitrine_publica) { aplicar(false); return; }
      const j = janela('Ligar a vitrine de ' + p.nome + '?');
      const ok = botao('Ligar a vitrine', 'p', () => ocupado(ok, 'Ligando...', async () => { if (await aplicar(true)) j.close(); }));
      j.trocar('Ligar a vitrine de ' + p.nome + '?',
        h('p', null, 'Qualquer pessoa na internet passa a ver, deste projeto: o grupo, o título, a prioridade, o prazo e a situação dos itens que não são de segurança, e os totais. Itens de segurança nunca aparecem, nem na contagem. Antes de ligar, confira com o Product Owner que nenhum título cita cliente ou pessoa.'),
        h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
      ok.focus();
    });
    return sw;
  }

  // Pastas do projeto (7.2), com a regra do banco: uma por linha, sem espaços nas pontas, em minúsculas;
  // vazias e repetidas ignoradas; até 20; letras sem acento, números, ponto, hífen, sublinhado ou espaço, até 40.
  const RE_PASTA = /^[a-z0-9][a-z0-9._ -]{0,39}$/;
  function lerPastas(texto) {
    const lista = [];
    const linhas = String(texto || '').split(/\r?\n/);
    for (let i = 0; i < linhas.length; i++) {
      const x = linhas[i].trim().toLowerCase();
      if (!x) continue;
      if (!RE_PASTA.test(x)) return { lista, erro: 'A linha ' + (i + 1) + ' não é um nome de pasta válido. Use até 40 letras sem acento, números, ponto, hífen, sublinhado ou espaço, começando por letra ou número.' };
      if (lista.indexOf(x) < 0) lista.push(x);
    }
    if (lista.length > 20) return { lista, erro: 'Use no máximo 20 pastas por projeto.' };
    return { lista, erro: null };
  }
  function formProjeto(p, depois) {
    const alterar = !!p;
    const j = janela(alterar ? 'Alterar projeto' : 'Cadastrar projeto');
    const cId = campoTexto('Identificador', { type: 'text', value: p ? p.id : '', disabled: alterar, autocomplete: 'off', spellcheck: 'false' },
      'Letras minúsculas, números e hífen, de 2 a 40. Ex.: rudder-pm. Não muda depois: um identificador novo cria outro projeto.');
    const cNome = campoTexto('Nome de exibição', { type: 'text', value: p ? p.nome : '', maxlength: '80' }, 'Até 80 caracteres.');
    const cRepo = campoTexto('Repositório (dono/nome)', { type: 'text', value: p && p.repositorio_nome ? p.repositorio_nome : '', maxlength: '140', spellcheck: 'false' }, 'Só para exibição. Ex.: projetos-realbem/lab-dame.');
    const cRid = campoTexto('Número do repositório no GitHub', { type: 'text', inputmode: 'numeric', value: p && p.repositorio_id ? String(p.repositorio_id) : '' }, 'Campo id em api.github.com/repos/{dono}/{nome}.');
    const cDid = campoTexto('Número do dono no GitHub', { type: 'text', inputmode: 'numeric', value: p && p.repositorio_dono_id ? String(p.repositorio_dono_id) : '' }, 'Campo owner.id no mesmo endereço.');
    const cRamo = campoTexto('Ramo oficial', { type: 'text', value: p && p.ramo ? p.ramo : 'main', spellcheck: 'false' }, 'Onde o backlog é mantido. Ex.: main, ou interno no Rudder.');
    const cCam = campoTexto('Caminho do arquivo', { type: 'text', value: p && p.caminho ? p.caminho : 'docs/backlog.md', spellcheck: 'false' });
    const pastasAntes = p && Array.isArray(p.pastas) ? p.pastas.map(String) : null;
    const cPastas = campoTexto('Pastas do projeto', { rows: '3', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', value: (pastasAntes || []).join('\n') },
      'Um nome de pasta por linha, como aparece no computador de quem usa o plugin. Ex.: pm-suite-saas. A atividade de uma pasta que não está aqui aparece como (outro). Vale para as execuções que chegarem depois.', 'textarea');
    const ativo = h('input', { type: 'checkbox', id: novoId('ativo'), checked: p ? p.ativo !== false : true });
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const salvar = h('button', { type: 'submit', class: 'btn p' }, 'Salvar projeto');
    const form = h('form', { novalidate: true }, cId, cNome, cRepo, cRid, cDid, cRamo, cCam, cPastas,
      h('label', { class: 'marcar', for: ativo.id }, ativo, h('span', null, h('strong', null, 'Projeto ativo'), h('br'), h('span', { class: 'small muted' }, 'Projeto inativo não recebe cópia e some da lista dos leitores.'))),
      msg, h('div', { class: 'botoes' }, salvar, botao('Cancelar', '', () => j.close())));
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      msg.textContent = '';
      const v = {
        id: cId.input.value.trim(), nome: cNome.input.value.trim(), repo: cRepo.input.value.trim(),
        rid: cRid.input.value.trim(), did: cDid.input.value.trim(), ramo: cRamo.input.value.trim(), cam: cCam.input.value.trim()
      };
      const erros = [
        [cId, /^[a-z0-9][a-z0-9-]{1,39}$/.test(v.id) ? '' : 'Use de 2 a 40 letras minúsculas, números e hífen, começando por letra ou número.'],
        [cNome, v.nome.length >= 1 && v.nome.length <= 80 ? '' : 'Informe o nome, com até 80 caracteres.'],
        [cRepo, v.repo.length <= 140 ? '' : 'Use até 140 caracteres.'],
        [cRid, /^[1-9][0-9]{0,15}$/.test(v.rid) ? '' : 'Informe um número inteiro maior que zero.'],
        [cDid, /^[1-9][0-9]{0,15}$/.test(v.did) ? '' : 'Informe um número inteiro maior que zero.'],
        [cRamo, /^[A-Za-z0-9._/-]{1,100}$/.test(v.ramo) ? '' : 'Use letras, números, ponto, hífen, sublinhado ou barra (até 100).'],
        [cCam, v.cam.length >= 1 && v.cam.length <= 200 ? '' : 'Informe o caminho do arquivo.']
      ];
      const pastas = lerPastas(cPastas.input.value);
      erros.push([cPastas, pastas.erro || '']);
      let primeiro = null;
      erros.forEach(([c, t]) => { c.erro(t); if (t && !primeiro) primeiro = c.input; });
      if (primeiro) { primeiro.focus(); return; }
      // sem a lista no cadastro (contrato antigo) e campo vazio: não mexe nas pastas
      const pPastas = pastasAntes === null && !pastas.lista.length ? null : pastas.lista;
      await ocupado(salvar, 'Salvando...', async () => {
        let r;
        try {
          r = await rpc('adm_projeto_salvar', {
            p_id: v.id, p_nome: v.nome, p_repositorio_nome: v.repo || null, p_repositorio_id: Number(v.rid),
            p_repositorio_dono_id: Number(v.did), p_ramo: v.ramo, p_caminho: v.cam, p_ativo: ativo.checked, p_pastas: pPastas
          }, true);
        } catch (e) { if (e === ERRO_SESSAO) return; msg.textContent = msgGravar('salvar o projeto', e); return; }
        if (negado(r)) { j.close(); return tratarNegado('admin'); }
        if (r && r.erro === 'pasta_em_outro_projeto') {
          const outro = (S.admProjetos || []).find(x => x.id === r.projeto);
          const t = 'A pasta ' + String(r.pasta || '') + ' já está no projeto ' + (outro ? outro.nome : String(r.projeto || '')) + '. Uma pasta só pode estar em um projeto.';
          cPastas.erro(t); msg.textContent = t; cPastas.input.focus();
          return;
        }
        const m = respostaAdm(r, 'salvar o projeto', 'projeto');
        if (m) { msg.textContent = m; return; }
        j.close();
        avisar('Projeto ' + v.nome + ' salvo.');
        depois();
      });
    });
    j.trocar(alterar ? 'Alterar projeto' : 'Cadastrar projeto', form);
    (alterar ? cNome : cId).input.focus();
  }

  // T11 Membros
  async function carregarMembros() {
    const r = await rpc('adm_membros');
    if (negado(r)) return null;
    S.membros = (r && r.membros) || [];
    return S.membros;
  }
  async function admMembros(alvo) {
    const tok = S.navTok;
    alvo.replaceChildren(carregando('Carregando os membros...'));
    let ms;
    try { ms = await carregarMembros(); } catch (e) {
      if (e === ERRO_SESSAO) return;
      alvo.replaceChildren(erroCarga('os membros', e, () => admMembros(alvo))); return;
    }
    if (tok !== S.navTok) return;
    if (ms === null) return tratarNegado('admin');
    // atualiza o número de "aguardando" na aba
    const nAgu = ms.filter(m => situacaoMembro(m).k === 'agu').length;
    const abaM = document.getElementById('aba-membros');
    if (abaM) abaM.textContent = nAgu ? 'Membros (' + nAgu + ' aguardando)' : 'Membros';
    const recarregar = () => admMembros(alvo);
    const incluir = botao('Incluir membro', 'p', () => formIncluir(recarregar));
    const F = S.membrosFiltro;
    const ficha = (k, rot) => {
      const inp = h('input', { type: 'checkbox', checked: F.has(k) });
      inp.addEventListener('change', () => { if (inp.checked) F.add(k); else F.delete(k); desenhar(); });
      return h('label', { class: 'ficha' }, inp, h('span', null, rot));
    };
    const filtro = h('fieldset', null, h('legend', null, 'Situação'), h('div', { class: 'fichas' },
      ficha('agu', 'Aguardando ativação'), ficha('ativo', 'Ativos'), ficha('susp', 'Suspensos'), ficha('desat', 'Desativados')));
    const listaEl = h('div');
    const desenhar = () => {
      const vis = ms.filter(m => F.has(situacaoMembro(m).k));
      if (!ms.length) { listaEl.replaceChildren(vazio('Nenhum membro cadastrado.')); return; }
      if (!vis.length) { listaEl.replaceChildren(vazio('Nenhum membro com estes filtros.')); return; }
      (listaEl.replaceChildren(), anexar(listaEl, [h('ul', { class: 'membros' }, vis.map(m => h('li', null, cartaoMembro(m, recarregar))))]));
    };
    alvo.replaceChildren(incluir, h('div', { class: 'filtros' }, filtro), listaEl);
    desenhar();
  }

  function cartaoMembro(m, recarregar) {
    const eu = S.user && m.user_id === S.user.id;
    const s = situacaoMembro(m);
    const temProjeto = !!(m.projetos && m.projetos.length);
    const papel = m.admin_painel ? 'Administrador do painel'
      : (m.ve_atividade ? (temProjeto ? 'Gestor da ferramenta · Leitor' : 'Gestor da ferramenta') : 'Leitor');
    const nomeProj = id => { const p = ((S.admProjetos || (S.meus && S.meus.projetos)) || []).find(x => x.id === id); return p ? p.nome : id; };
    const projetos = m.admin_painel ? 'Todos os projetos (administrador)'
      : (m.projetos && m.projetos.length ? m.projetos.map(x => nomeProj(x.projeto) + (x.ve_seguranca ? ' (com segurança)' : '')).join(', ') : 'Nenhum projeto');
    const quando = m.ativo && m.ativado_em ? 'Ativado em ' + fData(m.ativado_em) : (!m.ativo && m.suspenso_em ? 'Suspenso em ' + fData(m.suspenso_em) : null);
    const acoes = [];
    if (!eu && s.k !== 'ativo') acoes.push(botao('Ativar agora', 'p', () => janelaAtivar(m, recarregar), { 'aria-label': 'Ativar agora ' + (m.email || '') }));
    acoes.push(botao('Alterar papéis e projetos', '', () => formMembro(m, recarregar), { 'aria-label': 'Alterar papéis e projetos de ' + (m.email || '') }));
    if (!eu && (s.k === 'ativo' || s.k === 'agu')) acoes.push(botao('Desativar', 'perigo', () => janelaDesativar(m, recarregar), { 'aria-label': 'Desativar ' + (m.email || '') }));
    // o servidor só aceita para quem já foi ativado alguma vez
    if (!eu && m.ativado_em) acoes.push(botao('Apagar autenticador', 'perigo', () => janelaResetar(m, recarregar), { 'aria-label': 'Apagar o autenticador de ' + (m.email || '') }));
    return h('article', { class: 'cartao membro', 'aria-label': m.email || 'Membro' },
      h('div', { class: 'linha' }, h('strong', null, m.email || 'Login sem e-mail'),
        h('span', { class: 'selo ' + s.c }, h('span', { 'aria-hidden': 'true' }, s.ic), s.t)),
      h('div', { class: 'small' }, papel),
      h('div', { class: 'small' }, 'Projetos: ' + projetos),
      quando ? h('div', { class: 'small muted' }, quando) : null,
      eu ? h('div', { class: 'small muted' }, 'Este é você.') : null,
      h('div', { class: 'acoes' }, acoes));
  }

  // Papéis (7.1): administrador do painel e gestor da ferramenta, cada um com confirmação ao ligar.
  function caixaPapeis(marcado, gestor, travada) {
    const id = novoId('adm'), idG = novoId('ges');
    const cb = h('input', { type: 'checkbox', id, checked: marcado, disabled: !!travada, 'aria-describedby': travada ? id + '-t' : null });
    const conf = h('input', { type: 'checkbox', id: id + '-c' });
    const blocoConf = h('div', { class: 'faixa atencao', hidden: true },
      h('div', null, h('p', null, 'Administrador do painel vê todos os itens de segurança de todos os projetos. Confirma?'),
        h('label', { class: 'marcar', for: id + '-c' }, conf, 'Confirmo')));
    const inicial = marcado;
    let gestorProprio = !!gestor;
    const cbG = h('input', { type: 'checkbox', id: idG, checked: marcado || gestorProprio, disabled: marcado, 'aria-describedby': idG + '-a ' + idG + '-n' });
    const notaG = h('p', { class: 'small muted', id: idG + '-n', hidden: !marcado }, 'Administrador do painel já vê a atividade dos agentes.');
    const confG = h('input', { type: 'checkbox', id: idG + '-c' });
    const blocoConfG = h('div', { class: 'faixa atencao', hidden: true },
      h('div', null, h('p', null, 'O gestor pode procurar as execuções de um apelido, com os horários de uso. Use só para quem cuida da ferramenta; é proibido usar para avaliar pessoas. Confirma?'),
        h('label', { class: 'marcar', for: idG + '-c' }, confG, 'Confirmo')));
    const ligandoGestor = () => !cb.checked && gestorProprio && !gestor;
    const atualizarGestor = () => {
      if (cb.checked) { cbG.checked = true; cbG.disabled = true; notaG.hidden = false; }
      else { cbG.disabled = false; cbG.checked = gestorProprio; notaG.hidden = true; }
      blocoConfG.hidden = !ligandoGestor();
    };
    cb.addEventListener('change', () => { blocoConf.hidden = !(cb.checked && !inicial); atualizarGestor(); });
    cbG.addEventListener('change', () => { gestorProprio = cbG.checked; atualizarGestor(); });
    const el = h('fieldset', null, h('legend', null, 'Papéis'),
      h('label', { class: 'marcar', for: id }, cb, h('span', null, h('strong', null, 'Administrador do painel'), h('br'),
        h('span', { class: 'small muted' }, 'Vê todos os projetos, inclusive os itens de segurança, e cuida do cadastro.'))),
      travada ? h('p', { class: 'small muted', id: id + '-t' }, 'Você não pode tirar o seu próprio papel de administrador. Peça a outro administrador do painel.') : null,
      blocoConf,
      h('label', { class: 'marcar', for: idG }, cbG, h('span', null, h('strong', null, 'Gestor da ferramenta'), h('br'),
        h('span', { class: 'small muted', id: idG + '-a' }, 'Vê a atividade dos agentes (abas Fluxo e Registro): execuções por agente e por projeto, dos últimos 90 dias. O apelido só aparece quando o gestor filtra por ele, e a consulta fica registrada. Não dá acesso a nenhum backlog.'))),
      notaG, blocoConfG);
    el.marcado = () => cb.checked;
    el.gestor = () => gestorProprio;
    el.confirmado = () => !(cb.checked && !inicial) || conf.checked;
    el.confirmadoGestor = () => !ligandoGestor() || confG.checked;
    el.focoConf = () => conf.focus();
    el.focoConfGestor = () => confG.focus();
    return el;
  }

  function formIncluir(recarregar) {
    const j = janela('Incluir membro');
    let mudou = false;
    j.addEventListener('close', () => { if (mudou) recarregar(); });
    const cEmail = campoTexto('E-mail do login', { type: 'email', autocomplete: 'off' }, 'O login precisa existir no projeto. Quem cria o login é um administrador do projeto no Supabase.');
    const papeis = caixaPapeis(false, false);
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const ok = h('button', { type: 'submit', class: 'btn p' }, 'Incluir');
    const form = h('form', { novalidate: true }, cEmail, papeis, msg, h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      msg.textContent = '';
      const email = cEmail.input.value.trim();
      cEmail.erro(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Informe um e-mail válido.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { cEmail.input.focus(); return; }
      // quem já é membro não passa por aqui: incluir de novo substituiria os papéis
      const existente = (S.membros || []).find(x => x.email && x.email.toLowerCase() === email.toLowerCase());
      if (existente) {
        j.close();
        setTimeout(() => {
          formMembro(existente, recarregar);
          avisar('Este e-mail já é membro do painel. Altere os papéis e os projetos aqui.');
        }, 0);
        return;
      }
      if (!papeis.confirmado()) { msg.textContent = 'Marque "Confirmo" para incluir um administrador do painel.'; papeis.focoConf(); return; }
      if (!papeis.confirmadoGestor()) { msg.textContent = 'Marque "Confirmo" para dar o papel de gestor da ferramenta.'; papeis.focoConfGestor(); return; }
      await ocupado(ok, 'Incluindo...', async () => {
        let r;
        try { r = await rpc('adm_membro_incluir', { p_email: email, p_ve_atividade: papeis.gestor(), p_admin_painel: papeis.marcado() }, true); } catch (e) {
          if (e === ERRO_SESSAO) return; msg.textContent = msgGravar('incluir o membro', e); return;
        }
        if (negado(r)) { j.close(); return tratarNegado('admin'); }
        const m = respostaAdm(r, 'incluir o membro');
        if (m) { msg.textContent = m; return; }
        mudou = true;
        avisar('Membro incluído. Ele fica aguardando ativação até cadastrar o autenticador com você.');
        const novo = { user_id: r.user_id, email, admin_painel: papeis.marcado(), ve_atividade: papeis.gestor(), projetos: [] };
        conteudoProjetosMembro(j, novo, () => { mudou = true; });
      });
    });
    j.trocar('Incluir membro', form);
    cEmail.input.focus();
  }

  function formMembro(m, recarregar) {
    const j = janela('Alterar papéis e projetos');
    let mudou = false;
    j.addEventListener('close', () => { if (mudou) recarregar(); });
    conteudoProjetosMembro(j, m, () => { mudou = true; }, true);
  }

  // Papéis (opcional) e acesso a cada projeto; cada lista salva na hora.
  function conteudoProjetosMembro(j, m, marcarMudanca, comPapeis) {
    const corpo = j.trocar(comPapeis ? 'Papéis e projetos de ' + m.email : 'Projetos de ' + m.email);
    if (comPapeis) {
      const papeis = caixaPapeis(!!m.admin_painel, !!m.ve_atividade, !!(S.user && m.user_id === S.user.id && m.admin_painel));
      const msgP = h('div', { class: 'msg-erro', role: 'alert' });
      const salvarP = h('button', { type: 'submit', class: 'btn' }, 'Salvar papéis');
      const formP = h('form', { novalidate: true }, papeis, msgP, salvarP);
      formP.addEventListener('submit', async ev => {
        ev.preventDefault(); msgP.textContent = '';
        if (!papeis.confirmado()) { msgP.textContent = 'Marque "Confirmo" para tornar esta pessoa administradora do painel.'; papeis.focoConf(); return; }
        if (!papeis.confirmadoGestor()) { msgP.textContent = 'Marque "Confirmo" para dar o papel de gestor da ferramenta.'; papeis.focoConfGestor(); return; }
        await ocupado(salvarP, 'Salvando...', async () => {
          let r;
          try { r = await rpc('adm_membro_incluir', { p_email: m.email, p_ve_atividade: papeis.gestor(), p_admin_painel: papeis.marcado() }, true); } catch (e) {
            if (e === ERRO_SESSAO) return; msgP.textContent = msgGravar('salvar os papéis', e); return;
          }
          if (negado(r)) { j.close(); return tratarNegado('admin'); }
          const t = respostaAdm(r, 'salvar os papéis');
          if (t) { msgP.textContent = t; return; }
          m.admin_painel = papeis.marcado(); m.ve_atividade = papeis.gestor(); marcarMudanca();
          avisar('Papéis de ' + m.email + ' atualizados. A mudança vale na próxima vez que a pessoa abrir a visão geral.');
          conteudoProjetosMembro(j, m, marcarMudanca, true);
        });
      });
      corpo.append(formP);
    }
    const projetos = (S.admProjetos || (S.meus && S.meus.projetos) || []);
    anexar(corpo, [h('h3', null, 'Projetos')]);
    if (m.admin_painel) corpo.append(h('p', { class: 'muted' }, 'Administrador do painel já vê todos os projetos.'));
    if (!projetos.length) corpo.append(h('p', { class: 'muted' }, 'Nenhum projeto cadastrado.'));
    const ul = h('ul', { class: 'lista-proj' });
    projetos.forEach(p => {
      const atual = (m.projetos || []).find(x => x.projeto === p.id);
      const val = !atual ? 'nenhum' : (atual.ve_seguranca ? 'seg' : 'le');
      const id = novoId('mp');
      const sel = h('select', { id, disabled: !!m.admin_painel },
        h('option', { value: 'nenhum' }, 'Sem acesso'), h('option', { value: 'le' }, 'Lê o backlog'), h('option', { value: 'seg' }, 'Lê o backlog e os itens de segurança'));
      sel.value = val;
      let anterior = val;
      sel.addEventListener('change', async () => {
        const novo = sel.value;
        sel.disabled = true;
        let r;
        try {
          r = await rpc('adm_membro_projeto', { p_user: m.user_id, p_projeto: p.id, p_ve_seguranca: novo === 'seg', p_remover: novo === 'nenhum' }, true);
        } catch (e) {
          sel.disabled = false; sel.value = anterior;
          if (e !== ERRO_SESSAO) avisar(msgGravar('atualizar os projetos do membro', e), true);
          return;
        }
        sel.disabled = false;
        if (negado(r)) { sel.value = anterior; j.close(); return tratarNegado('admin'); }
        const t = respostaAdm(r, 'atualizar os projetos do membro', 'membro_projeto');
        if (t && !(novo === 'nenhum' && r && r.ok === false)) { sel.value = anterior; avisar(t, true); return; }
        anterior = novo; marcarMudanca();
        m.projetos = (m.projetos || []).filter(x => x.projeto !== p.id);
        if (novo !== 'nenhum') m.projetos.push({ projeto: p.id, ve_seguranca: novo === 'seg' });
        avisar('Acesso a ' + p.nome + ' atualizado.');
      });
      anexar(ul, [h('li', null, h('label', { for: id }, p.nome), sel)]);
    });
    corpo.append(ul, h('div', { class: 'botoes' }, botao('Fechar', 'p', () => j.close())));
    const primeiro = corpo.querySelector('input,select,button');
    if (primeiro) primeiro.focus();
  }

  function janelaDesativar(m, recarregar) {
    const j = janela('Desativar o acesso de ' + m.email + '?');
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const ok = botao('Desativar', 'perigo', () => ocupado(ok, 'Desativando...', async () => {
      let r;
      try { r = await rpc('adm_membro_desativar', { p_user: m.user_id }, true); } catch (e) {
        if (e === ERRO_SESSAO) return; msg.textContent = msgGravar('desativar o membro', e); return;
      }
      if (negado(r)) { j.close(); return tratarNegado('admin'); }
      const t = respostaAdm(r, 'desativar o membro');
      if (t) { msg.textContent = t; return; }
      j.close(); avisar('Acesso de ' + m.email + ' desativado.'); recarregar();
    }));
    j.trocar('Desativar o acesso de ' + m.email + '?',
      h('p', null, 'A pessoa perde o acesso na próxima consulta. Para voltar, um administrador do painel precisa ativar o acesso de novo.'),
      msg, h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
    ok.focus();
  }

  // Celular perdido ou trocado (decisão de 15/12/2026)
  function janelaResetar(m, recarregar) {
    const j = janela('Apagar o autenticador de ' + m.email + '?');
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const ok = botao('Apagar o autenticador', 'perigo', () => ocupado(ok, 'Apagando...', async () => {
      let r;
      try { r = await rpc('adm_membro_resetar_autenticador', { p_user: m.user_id }, true); } catch (e) {
        if (e === ERRO_SESSAO) return; msg.textContent = msgGravar('apagar o autenticador', e); return;
      }
      if (negado(r)) { j.close(); return tratarNegado('admin'); }
      const t = respostaAdm(r, 'apagar o autenticador', 'resetar');
      if (t) { msg.textContent = t; return; }
      j.close(); avisar('Autenticador de ' + m.email + ' apagado. O acesso fica suspenso até a pessoa cadastrar um novo e você ativar.'); recarregar();
    }));
    j.trocar('Apagar o autenticador de ' + m.email + '?',
      h('p', null, 'Use quando a pessoa perdeu ou trocou o celular. O autenticador atual deixa de valer e o acesso ao painel fica suspenso.'),
      faixa('atencao', '⚠', 'As sessões abertas deste login são encerradas: no painel, na hora; no Lab Dame e no My Notes, o acesso já aberto pode continuar até o token vencer (cerca de 1 hora).'),
      h('p', null, 'Para voltar, a pessoa entra com a senha, cadastra um autenticador novo com você ao lado e você clica em "Ativar agora".'),
      msg, h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
    ok.focus();
  }

  // T12 Ativação presencial (sem prazo de 15 minutos: decisão de 15/12/2026)
  function janelaAtivar(m, recarregar) {
    const j = janela('Ativar ' + m.email);
    let mudou = false;
    j.addEventListener('close', () => { if (mudou) recarregar(); });
    const msg = h('div', { class: 'msg-erro', role: 'alert' });
    const ok = botao('Ativar agora', 'p', () => ocupado(ok, 'Ativando...', async () => {
      msg.textContent = '';
      let r;
      try { r = await rpc('adm_membro_ativar', { p_user: m.user_id }, true); } catch (e) {
        if (e === ERRO_SESSAO) return; msg.textContent = msgGravar('ativar o membro', e); return;
      }
      if (negado(r)) { j.close(); return tratarNegado('admin'); }
      const t = respostaAdm(r, 'ativar o membro', 'ativar', m);
      if (t) { msg.textContent = t; return; }
      mudou = true;
      passo2(r);
    }));
    j.trocar('Ativar ' + m.email,
      h('ul', null,
        h('li', null, 'A pessoa pediu a ativação e está com você agora (ao seu lado).'),
        h('li', null, 'Ela está com a tela "Autenticador cadastrado" aberta, mostrando o nome do autenticador.')),
      msg, h('div', { class: 'botoes' }, ok, botao('Cancelar', '', () => j.close())));
    ok.focus();

    function passo2(r) {
      const msg2 = h('div', { class: 'msg-erro', role: 'alert' });
      const confere = botao('O nome confere', 'p', () => j.close());
      const naoConfere = botao('Não confere, desativar', 'perigo', () => ocupado(naoConfere, 'Desativando...', async () => {
        let d;
        try { d = await rpc('adm_membro_desativar', { p_user: m.user_id }, true); } catch (e) {
          if (e === ERRO_SESSAO) return; msg2.textContent = msgGravar('desativar o membro', e); return;
        }
        if (negado(d)) { j.close(); return tratarNegado('admin'); }
        const t = respostaAdm(d, 'desativar o membro');
        if (t) { msg2.textContent = t; return; }
        j.trocar('Acesso desativado', h('p', null, 'Acesso desativado. Use "Apagar autenticador" na lista de membros e peça para a pessoa cadastrar de novo, com você ao lado.'),
          h('div', { class: 'botoes' }, botao('Fechar', 'p', () => j.close())));
        j.querySelector('button').focus();
      }));
      j.trocar('Acesso ativado',
        h('dl', { class: 'destaque-box' },
          h('dt', null, 'Autenticador ativado'), h('dd', null, r.autenticador || '—'),
          h('dt', null, 'Cadastrado em'), h('dd', null, r.cadastrado_em ? fDH(r.cadastrado_em) : '—')),
        h('p', null, 'Confira com a pessoa: o nome na tela dela tem de ser exatamente este. Se não for, desative agora: alguém pode ter cadastrado outro autenticador neste login.'),
        msg2, h('div', { class: 'botoes' }, confere, naoConfere));
      confere.focus();
    }
  }

  // T13 Registro de acessos
  const VISAO = {
    meus_projetos: 'Lista de projetos', backlog: 'Backlog', historico_item: 'Histórico de item', sincronizacoes: 'Diário',
    adm_projetos: 'Cadastro de projetos (leitura)', adm_projeto_salvar: 'Cadastro de projeto', adm_vitrine: 'Vitrine',
    adm_membro_incluir: 'Inclusão de membro', adm_membro_ativar: 'Ativação de membro', adm_membro_desativar: 'Desativação de membro',
    adm_membro_resetar_autenticador: 'Autenticador apagado', adm_membro_projeto: 'Projetos de membro', adm_membros: 'Lista de membros',
    adm_acessos: 'Registro de acessos',
    atividade_resumo: 'Atividade: fluxo', atividade_execucoes: 'Atividade: registro', atividade_mensal: 'Atividade: totais por mês',
    adm_atividade_apagar_apelido: 'Execuções de um apelido apagadas', adm_vitrine_atividade: 'Atividade na vitrine'
  };
  const RESULTADO = {
    ok: 'Consultou', negado_sem_login: 'Recusado: sem login', negado_membro: 'Recusado: não é membro',
    negado_aal: 'Recusado: sem o código do autenticador', negado_inativo: 'Recusado: acesso desativado ou login bloqueado',
    negado_fator: 'Recusado: autenticador diferente (membro suspenso)', negado_projeto: 'Recusado: projeto não liberado',
    negado_admin: 'Recusado: não é administrador', negado_parametro: 'Recusado: pedido inválido',
    negado_atividade: 'Recusado: sem permissão para a atividade'
  };
  async function admAcessos(alvo) {
    const tok = S.navTok;
    const per = h('select', { id: 'f-periodo' }, [[7, 'Últimos 7 dias'], [30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [180, 'Últimos 180 dias']].map(([v, t]) => h('option', { value: String(v) }, t)));
    per.value = String(S.acessosDias);
    const res = h('select', { id: 'f-resultado' }, h('option', { value: 'todos' }, 'Todos'), h('option', { value: 'recusas' }, 'Só as recusas'), h('option', { value: 'fator' }, 'Só autenticador diferente'));
    res.value = S.acessosFiltro;
    const area = h('div');
    alvo.replaceChildren(
      h('p', { class: 'muted' }, 'Cada consulta ao painel fica registrada por 180 dias, sem o conteúdo consultado. Use só para segurança: este registro não serve para avaliar pessoas.'),
      h('div', { class: 'filtros' },
        h('div', { class: 'campo' }, h('label', { for: 'f-periodo' }, 'Período'), per),
        h('div', { class: 'campo' }, h('label', { for: 'f-resultado' }, 'Resultado'), res)),
      area);
    per.addEventListener('change', () => { S.acessosDias = Number(per.value); S.acessos = null; carregar(); });
    res.addEventListener('change', () => { S.acessosFiltro = res.value; desenhar(); });
    async function carregar() {
      area.replaceChildren(carregando('Carregando o registro de acessos...'));
      let r;
      try {
        if (!S.membros) { const ms = await carregarMembros(); if (ms === null) return tratarNegado('admin'); }
        r = await rpc('adm_acessos', { p_dias: S.acessosDias });
      } catch (e) {
        if (e === ERRO_SESSAO) return;
        area.replaceChildren(erroCarga('o registro de acessos', e, carregar)); return;
      }
      if (tok !== S.navTok) return;
      if (negado(r)) return tratarNegado('admin');
      S.acessos = (r && r.acessos) || [];
      desenhar();
    }
    function quem(a) {
      if (!a.user_id) return 'Sem login';
      const m = (S.membros || []).find(x => x.user_id === a.user_id);
      return m && m.email ? m.email : 'Login fora da lista (' + String(a.user_id).slice(0, 8) + ')';
    }
    function desenhar() {
      const todos = S.acessos || [];
      const vis = todos.filter(a => S.acessosFiltro === 'todos' || (S.acessosFiltro === 'recusas' ? a.resultado !== 'ok' : a.resultado === 'negado_fator'));
      const partes = [h('p', { class: 'contador', 'aria-live': 'polite' }, 'Mostrando ' + vis.length + ' registros.')];
      if (todos.length >= 1000) partes.push(faixa('info', 'ℹ', 'Mostrando os 1.000 registros mais recentes do período. Escolha um período menor para ver os mais antigos.'));
      if (!vis.length) { partes.push(vazio('Nenhum acesso registrado neste período.')); area.replaceChildren(...partes); return; }
      partes.push(h('table', { class: 'resp' },
        h('caption', { class: 'sr' }, 'Registro de acessos'),
        h('thead', null, h('tr', null, ['Data', 'Quem', 'O que', 'Projeto', 'Resultado'].map(t => h('th', { scope: 'col' }, t)))),
        h('tbody', null, vis.map(a => {
          const fator = a.resultado === 'negado_fator';
          const proj = a.filtros && typeof a.filtros.projeto === 'string' ? a.filtros.projeto : null;
          const rep = a.quantidade > 1 ? ' · ' + a.quantidade + ' tentativas entre ' + fHora(a.em) + ' e ' + fHora(a.ultima_em) : '';
          return h('tr', { class: fator ? 'destaque' : null },
            h('td', { 'data-r': 'Data' }, fDH(a.em)),
            h('td', { 'data-r': 'Quem' }, quem(a)),
            h('td', { 'data-r': 'O que' }, VISAO[a.visao] || String(a.visao || ''), a.exportou ? ' · Exportou' : null,
              // o apelido nunca aparece aqui: só a marca de que houve filtro por apelido
              a.filtros && a.filtros.apelido === true ? ' · filtrado por apelido' : null,
              a.filtros && a.filtros.atualizacao === true ? ' · atualização automática' : null),
            h('td', { 'data-r': 'Projeto' }, proj ? h('span', { class: 'mono' }, proj) : vazioTraco()),
            h('td', { 'data-r': 'Resultado' }, fator ? h('span', { 'aria-hidden': 'true' }, '⚠ ') : null, (RESULTADO[a.resultado] || String(a.resultado || '')) + rep));
        }))));
      area.replaceChildren(...partes);
    }
    if (S.acessos) desenhar(); else carregar();
  }

  // ---------------------------------------------------------------------
  // Início: com sessão guardada nesta aba (F5), confere e volta à rota; sem ela, entrada
  // ---------------------------------------------------------------------
  app.hidden = false;
  const veioDeJ1 = location.hash === '#sessao-terminou';
  S.rotaPedida = veioDeJ1 ? '' : location.hash;
  if (veioDeJ1) history.replaceState(null, '', BASE);
  if (!veioDeJ1 && haviaSessao) retomarSessao();
  else telaEntrada({ sessaoTerminou: veioDeJ1 });
})();
