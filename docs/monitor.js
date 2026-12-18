// Time de agentes · Modo monitor: página pública, sem login, para ficar aberta num monitor da equipe.
// Especificação: painel-monitor-spec.md (aprovada pelo dono em 16/12/2026), com as respostas de
// 16/12/2026, e docs/design/monitor-horas (proposta v4, Opção A, e contrato v2, seção 3.8), aprovados
// em 18/12/2026: catálogo lido da vitrine, 10 posições fixas, faixa "Últimos 30 dias".
//
// Regras desta página:
// - lê só a função pública time_agentes_api.vitrine(), com a chave publicável de config.js, por
//   fetch direto (sem supabase-js: não há login, e assim nada de sessão é criado nem lido);
// - não grava nem lê nada em localStorage, sessionStorage, cookies, IndexedDB ou cache; nunca
//   toca a chave da sessão da gestão (ta-gestao). Tudo fica na memória da aba;
// - nada de pessoa: a vitrine não devolve, e a página não inventa;
// - a lista de agentes vem da vitrine (catalogo); a página não guarda lista de reserva;
// - todo dado do banco entra como texto (textContent / append de string); nenhum innerHTML
//   (a política de conteúdo recusa, por Trusted Types). Código de agente só vai para atributo
//   (data-agente) depois de conferido pelo formato;
// - leitura a cada 30 s, contados do fim da anterior, com 10 s de limite; leituras extras quando a
//   aba volta a ficar visível, quando a rede volta e às 0h00min30s; recarga da página às 4h.
(function () {
  'use strict';

  // Proteção contra moldura: dentro de outra página, não mostra nada.
  if (window.top !== window.self) return;

  const CFG = window.TA_CONFIG;
  const URL_RPC = CFG.url + '/rest/v1/rpc/vitrine';
  const CICLO_MS = 30000, LIMITE_MS = 10000, SEM_CONEXAO_MS = 2 * 60000, ANTIGO_MS = 5 * 60000;
  // grade 5×2: dez posições fixas (proposta v4, "Novos agentes")
  const POSICOES = 10;
  // troca de ocupante: 0,3 s para sair e 0,3 s para entrar (o "entrar" é a transição do CSS)
  const TROCA_MS = 300;
  // mesma regra da gestão para mostrar o percentual de concluídas
  const MIN_TERMINADAS_PCT = 10;
  // formato do código do agente (contrato, 2.2): o mesmo do banco e da função ta-aviso
  const RE_CODIGO = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  const codigoValido = c => typeof c === 'string' && c.length >= 2 && c.length <= 40 && RE_CODIGO.test(c);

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
  // Duração no formato da gestão (fDur de app.js): "45 s", "52 min", "13 h 38 min"; 100 h ou mais: "523 h".
  function fDur(seg) {
    const s = Math.max(0, Math.round(Number(seg) || 0));
    if (s === 0) return '0 min';
    if (s < 60) return s + ' s';
    const min = Math.floor(s / 60);
    if (min < 60) return min + ' min';
    const hh = Math.floor(min / 60), mm = min % 60;
    if (hh >= 100) return fN.format(hh) + ' h';
    return hh + ' h ' + String(mm).padStart(2, '0') + ' min';
  }
  // A mesma duração por extenso, para o leitor de tela não ler "h" como letra
  function fDurExtenso(seg) {
    const s = Math.max(0, Math.round(Number(seg) || 0));
    const pl = (n, um, varios) => fN.format(n) + ' ' + (n === 1 ? um : varios);
    if (s === 0) return '0 minutos';
    if (s < 60) return pl(s, 'segundo', 'segundos');
    const min = Math.floor(s / 60);
    if (min < 60) return pl(min, 'minuto', 'minutos');
    const hh = Math.floor(min / 60), mm = min % 60;
    if (hh >= 100 || !mm) return pl(hh, 'hora', 'horas');
    return pl(hh, 'hora', 'horas') + ' e ' + pl(mm, 'minuto', 'minutos');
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
  // somas dos últimos 30 dias (contrato, 3.5); tipo errado = sem dados
  function periodo30(p) {
    if (!objeto(p)) return null;
    const inteiro = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (!['execucoes', 'ok', 'falhou', 'interrompido', 'sem_sinal'].every(k => inteiro(p[k]))) return null;
    const ouNulo = v => (inteiro(v) ? v : null);
    return { execucoes: Math.floor(p.execucoes), ok: Math.floor(p.ok), falhou: Math.floor(p.falhou), interrompido: Math.floor(p.interrompido),
      sem_sinal: Math.floor(p.sem_sinal), com_duracao: num(p.com_duracao), duracao_seg: ouNulo(p.duracao_seg),
      estimativa_seg: ouNulo(p.estimativa_seg), sem_fator: p.sem_fator === true };
  }
  // Confere a forma da resposta e fica só com o que a tela usa (projetos[].itens não é usado).
  // Sem catalogo (ou com catalogo que não é lista): fora do contrato, tratado como leitura que falhou.
  function normalizar(j) {
    if (!objeto(j) || !Array.isArray(j.projetos) || !Array.isArray(j.catalogo)) throw new Error('resposta fora do contrato');
    const projetos = lista(j.projetos).map(p => {
      const n = objeto(p.numeros) ? p.numeros : {};
      return { nome: String(p.nome != null ? p.nome : (p.id != null ? p.id : '')), copia_em: dataOuNulo(p.copia_em),
        numeros: { abertos: num(n.abertos), prioridade_1: num(n.prioridade_1), concluidos: num(n.concluidos) } };
    });
    // item aceito só com código no formato e nome em texto; o resto é ignorado
    const vistos = new Set();
    const catalogo = lista(j.catalogo).filter(x => codigoValido(x.codigo) && typeof x.nome === 'string' && !vistos.has(x.codigo) && vistos.add(x.codigo))
      .map(x => Object.freeze({ codigo: x.codigo, nome: x.nome, apoio: typeof x.apoio === 'string' ? x.apoio : '' }));
    const fluxo = new Map(catalogo.map((a, i) => [a.codigo, i]));
    let ativ = null;
    if (objeto(j.atividade)) {
      const at = j.atividade;
      // agora, hoje e ordem_30d com código fora do catálogo: ignorados
      const por = (arr, campo) => {
        const m = new Map();
        lista(arr).forEach(x => { if (fluxo.has(x.agente)) m.set(x.agente, (m.get(x.agente) || 0) + num(x[campo])); });
        return m;
      };
      let ordem = null;
      if (Array.isArray(at.ordem_30d)) {
        ordem = new Map();
        at.ordem_30d.forEach(c => { if (fluxo.has(c) && !ordem.has(c)) ordem.set(c, ordem.size); });
      }
      const o = objeto(at.outros) ? at.outros : {};
      ativ = { agora: por(at.agora, 'rodando'), hoje: por(at.hoje, 'execucoes'), outros: { rodando: num(o.rodando), execucoes: num(o.execucoes) },
        periodo: periodo30(at.periodo_30d), ordem };
    }
    const chave = catalogo.map(a => a.codigo + '\u0001' + a.nome + '\u0001' + a.apoio).join('\u0002');
    return { projetos, catalogo, fluxo, chave, ativ };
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
    avisoWake: false,
    montada: false,     // as dez posições já foram montadas com um catálogo
    chaveCatalogo: null // catálogo da última montagem (mudou: monta de novo)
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
      // a regra das posições roda só com dado novo (não nos redesenhos dos 2 e 5 min)
      if (!S.montada || d.chave !== S.chaveCatalogo) { posicionar(d, true); S.montada = true; S.chaveCatalogo = d.chave; }
      else posicionar(d, false);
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
  // As dez posições (proposta v4, "Novos agentes: 10 posições fixas")
  // Prioridade: rodando agora > execuções de hoje > ordem de uso em 30 dias > ordem do fluxo.
  // Montagem (ao abrir, na recarga das 4h e quando o catálogo muda): os 10 de maior prioridade, na
  // ordem do fluxo. Depois, a cada leitura, quem está fica no lugar; um agente de fora só entra com
  // prioridade estritamente maior que a do pior da tela (rodando, hoje e 30 dias; empate fica quem
  // está), e ocupa a vaga de quem saiu. Com até 10 agentes no catálogo, ninguém troca.
  // ---------------------------------------------------------------------
  const posicoes = []; // { li, nm, apoio, sit, n, hoje, a: agente | null, t: troca em andamento }
  const reduzMovimento = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function comparadores(d) {
    const at = d.ativ;
    const rod = a => (at && (at.agora.get(a.codigo) || 0) > 0 ? 1 : 0);
    const hj = a => (at ? at.hoje.get(a.codigo) || 0 : 0);
    const pos30 = a => (at && at.ordem ? (at.ordem.has(a.codigo) ? at.ordem.get(a.codigo) : 1e6) : 0);
    // > 0: a tem mais prioridade que b, pelos critérios 1 a 3
    const cmp3 = (a, b) => (rod(a) - rod(b)) || (hj(a) - hj(b)) || (pos30(b) - pos30(a));
    // com o desempate final pela ordem do fluxo (quem vem antes ganha)
    const cmp = (a, b) => cmp3(a, b) || (d.fluxo.get(b.codigo) - d.fluxo.get(a.codigo));
    return { cmp3, cmp };
  }

  function posicionar(d, montar) {
    const { cmp3, cmp } = comparadores(d);
    if (montar) {
      const escolhidos = d.catalogo.slice().sort((a, b) => cmp(b, a)).slice(0, POSICOES)
        .sort((a, b) => d.fluxo.get(a.codigo) - d.fluxo.get(b.codigo));
      posicoes.forEach((p, i) => ocupar(p, escolhidos[i] || null, false));
      return;
    }
    let dentro = posicoes.filter(p => p.a).map(p => p.a);
    const naTela = new Set(dentro.map(a => a.codigo));
    const fora = d.catalogo.filter(a => !naTela.has(a.codigo)).sort((a, b) => cmp(b, a));
    const entram = [], saem = new Set();
    for (const c of fora) {
      const pior = dentro.slice().sort(cmp)[0];
      if (!pior || cmp3(c, pior) <= 0) break;
      dentro = dentro.filter(x => x !== pior).concat([c]);
      entram.push(c); saem.add(pior.codigo);
    }
    // a primeira vaga livre (esquerda para a direita, de cima para baixo) vai para quem tem mais prioridade
    posicoes.filter(p => p.a && saem.has(p.a.codigo)).forEach((p, i) => ocupar(p, entram[i], true));
  }

  function ocupar(p, a, animar) {
    clearTimeout(p.t); p.t = null;
    p.li.classList.remove('saindo');
    p.a = a;
    p.li.hidden = !a;
    if (a) p.li.setAttribute('data-agente', a.codigo); else p.li.removeAttribute('data-agente');
    if (animar && !reduzMovimento()) {
      // o conteúdo some em 0,3 s, troca, e o novo aparece em 0,3 s (sem deslizar e sem selo)
      p.li.classList.add('saindo');
      p.t = setTimeout(() => { p.t = null; p.li.classList.remove('saindo'); identidade(p); desenharCartao(p, estadoAtual()); }, TROCA_MS);
    } else identidade(p);
  }
  function identidade(p) {
    p.nm.replaceChildren(...(p.a ? nomeQuebravel(p.a.nome) : []));
    p.apoio.textContent = p.a ? p.a.apoio : '';
  }

  // ---------------------------------------------------------------------
  // Desenho
  // ---------------------------------------------------------------------
  function montarGrade() {
    const grade = $('grade');
    for (let i = 0; i < POSICOES; i++) {
      const nm = h('span', { class: 'nm' });
      const apoio = h('p', { class: 'apoio', 'aria-hidden': 'true' });
      const sit = h('div', { class: 'sit', 'aria-hidden': 'true' });
      const n = h('span', { class: 'n' });
      const hoje = h('span', { class: 'hoje' });
      // corte de nome e apoio longos só pelo CSS; o nome inteiro fica no aria-label
      const li = h('li', { class: 'ag sem-dado' },
        h('div', { class: 'nome', 'aria-hidden': 'true' }, nm), apoio, sit,
        h('div', { class: 'num', 'aria-hidden': 'true' }, n, hoje));
      grade.append(li);
      posicoes.push({ li, nm, apoio, sit, n, hoje, a: null, t: null });
    }
  }
  // "Segurança/LGPD" e "Dev Backend/DBA": a quebra de linha vai depois da barra, não no meio da palavra
  const nomeQuebravel = nome => nome.split('/').flatMap((p, i) => (i ? ['/', h('wbr'), p] : [p]));
  const traco = () => h('span', { class: 'traco' }, '—');
  const execucoes = e => fN.format(e) + (e === 1 ? ' execução' : ' execuções');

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
      d: ok ? S.dados : null, ativ: ok ? S.dados.ativ : null, projetos: ok ? S.dados.projetos : [] };
  }

  function desenharCartao(p, E) {
    const li = p.li;
    const ok = E.fase === 'ok';
    if (!p.a) {
      // antes da primeira leitura boa: dez posições vazias, "sem dados"
      if (!S.montada) {
        if (li.className !== 'ag sem-dado') li.className = 'ag sem-dado';
        li.setAttribute('aria-label', 'Sem dados.');
        p.sit.replaceChildren(traco());
        p.n.textContent = '—'; p.hoje.textContent = '';
      }
      return;
    }
    const a = p.a, at = E.ativ;
    const r = at ? at.agora.get(a.codigo) || 0 : 0, e = at ? at.hoje.get(a.codigo) || 0 : 0;
    let cls = 'ag', sit, n, rotulo;
    if (!ok || !at) {
      cls += ' sem-dado'; sit = traco(); n = '—'; rotulo = a.nome + ': sem dados.';
    } else if (E.antigo) {
      cls += ' antigo';
      sit = r ? h('span', { class: 'selo-rodava' }, h('span', { 'aria-hidden': 'true' }, '◌'), 'RODAVA ÀS ' + E.horaHM) : h('span', { class: 'parado' }, 'Parado');
      n = E.virada ? '—' : fN.format(e);
      rotulo = a.nome + ': ' + (r ? 'rodava às ' + E.horaHM : 'parado') + (E.virada ? ', sem dados de hoje.' : ', ' + execucoes(e) + ' hoje até ' + E.horaHM + '.');
    } else {
      if (r) { cls += ' run'; sit = h('span', { class: 'selo-run' }, h('span', { 'aria-hidden': 'true' }, '●'), 'RODANDO' + (r > 1 ? ' · ' + r : '')); }
      else sit = h('span', { class: 'parado' }, 'Parado');
      if (!e) cls += ' zero';
      n = fN.format(e);
      rotulo = a.nome + ': ' + (r ? 'rodando agora' + (r > 1 ? ', ' + r + ' execuções ao mesmo tempo' : '') : 'parado') + ', ' + execucoes(e) + ' hoje.';
    }
    li.setAttribute('aria-label', rotulo);
    // durante a troca, o conteúdo antigo termina de sair; o novo é desenhado no fim dela
    if (p.t) return;
    if (li.className !== cls) li.className = cls;
    p.sit.replaceChildren(sit);
    if (p.n.textContent !== n) p.n.textContent = n;
    const hj = n === '—' ? '' : 'hoje';
    if (p.hoje.textContent !== hj) p.hoje.textContent = hj;
  }

  // agentes do catálogo que estão rodando e não ocupam nenhuma das dez posições (contrato, 3.8)
  function rodandoForaDaTela(d) {
    if (!d.ativ) return 0;
    const naTela = new Set(posicoes.filter(p => p.a).map(p => p.a.codigo));
    return d.catalogo.filter(a => (d.ativ.agora.get(a.codigo) || 0) > 0 && !naTela.has(a.codigo)).length;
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

    // as dez posições, atualizadas no lugar (sem piscar as que não mudaram)
    posicoes.forEach(p => desenharCartao(p, E));

    // totais
    const tot = $('totais');
    tot.replaceChildren();
    tot.className = 'totais' + (E.antigo ? ' antigo' : '');
    const grupos = [];
    if (ok && E.ativ) grupos.push(grupoHoje(E));
    if (ok && E.projetos.length) grupos.push(grupoBacklog(E.projetos));
    if (ok && !grupos.length) tot.append(h('p', { class: 'nada' }, 'Nada publicado na vitrine agora.'));
    if (grupos.length === 1) tot.classList.add('um');
    tot.append(...grupos);

    desenharTrinta(E);

    // rodapé
    const rod = $('rodape');
    rod.replaceChildren(h('span', null, 'Só números, sem nomes de pessoas. “Hoje” conta pela hora de início da execução, no horário de Brasília.'),
      h('span', null, 'Squad humana: estimativa, duração × fator de cada papel.'));
    if (ok && E.ativ && E.ativ.outros.execucoes) rod.append(h('span', { class: 'fora' }, 'Os totais incluem ' + execucoes(E.ativ.outros.execucoes) + ' de agente que não está no catálogo.'));
    if (S.avisoWake) rod.append(h('span', null, 'Este navegador pode deixar a tela apagar: ajuste a energia do computador.'));
    const dir = h('span', { class: 'dir' });
    if (ok && E.ativ && !E.projetos.length) dir.append('Backlog: nenhum projeto na vitrine pública. · ');
    dir.append('Atualiza a cada 30 s');
    rod.append(dir);
  }

  function cartaoTotal(rotulo, valor, compl, opc) {
    opc = opc || {};
    const v = h('span', { class: 'v' + (opc.zero ? ' zero' : '') }, valor);
    return h('div', { class: 'tot' }, h('dt', null, rotulo), h('dd', null, v, h('span', { class: 'c' + (opc.classeC ? ' ' + opc.classeC : '') }, compl)));
  }
  function grupoHoje(E) {
    const d = E.d, at = E.ativ, T = d.catalogo.length;
    const exec = [...at.hoje.values()].reduce((s, n) => s + n, 0) + at.outros.execucoes;
    const usados = d.catalogo.filter(a => at.hoje.get(a.codigo)).length;
    let titulo = 'Hoje · ' + dataCab(E.quando);
    if (E.antigo) titulo += ' · dados de ' + E.horaHM;
    if (E.virada) titulo = 'Hoje · sem dados de hoje (último: ' + semana(E.quando).toLowerCase() + ', ' + fDM.format(E.quando) + ', ' + E.horaHM + ')';
    // total do time: até 10, como antes ("6 de 10"); acima, "15 no time · 10 na tela" ou "● N rodando fora da tela"
    let compl = usados || E.virada ? 'dos agentes desta tela' : 'Nenhum ainda', classeC = null;
    if (T > POSICOES) {
      const fora = E.antigo ? 0 : rodandoForaDaTela(d);
      if (fora) {
        classeC = 'fora-tela';
        compl = [h('span', { 'aria-hidden': 'true' }, '● '), h('span', { 'aria-hidden': 'true' }, fora + ' rodando fora da tela'),
          h('span', { class: 'sr' }, fora + (fora === 1 ? ' agente' : ' agentes') + ' rodando fora da tela')];
      } else compl = T + ' no time · ' + POSICOES + ' na tela';
    }
    return h('div', { class: 'grupo', 'aria-label': titulo }, h('h2', null, titulo), h('dl', null,
      cartaoTotal('Execuções hoje', E.virada ? '—' : fN.format(exec), 'desde 0h, de todos os agentes', { zero: !exec && !E.virada }),
      cartaoTotal('Agentes usados hoje', E.virada ? '—' : [String(usados), h('span', { class: 'de' }, ' de ' + T)], compl, { zero: !usados && !E.virada, classeC })));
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

  // Faixa "Últimos 30 dias" (proposta v4, Opção A): cinco blocos, lidos da foto do servidor.
  // opc: sem (traço apagado), zero (número apagado), falado (texto por extenso para o leitor de tela)
  function bloco(rotulo, valor, compl, opc) {
    opc = opc || {};
    const oculto = opc.falado ? 'true' : null;
    return h('div', { class: 'bl' }, h('dt', null, rotulo), h('dd', null,
      h('span', { class: 'v' + (opc.sem ? ' sem' : '') + (opc.zero ? ' zero' : ''), 'aria-hidden': oculto }, valor),
      h('span', { class: 'c', 'aria-hidden': oculto }, compl),
      opc.falado ? h('span', { class: 'sr' }, opc.falado) : null));
  }
  function desenharTrinta(E) {
    const sec = $('trinta');
    const p = E.fase === 'ok' && E.ativ ? E.ativ.periodo : null;
    sec.className = 'trinta' + (p && E.antigo ? ' antigo' : '');
    const per = p && E.antigo
      ? h('h2', { class: 'per' }, h('span', null, '30 dias'), ' ', h('span', null, 'até ' + E.horaHM))
      : h('h2', { class: 'per' }, h('span', null, 'Últimos'), ' ', h('span', null, '30 dias'));
    const R = ['Execuções', 'Concluídas', 'Não concluídas', 'Horas de trabalho dos agentes', 'Horas de uma squad humana'];
    let blocos;
    if (!p) {
      // carregando, falha, atividade desligada ou servidor ainda sem esses números
      blocos = R.map(r => bloco(r, '—', 'sem dados', { sem: true }));
    } else if (p.execucoes === 0) {
      blocos = [bloco(R[0], '0', 'Nenhuma no período', { zero: true }), bloco(R[1], '0', '—', { zero: true }), bloco(R[2], '0', 'Nenhuma', { zero: true }),
        bloco(R[3], '0 min', '—', { zero: true, falado: '0 minutos' }), bloco(R[4], '0 min', 'Estimativa', { zero: true, falado: '0 minutos, estimativa' })];
    } else {
      const nao = p.falhou + p.interrompido + p.sem_sinal, terminadas = p.ok + nao;
      const complOk = terminadas >= MIN_TERMINADAS_PCT ? Math.round(p.ok * 100 / terminadas) + '% das que terminaram' : 'Das ' + terminadas + ' que terminaram';
      // horas null com execuções no período: menos de 10 concluídas (a página não refaz a conta)
      let horas, squad;
      if (p.duracao_seg === null) horas = bloco(R[3], '—', 'Aparece após 10 concluídas', { sem: true, falado: 'aparecem após 10 execuções concluídas' });
      else {
        const media = p.com_duracao ? p.duracao_seg / p.com_duracao : null;
        horas = bloco(R[3], fDur(p.duracao_seg), media === null ? '—' : 'Média de ' + fDur(media) + ' por execução',
          { falado: fDurExtenso(p.duracao_seg) + (media === null ? '' : ', média de ' + fDurExtenso(media) + ' por execução') });
      }
      if (p.estimativa_seg === null) squad = bloco(R[4], '—', 'Estimativa · após 10 concluídas', { sem: true, falado: 'aparecem após 10 execuções concluídas' });
      else {
        const c = p.sem_fator ? 'Estimativa · exclui papéis sem fator' : 'Estimativa';
        squad = bloco(R[4], fDur(p.estimativa_seg), c, { falado: fDurExtenso(p.estimativa_seg) + ', ' + c.replace(' · ', ', ').toLowerCase() });
      }
      blocos = [bloco(R[0], fN.format(p.execucoes), 'de todos os agentes'), bloco(R[1], fN.format(p.ok), complOk, { zero: !p.ok }),
        bloco(R[2], fN.format(nao), nao ? 'Falhou ' + p.falhou + ' · Interrompidas ' + p.interrompido + ' · Sem sinal ' + p.sem_sinal : 'Nenhuma', { zero: !nao }),
        horas, squad];
    }
    sec.replaceChildren(per, h('dl', null, blocos));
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
