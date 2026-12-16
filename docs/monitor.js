// Time de agentes · Modo monitor: página pública, sem login, para ficar aberta num monitor da equipe.
// Especificação: painel-monitor-spec.md (aprovada pelo dono em 16/12/2026), com as respostas de
// 16/12/2026: atividade na vitrine continua ligada; os dois tamanhos (1920×1080 e 1366×768);
// backlog de mais de um projeto somado.
//
// Regras desta página:
// - lê só a função pública time_agentes_api.vitrine(), com a chave publicável de config.js, por
//   fetch direto (sem supabase-js: não há login, e assim nada de sessão é criado nem lido);
// - não grava nem lê nada em localStorage, sessionStorage, cookies, IndexedDB ou cache; nunca
//   toca a chave da sessão da gestão (ta-gestao). Tudo fica na memória da aba;
// - nada de pessoa: a vitrine não devolve, e a página não inventa;
// - todo dado do banco entra como texto (textContent / append de string); nenhum innerHTML
//   (a política de conteúdo recusa, por Trusted Types);
// - leitura a cada 30 s, contados do fim da anterior, com 10 s de limite; leituras extras quando a
//   aba volta a ficar visível, quando a rede volta e às 0h00min30s; recarga da página às 4h.
(function () {
  'use strict';

  // Proteção contra moldura: dentro de outra página, não mostra nada.
  if (window.top !== window.self) return;

  const CFG = window.TA_CONFIG;
  const URL_RPC = CFG.url + '/rest/v1/rpc/vitrine';
  const CICLO_MS = 30000, LIMITE_MS = 10000, SEM_CONEXAO_MS = 2 * 60000, ANTIGO_MS = 5 * 60000;

  // ---------------------------------------------------------------------
  // Catálogo na ordem do fluxo de trabalho. CÓPIA da lista AGENTES de docs/app.js (código, nome e
  // linha de apoio; o fator de horas fica só lá). Mudar as duas juntas: o teste
  // testes-tela/monitor.spec.js confere que são iguais. Código do QA: qa-revisor.
  // ---------------------------------------------------------------------
  const AGENTES = [
    ['product-owner', 'Product Owner', 'Escreve os requisitos'],
    ['cientista-de-dados', 'Cientista de dados', 'Métricas e análises'],
    ['go-to-market', 'Go-to-market', 'Cliente, preço e funil'],
    ['arquiteto', 'Arquiteto', 'Propõe opções e registra ADRs'],
    ['ux-ui', 'UX/UI', 'Desenha as telas e o visual'],
    ['dev-backend', 'Dev Backend/DBA', 'Banco, regras de acesso, testes'],
    ['dev-frontend', 'Dev Frontend', 'Constrói as telas'],
    ['qa-revisor', 'QA', 'Confere contra os requisitos'],
    ['seguranca-lgpd', 'Segurança/LGPD', 'Revisa riscos e dados pessoais'],
    ['devops', 'DevOps', 'Esteira: verifica o PR e publica']
  ].map(([codigo, nome, apoio]) => Object.freeze({ codigo, nome, apoio }));
  const CODIGOS = new Set(AGENTES.map(a => a.codigo));

  // ---------------------------------------------------------------------
  // Datas e números, sempre em America/Sao_Paulo (o servidor conta "hoje" nesse fuso)
  // ---------------------------------------------------------------------
  const TZ = 'America/Sao_Paulo';
  const fHMS = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const fHM = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fDM = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
  const fSem = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long' });
  const fYMD = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fPartes = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const fN = new Intl.NumberFormat('pt-BR');
  const semana = d => { const s = fSem.format(d).replace('-feira', ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  const dataCab = d => semana(d) + ', ' + fDM.format(d);
  const dia = d => fYMD.format(d);
  function dataCurta(d) {
    const agora = new Date();
    const hoje = dia(agora), ontem = dia(new Date(agora.getTime() - 86400000)), x = dia(d);
    return (x === hoje ? 'hoje' : x === ontem ? 'ontem' : fDM.format(d)) + ', ' + fHM.format(d);
  }
  // segundos desde 0h em São Paulo, e milissegundos até o próximo horário (em segundos do dia) lá
  function segDoDia(d) {
    const p = {};
    fPartes.formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return (Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second);
  }
  function msAte(segAlvo) {
    const agora = new Date();
    let s = (segAlvo - segDoDia(agora) + 86400) % 86400;
    if (s === 0) s = 86400;
    return Math.max(1000, s * 1000 - agora.getMilliseconds());
  }

  // ---------------------------------------------------------------------
  // DOM: texto sempre como texto
  // ---------------------------------------------------------------------
  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of filhos.flat()) {
      if (f == null || f === false) continue;
      el.append(typeof f === 'string' || typeof f === 'number' ? String(f) : f);
    }
    return el;
  }
  const $ = id => document.getElementById(id);

  // ---------------------------------------------------------------------
  // Leitura da vitrine
  // ---------------------------------------------------------------------
  const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
  const objeto = v => v != null && typeof v === 'object' && !Array.isArray(v);
  const lista = v => (Array.isArray(v) ? v.filter(objeto) : []);
  function dataOuNulo(v) {
    if (v == null || v === '') return null;
    const d = new Date(String(v));
    return isNaN(d.getTime()) ? null : d;
  }
  // Confere a forma da resposta e fica só com o que a tela usa (projetos[].itens não é usado).
  function normalizar(j) {
    if (!objeto(j) || !Array.isArray(j.projetos)) throw new Error('resposta fora do contrato');
    const projetos = lista(j.projetos).map(p => {
      const n = objeto(p.numeros) ? p.numeros : {};
      return { nome: String(p.nome != null ? p.nome : (p.id != null ? p.id : '')), copia_em: dataOuNulo(p.copia_em),
        numeros: { abertos: num(n.abertos), prioridade_1: num(n.prioridade_1), concluidos: num(n.concluidos) } };
    });
    let ativ = null;
    if (objeto(j.atividade)) {
      ativ = {
        agora: lista(j.atividade.agora).map(x => ({ agente: String(x.agente), n: num(x.rodando) })).filter(x => x.n > 0),
        hoje: lista(j.atividade.hoje).map(x => ({ agente: String(x.agente), n: num(x.execucoes) })).filter(x => x.n > 0)
      };
    }
    return { projetos, ativ };
  }

  function cabecalhos() {
    const c = { 'apikey': CFG.chave, 'Content-Type': 'application/json', 'Accept': 'application/json', 'Content-Profile': CFG.schema };
    // chave antiga (JWT anon) também vai no Authorization; a nova (sb_publishable_) só no apikey
    if (/^eyJ/.test(CFG.chave)) c.Authorization = 'Bearer ' + CFG.chave;
    return c;
  }

  const S = {
    dados: null,        // última resposta boa, normalizada
    ultimoOk: null,     // horário (ms) da última leitura boa
    ultimaDeuCerto: false,
    tentou: false,
    lendo: false, lerDeNovo: false,
    tCiclo: null, tSem: null, tAntigo: null,
    recarregarPendente: false,
    situAnterior: '',
    avisoWake: false
  };

  async function ler() {
    if (S.lendo) { S.lerDeNovo = true; return; }
    S.lendo = true;
    clearTimeout(S.tCiclo);
    const ctl = new AbortController();
    const tLimite = setTimeout(() => ctl.abort(), LIMITE_MS);
    try {
      const r = await fetch(URL_RPC, { method: 'POST', headers: cabecalhos(), body: '{}', signal: ctl.signal,
        credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = normalizar(await r.json());
      S.dados = d;
      S.ultimoOk = Date.now();
      S.ultimaDeuCerto = true;
    } catch (e) {
      S.ultimaDeuCerto = false;
      // o motivo vai para o console, não para a tela (spec, 8.5)
      console.warn('Monitor: a leitura da vitrine falhou (' + (e && e.name === 'AbortError' ? 'mais de 10 s' : (e && e.message) || 'erro') + ').');
    } finally {
      clearTimeout(tLimite);
      S.tentou = true;
      S.lendo = false;
    }
    if (S.ultimaDeuCerto && S.recarregarPendente) { location.reload(); return; }
    agendarAvisosDeConexao();
    desenhar();
    if (S.lerDeNovo) { S.lerDeNovo = false; ler(); return; }
    S.tCiclo = setTimeout(ler, CICLO_MS);
  }

  // A situação da conexão muda com o tempo sem leitura boa: redesenha nos limites de 2 e 5 min.
  function agendarAvisosDeConexao() {
    clearTimeout(S.tSem); clearTimeout(S.tAntigo);
    if (S.ultimoOk == null) return;
    const idade = Date.now() - S.ultimoOk;
    if (idade < SEM_CONEXAO_MS) S.tSem = setTimeout(desenhar, SEM_CONEXAO_MS - idade);
    if (idade < ANTIGO_MS) S.tAntigo = setTimeout(desenhar, ANTIGO_MS - idade);
  }

  // ---------------------------------------------------------------------
  // Desenho
  // ---------------------------------------------------------------------
  const cartoes = [];
  function montarGrade() {
    const grade = $('grade');
    AGENTES.forEach((a, i) => {
      const sit = h('div', { class: 'sit', 'aria-hidden': 'true' });
      const n = h('span', { class: 'n' });
      const hoje = h('span', { class: 'hoje' });
      const li = h('li', { class: 'ag sem-dado', 'data-agente': a.codigo },
        h('div', { class: 'nome', 'aria-hidden': 'true' }, h('span', { class: 'ord' }, String(i + 1)), h('span', { class: 'nm' }, nomeQuebravel(a.nome))),
        h('p', { class: 'apoio', 'aria-hidden': 'true' }, a.apoio),
        sit,
        h('div', { class: 'num', 'aria-hidden': 'true' }, n, hoje));
      grade.append(li);
      cartoes.push({ a, li, sit, n, hoje });
    });
  }
  // "Segurança/LGPD" e "Dev Backend/DBA": a quebra de linha vai depois da barra, não no meio da palavra
  const nomeQuebravel = nome => nome.split('/').flatMap((p, i) => (i ? ['/', h('wbr'), p] : [p]));
  const traco = () => h('span', { class: 'traco' }, '—');
  const execucoes = e => e + (e === 1 ? ' execução' : ' execuções');

  function estadoAtual() {
    const agora = new Date();
    const ok = S.ultimoOk != null;
    const fase = ok ? 'ok' : (S.tentou ? 'erro' : 'carregando');
    const idade = ok ? agora.getTime() - S.ultimoOk : 0;
    const conexao = !ok ? 'ok' : idade >= ANTIGO_MS ? 'antigo' : idade >= SEM_CONEXAO_MS ? 'sem' : 'ok';
    const antigo = conexao === 'antigo';
    const quando = ok ? new Date(S.ultimoOk) : null;
    // dado antigo que atravessou a meia-noite: os números "hoje" já não são de hoje (spec, 9.3)
    const virada = antigo && dia(agora) !== dia(quando);
    return { agora, fase, conexao, antigo, virada, quando, horaHM: quando ? fHM.format(quando) : '',
      ativ: ok ? S.dados.ativ : null, projetos: ok ? S.dados.projetos : [] };
  }

  function desenhar() {
    const E = estadoAtual();
    const ok = E.fase === 'ok';

    // cabeçalho: a data é a de São Paulo no momento em que a resposta chegou (spec, 9.3)
    $('data').textContent = dataCab(ok && !E.virada ? E.quando : E.agora);
    const situ = $('situ');
    situ.replaceChildren();
    let anuncio;
    if (E.fase === 'carregando') { situ.append('Carregando...'); anuncio = 'Carregando os dados.'; }
    else if (E.fase === 'erro') { situ.append('Ainda sem dados'); anuncio = 'Sem conexão com o painel.'; }
    else if (E.conexao === 'ok') { situ.append('Atualizado às ' + fHMS.format(E.quando)); anuncio = 'Dados em dia.'; }
    else {
      situ.append(h('span', { class: 'selo-aviso' }, h('span', { 'aria-hidden': 'true' }, '⚠ '), 'Sem conexão desde ' + E.horaHM + ' · tentando a cada 30 s'));
      anuncio = 'Sem conexão desde ' + E.horaHM + '.';
    }
    // só a mudança de situação é anunciada, não cada atualização (spec, 8.2)
    if (anuncio !== S.situAnterior) { $('situ-anuncio').textContent = anuncio; S.situAnterior = anuncio; }

    // faixa sobre a grade
    const fx = $('faixa-agentes');
    fx.replaceChildren();
    if (E.fase === 'erro') fx.append(h('div', { class: 'faixa erro' }, h('span', { 'aria-hidden': 'true' }, '✕'),
      h('div', null, h('strong', null, 'Não foi possível ler os dados do painel. '),
        h('span', { class: 'menor' }, 'Tentando de novo a cada 30 s. Se continuar, confira a internet deste computador.'))));
    else if (ok && !E.ativ) fx.append(h('div', { class: 'faixa' }, h('span', { 'aria-hidden': 'true' }, 'ℹ'),
      h('div', null, h('strong', null, 'A atividade dos agentes não está publicada agora. '),
        h('span', { class: 'menor' }, 'Os cartões voltam a mostrar quem está rodando assim que a publicação for ligada.'))));
    else if (E.antigo) fx.append(h('div', { class: 'faixa aviso' }, h('span', { 'aria-hidden': 'true' }, '⚠'),
      h('div', null, h('strong', null, 'Dados de ' + E.horaHM + '. Podem não ser os de agora.'))));
    $('area-agentes').classList.toggle('com-faixa', fx.childElementCount > 0);

    // os dez cartões, atualizados no lugar (sem piscar os que não mudaram)
    const agora = new Map(), hoje = new Map();
    if (ok && E.ativ) {
      E.ativ.agora.forEach(x => agora.set(x.agente, (agora.get(x.agente) || 0) + x.n));
      E.ativ.hoje.forEach(x => hoje.set(x.agente, (hoje.get(x.agente) || 0) + x.n));
    }
    cartoes.forEach(c => {
      const r = agora.get(c.a.codigo) || 0, e = hoje.get(c.a.codigo) || 0;
      let cls = 'ag', sit, n, rotulo;
      if (!ok || !E.ativ) {
        cls += ' sem-dado'; sit = traco(); n = '—'; rotulo = c.a.nome + ': sem dados.';
      } else if (E.antigo) {
        cls += ' antigo';
        sit = r ? h('span', { class: 'selo-rodava' }, h('span', { 'aria-hidden': 'true' }, '◌'), 'RODAVA ÀS ' + E.horaHM) : h('span', { class: 'parado' }, 'Parado');
        n = E.virada ? '—' : fN.format(e);
        rotulo = c.a.nome + ': ' + (r ? 'rodava às ' + E.horaHM : 'parado') + (E.virada ? ', sem dados de hoje.' : ', ' + execucoes(e) + ' hoje até ' + E.horaHM + '.');
      } else {
        if (r) { cls += ' run'; sit = h('span', { class: 'selo-run' }, h('span', { 'aria-hidden': 'true' }, '●'), 'RODANDO' + (r > 1 ? ' · ' + r : '')); }
        else sit = h('span', { class: 'parado' }, 'Parado');
        if (!e) cls += ' zero';
        n = fN.format(e);
        rotulo = c.a.nome + ': ' + (r ? 'rodando agora' + (r > 1 ? ', ' + r + ' execuções ao mesmo tempo' : '') : 'parado') + ', ' + execucoes(e) + ' hoje.';
      }
      if (c.li.className !== cls) c.li.className = cls;
      c.li.setAttribute('aria-label', rotulo);
      c.sit.replaceChildren(sit);
      if (c.n.textContent !== n) c.n.textContent = n;
      const hj = n === '—' ? '' : 'hoje';
      if (c.hoje.textContent !== hj) c.hoje.textContent = hj;
    });

    // totais
    const tot = $('totais');
    tot.replaceChildren();
    tot.className = 'totais' + (E.antigo ? ' antigo' : '');
    const grupos = [];
    if (ok && E.ativ) grupos.push(grupoHoje(E, agora, hoje));
    if (ok && E.projetos.length) grupos.push(grupoBacklog(E.projetos));
    if (ok && !grupos.length) tot.append(h('p', { class: 'nada' }, 'Nada publicado na vitrine agora.'));
    if (grupos.length === 1) tot.classList.add('um');
    tot.append(...grupos);

    // rodapé
    const rod = $('rodape');
    rod.replaceChildren(h('span', null, 'Só números, sem nomes de pessoas. “Hoje” conta pela hora de início da execução, no horário de Brasília.'));
    if (ok && E.ativ) {
      const fora = E.ativ.hoje.filter(x => !CODIGOS.has(x.agente)).reduce((s, x) => s + x.n, 0);
      if (fora) rod.append(h('span', { class: 'fora' }, 'Os totais incluem ' + execucoes(fora) + ' de agente que não está nesta tela.'));
    }
    if (S.avisoWake) rod.append(h('span', null, 'Este navegador pode deixar a tela apagar: ajuste a energia do computador.'));
    const dir = h('span', { class: 'dir' });
    if (ok && E.ativ && !E.projetos.length) dir.append('Backlog: nenhum projeto na vitrine pública. · ');
    dir.append('Atualiza a cada 30 s');
    rod.append(dir);
  }

  function cartaoTotal(rotulo, valor, compl, opc) {
    opc = opc || {};
    const v = h('span', { class: 'v' + (opc.zero ? ' zero' : '') }, opc.ponto ? h('span', { class: 'ponto', 'aria-hidden': 'true' }, '●') : null, valor);
    return h('div', { class: 'tot' }, h('dt', null, rotulo), h('dd', null, v, h('span', { class: 'c' }, compl)));
  }
  function grupoHoje(E, agora, hoje) {
    const rod = [...agora.values()].reduce((s, n) => s + n, 0), agRod = agora.size;
    const exec = [...hoje.values()].reduce((s, n) => s + n, 0);
    const usados = AGENTES.filter(a => hoje.get(a.codigo)).length;
    let titulo = 'Hoje · ' + dataCab(E.quando);
    if (E.antigo) titulo += ' · dados de ' + E.horaHM;
    if (E.virada) titulo = 'Hoje · sem dados de hoje (último: ' + semana(E.quando).toLowerCase() + ', ' + fDM.format(E.quando) + ', ' + E.horaHM + ')';
    const rotRod = E.antigo ? 'Rodando às ' + E.horaHM : 'Rodando agora';
    return h('div', { class: 'grupo', 'aria-label': titulo }, h('h2', null, titulo), h('dl', null,
      cartaoTotal(rotRod, fN.format(rod), rod ? 'em ' + agRod + (agRod === 1 ? ' agente' : ' agentes') : 'Nenhum agente rodando', { ponto: rod > 0 && !E.antigo, zero: !rod }),
      cartaoTotal('Execuções hoje', E.virada ? '—' : fN.format(exec), 'desde 0h, horário de Brasília', { zero: !exec && !E.virada }),
      cartaoTotal('Agentes usados hoje', E.virada ? '—' : [String(usados), h('span', { class: 'de' }, ' de ' + AGENTES.length)],
        usados || E.virada ? 'dos agentes desta tela' : 'Nenhum ainda', { zero: !usados && !E.virada })));
  }
  function grupoBacklog(projs) {
    const comCopia = projs.filter(p => p.copia_em), semCopia = projs.filter(p => !p.copia_em);
    const soma = k => comCopia.reduce((s, p) => s + p.numeros[k], 0);
    const nomes = projs.map(p => p.nome);
    const titulo = projs.length === 1 ? 'Backlog · ' + nomes[0]
      : projs.length === 2 ? 'Backlog · ' + nomes[0] + ' e ' + nomes[1]
        : 'Backlog · ' + projs.length + ' projetos';
    const vazio = !comCopia.length;
    const linha = h('p', { class: 'copia' });
    if (vazio) linha.append('Nenhuma cópia do backlog recebida ainda.');
    else {
      const maisAntiga = comCopia.reduce((m, p) => (p.copia_em < m ? p.copia_em : m), comCopia[0].copia_em);
      const velha = Date.now() - maisAntiga.getTime() > 7 * 86400000;
      if (velha) linha.append(h('span', { class: 'atencao' }, h('span', { 'aria-hidden': 'true' }, '⚠ '), 'Cópia de ' + fDM.format(maisAntiga) + ': os números podem estar desatualizados.'));
      else linha.append((comCopia.length > 1 ? 'Cópia mais antiga: ' : 'Cópia do backlog: ') + dataCurta(maisAntiga));
      if (projs.length > 2) linha.append(' · ' + nomes.slice(0, 2).join(', ') + ' e mais ' + (nomes.length - 2));
      if (semCopia.length) linha.append(' · ' + semCopia.map(p => p.nome + ': sem cópia ainda').join(' · '));
    }
    return h('div', { class: 'grupo', 'aria-label': 'Backlog: ' + nomes.join(', ') }, h('h2', null, titulo), h('dl', null,
      cartaoTotal('Abertos', vazio ? '—' : fN.format(soma('abertos')), 'aberto, andamento ou aguardando'),
      cartaoTotal('Prioridade 1', vazio ? '—' : fN.format(soma('prioridade_1')), 'dos abertos'),
      cartaoTotal('Concluídos', vazio ? '—' : fN.format(soma('concluidos')), 'no total')), linha);
  }

  // ---------------------------------------------------------------------
  // Tela cheia, ponteiro e tela ligada (spec, 10.1)
  // ---------------------------------------------------------------------
  function prepararTela() {
    const btn = $('btn-cheia');
    const el = document.documentElement;
    const pedir = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!pedir) btn.hidden = true;
    btn.addEventListener('click', () => {
      try { const p = pedir.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) { /* o navegador recusou: segue sem tela cheia */ }
    });
    document.addEventListener('fullscreenchange', () => { btn.hidden = !!document.fullscreenElement || !pedir; });

    let tCursor = null;
    const mexeu = () => {
      document.body.classList.remove('sem-cursor');
      clearTimeout(tCursor);
      tCursor = setTimeout(() => document.body.classList.add('sem-cursor'), 3000);
    };
    addEventListener('mousemove', mexeu, { passive: true });
    mexeu();
  }

  async function manterLigada() {
    if (document.visibilityState !== 'visible') return;
    try {
      if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') throw new Error('sem wakeLock');
      await navigator.wakeLock.request('screen');
    } catch (e) {
      if (!S.avisoWake) { S.avisoWake = true; desenhar(); }
    }
  }

  // ---------------------------------------------------------------------
  // Relógios: meia-noite (0h00min30s) e recarga diária (4h), horário de São Paulo
  // ---------------------------------------------------------------------
  function agendarMeiaNoite() {
    setTimeout(() => { ler(); agendarMeiaNoite(); }, msAte(30));
  }
  function agendarRecarga() {
    setTimeout(() => {
      // só com a última leitura boa; senão, recarrega na próxima leitura que der certo
      if (S.ultimaDeuCerto) location.reload();
      else { S.recarregarPendente = true; agendarRecarga(); }
    }, msAte(4 * 3600));
  }

  // ---------------------------------------------------------------------
  // Início
  // ---------------------------------------------------------------------
  const claro = new URLSearchParams(location.search).get('tema') === 'claro';
  if (claro) {
    document.documentElement.classList.add('claro');
    $('logo').setAttribute('src', 'marca/realbem-claro.png');
  }
  montarGrade();
  prepararTela();
  $('tela').hidden = false;
  desenhar();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { manterLigada(); ler(); }
  });
  addEventListener('online', () => ler());
  manterLigada();
  agendarMeiaNoite();
  agendarRecarga();
  ler();
})();
