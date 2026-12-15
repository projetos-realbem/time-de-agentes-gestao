#!/usr/bin/env python3
"""Leitor do docs/backlog.md para a cópia central do painel Time de agentes (fase 1).

Uso:
  ler_backlog.py CAMINHO_DO_BACKLOG --saida COPIA.json --dono NOME [--dono OUTRO ...]

O que faz:
  - lê as seções "## N. Grupo" com tabelas e a seção "## Próximos passos" no formato
    que o agente Product Owner mantém (a mesma leitura do tools/gerar_backlog.py);
  - classifica cada item como "normal" ou "seguranca" pela regra decidida em
    15/12/2026 (grupo de segurança/LGPD/riscos a vigiar, ou palavra da lista em
    qualquer campo de texto do item; na dúvida, é segurança) ou pela coluna "Título neutro";
  - de item de segurança NÃO leva descrição, origem, referência, texto da situação nem
    motivo da prioridade; o título vira o título neutro (se houver e passar na regra
    objetiva) ou "Item de segurança"; "Depende de" fica só com os papéis; o prazo fica
    só com as datas;
  - passo que cita item de segurança (ou tem palavra da lista) vai sem texto;
  - troca o nome de quem decide (--dono, obrigatório) por "usuário", com o sobrenome;
  - critério do topo que fala de segurança não vai;
  - RECUSA o arquivo inteiro se algo não bater e sai com código 1.

Saída no terminal (vai para o log do GitHub Actions): só o total de itens e de passos,
ou a regra violada e o número da linha (sem dizer quantos itens são de segurança). Nunca o conteúdo de um item (condição N3 do parecer de Segurança).
O JSON é gravado só no arquivo indicado em --saida.
"""
import argparse
import hashlib
import json
import re
import sys

VERSAO_LEITOR = '1.0.0'
FORMATO = 1

# --- Regra de segurança (decidida em 15/12/2026), mais os termos de falha da lista negra
# do título neutro. A mesma regra existe no banco (time_agentes._tem_palavra_seg e
# time_agentes._e_seguranca); mudar nos dois lugares.
OCULTO_GRUPO = re.compile(r'seguran|lgpd|privacidade|riscos? a vigiar', re.I)
PALAVRAS_SEG = re.compile(r'seguran|lgpd|privacidade|vazamento|vaza|permiss|acesso|senha|segredo|chave|token|'
                          r'rls|policy|regra de acesso|mfa|autenticador|2fa|login|sess[ãa]o|owasp|ataque|'
                          r'injection|xss|cors|jwt|exclus[ãa]o de dados|dados pessoais|e-mail de terceiros|'
                          r'inje[çc]|sql|csrf|ssrf|vulnerab|bypass|brecha|falha|explor', re.I)

# --- Título neutro (N3.3): área ampla e verbo genérico, sem tipo de falha, campo, rota... ---
TITULO_GENERICO = 'Item de segurança'
TITULO_NEUTRO = re.compile(r'^Segurança: [A-Za-zÀ-ÖØ-öø-ÿ ,-]{3,48}$')
LISTA_NEGRA_TITULO = re.compile(
    r'inje[çc]|injection|xss|csrf|ssrf|sql|senha|token|chave|segredo|bypass|contorn|upload|rls|policy|'
    r'pol[íi]tica|jwt|cors|rota|endpoint|par[âa]metro|campo|tabela|fun[çc][ãa]o|function|api|header|'
    r'cabe[çc]alho|cookie|sess[ãa]o|vulnerab|explor|falha|brecha|vaza|exp[õo]e|valida|bucket|storage|'
    r'admin|service|anon|login|mfa|2fa|autenticador', re.I)

# --- Dado que não pode sair (e-mail, chave) ---
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}')
# só os domínios reservados para exemplo pela RFC 2606
EMAIL_EXEMPLO = re.compile(r'@([A-Za-z0-9-]+\.)*(example\.(com|org|net)|[A-Za-z0-9-]+\.(example|test|invalid|localhost))$', re.I)
CHAVE = re.compile(r'sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|'
                   r'github_pat_|sk-[A-Za-z0-9]{20,}|sk_(live|test)_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|'
                   r'xox[abprs]-|AIza[0-9A-Za-z_-]{30,}')
LONGO = re.compile(r'[A-Za-z0-9+/_-]{40,}')

COLUNAS = {'ID', 'Item', 'Risco', 'Origem', 'Depende de', 'O que fazer', 'Prior.', 'Prazo', 'Situação',
           'Dava baixa em', 'Concluído em', 'Referência', 'Título neutro'}
ID_ITEM = re.compile(r'^[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}$')
ID_CITADO = re.compile(r'(?<![A-Za-z0-9-])[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}(?![0-9])')
DATA = re.compile(r'[0-9]{2}/[0-9]{2}/[0-9]{4}')
PAPEIS = ['usuário', 'Arquiteto', 'Dev Backend', 'Dev Frontend', 'QA', 'Segurança e LGPD', 'Product Owner',
          'UX/UI', 'DevOps', 'go-to-market', 'Cientista de dados', 'terceiros']

LIMITES = dict(grupo=150, titulo=500, descricao=6000, origem=1000, depende_de=1000, prioridade_motivo=1500,
               prazo=500, situacao_texto=6000, concluido_em=200, referencia=4000, passo=3000, criterio=600)


class Recusa(Exception):
    """Regra violada + número da linha. Nunca carrega o conteúdo."""

    def __init__(self, regra, linha=None):
        super().__init__(regra)
        self.regra, self.linha = regra, linha

    def texto(self):
        return 'recusado: %s%s' % (self.regra, '' if self.linha is None else ' (linha %d)' % self.linha)


def sem_nome(t, donos):
    for nome in donos:
        # primeiro nome mais o que vier colado com inicial maiúscula (sobrenomes,
        # "da Silva"): --dono "Fulano" ou "Fulano Beltrano" trocam "Fulano Beltrano" inteiro
        n = re.escape(nome.split()[0]) + r'(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+)*'
        for a, b in [(r'\bAguardando o %s\b', 'Aguardando o usuário'), (r'\bAguardando %s\b', 'Aguardando o usuário'),
                     (r'\bdo %s\b', 'do usuário'), (r'\bao %s\b', 'ao usuário'), (r'\bpelo %s\b', 'pelo usuário'),
                     (r'\bpara o %s\b', 'para o usuário'), (r'\bO %s\b', 'O usuário'), (r'\bo %s\b', 'o usuário'),
                     (r'\b%s\b(?=\s+[a-zçãéíóú])', 'O usuário'), (r'\b%s\b', 'usuário')]:
            t = re.sub(a % n, b, t)
    return t


def sensivel(t):
    if not t:
        return False
    for m in EMAIL.finditer(t):
        if not EMAIL_EXEMPLO.search(m.group(0)):
            return True
    if CHAVE.search(t):
        return True
    for m in LONGO.finditer(t):
        s = m.group(0)
        # parece chave: mistura maiúscula, minúscula e dígito sem separador
        if re.search(r'[A-Z]', s) and re.search(r'[a-z]', s) and re.search(r'[0-9]', s):
            return True
    return False


def e_seguranca(grupo, *textos):
    """Grupo de segurança, ou palavra da lista em qualquer campo de texto do item."""
    return bool(OCULTO_GRUPO.search(grupo or '') or PALAVRAS_SEG.search(' '.join(t or '' for t in textos)))


def titulo_neutro_ok(t):
    return t == TITULO_GENERICO or bool(TITULO_NEUTRO.match(t or '') and not LISTA_NEGRA_TITULO.search(t[len('Segurança: '):]))


def papeis(t):
    if not t:
        return None
    achados = [p for p in PAPEIS if re.search(r'(?<![A-Za-z])' + re.escape(p) + r'(?![A-Za-z])', t, re.I)]
    return ', '.join(achados) or None


def prazo_reduzido(t):
    if not t:
        return None
    d = DATA.findall(t)
    if d:
        return d[0] if len(d) == 1 else d[0] + ' a ' + d[-1]
    return 'com prazo'


def situacao_codigo(s):
    s = s.replace('*', '').strip().lower()
    for prefixo, cod in [('concluído', 'concluido'), ('vigiar', 'vigiar'), ('em andamento', 'andamento'),
                         ('aguardando', 'aguardando'), ('aberto', 'aberto')]:
        if s.startswith(prefixo):
            return cod
    return None


def vazio(t):
    t = (t or '').strip()
    return None if t in ('', '—', '–', '-') else t


def ler(texto, donos=()):
    linhas = texto.split('\n')
    itens, passos_brutos, criterios = [], [], []
    grupo, secao, cols, atualizado = None, None, None, None
    ids = {}
    for n, l in enumerate(linhas, 1):
        if atualizado is None:
            m = re.search(r'[Aa]tualizado em (\d{2}/\d{2}/\d{4})', l)
            if m:
                atualizado = m.group(1)
        m = re.match(r'^\s+- \*\*(\d)\*\* = (.*?)[;.]?$', l)
        if m and not grupo:
            criterios.append((int(m.group(1)), m.group(2), n))
        m = re.match(r'^## (.*)', l)
        if m:
            secao = m.group(1)
            mg = re.match(r'^(\d+)\. (.*)', secao)
            grupo = re.sub(r'\s*\(.*\)$', '', mg.group(2)).strip() if mg else None
            cols = None
            continue
        if secao and secao.startswith('Próximos passos'):
            m = re.match(r'^(\d+)\. (.*)', l)
            if m:
                passos_brutos.append((int(m.group(1)), m.group(2), n))
            continue
        if not grupo or not l.startswith('|'):
            continue
        c = [x.strip() for x in l.strip().strip('|').split('|')]
        if c[0] == 'ID':
            desconhecidas = [x for x in c if x not in COLUNAS]
            if desconhecidas or len(set(c)) != len(c):
                raise Recusa('coluna_desconhecida', n)
            cols = c
            continue
        if set(c[0]) <= set('-:') or not cols:
            continue
        if len(c) != len(cols):
            raise Recusa('numero_de_colunas', n)
        # segredo no arquivo é erro, mesmo em campo que seria descartado
        if any(sensivel(x) for x in c):
            raise Recusa('dado_sensivel', n)
        r = dict(zip(cols, c))
        iid = r['ID'].replace('*', '').strip()
        if not ID_ITEM.match(iid):
            raise Recusa('id_invalido', n)
        if iid in ids:
            raise Recusa('id_repetido', n)
        ids[iid] = n
        bruto = r.get('Item') or r.get('Risco') or ''
        mt = re.match(r'^\*\*(.+?)\*\*\s*(.*)$', bruto)
        if mt:
            titulo, descricao = mt.group(1).rstrip('.:'), mt.group(2)
        else:
            # sem negrito (comum em "Concluídos"): título = primeira frase; o resto é a descrição
            partes = re.split(r'(?<=[.:]) ', bruto, maxsplit=1)
            titulo, descricao = partes[0].rstrip('.:'), (partes[1] if len(partes) > 1 else '')
            if len(titulo) > 300:
                titulo, descricao = titulo[:297].rstrip() + '...', bruto
        mp = re.match(r'^(\d)\s*(?:\((.*)\))?', r.get('Prior.', ''))
        if r.get('Prior.', '').strip() and not mp:
            raise Recusa('prioridade_invalida', n)
        prioridade = int(mp.group(1)) if mp else None
        if prioridade is not None and not 1 <= prioridade <= 3:
            raise Recusa('prioridade_invalida', n)
        if 'Concluído em' in r:
            sit_texto = None
            situacao = 'concluido'
            concluido_em = vazio(r['Concluído em'])
            origem = vazio(r.get('Dava baixa em'))
            referencia = vazio(r.get('Referência'))
            dep = None
        else:
            sit_texto = vazio(r.get('Situação'))
            situacao = situacao_codigo(sit_texto or '')
            if situacao is None:
                raise Recusa('situacao_fora_da_lista', n)
            concluido_em, referencia = None, None
            origem = vazio(r.get('Origem'))
            dep = vazio(r.get('Depende de') or r.get('O que fazer'))
        neutro = vazio(r.get('Título neutro'))
        seg = bool(neutro) or e_seguranca(grupo, titulo, descricao, origem, sit_texto, mp.group(2) if mp else None,
                                          dep, referencia, r.get('Prazo'), concluido_em)
        item = dict(id=iid, grupo=grupo, titulo=titulo, descricao=vazio(descricao), origem=origem, depende_de=dep,
                    prioridade=prioridade, prioridade_motivo=vazio(mp.group(2)) if mp else None,
                    prazo=vazio(r.get('Prazo')), situacao_texto=sit_texto, situacao=situacao,
                    concluido_em=concluido_em, referencia=referencia, classe='seguranca' if seg else 'normal')
        if seg:
            if neutro is not None and not titulo_neutro_ok(neutro):
                raise Recusa('titulo_neutro_invalido', n)
            item.update(titulo=neutro or TITULO_GENERICO, descricao=None, origem=None, referencia=None,
                        situacao_texto=None, prioridade_motivo=None,
                        concluido_em=(DATA.findall(concluido_em or '') or [None])[0],
                        depende_de=papeis(sem_nome(dep or '', donos)), prazo=prazo_reduzido(vazio(r.get('Prazo'))))
        for k in ('grupo', 'titulo', 'descricao', 'origem', 'depende_de', 'prioridade_motivo', 'prazo', 'situacao_texto', 'referencia'):
            if item[k] is not None:
                item[k] = sem_nome(item[k], donos)
        for k, v in item.items():
            if isinstance(v, str):
                if k in LIMITES and len(v) > LIMITES[k]:
                    raise Recusa('texto_longo', n)
                if sensivel(v):
                    raise Recusa('dado_sensivel', n)
        item['_linha'] = n
        itens.append(item)

    seguros = {i['id'] for i in itens if i['classe'] == 'seguranca'}
    passos = []
    for ordem, (num, texto_passo, n) in enumerate(passos_brutos, 1):
        if sensivel(texto_passo):
            raise Recusa('dado_sensivel', n)
        citados = ID_CITADO.findall(texto_passo)
        cit_seg = [x for x in citados if x in seguros]
        seg = bool(cit_seg) or bool(PALAVRAS_SEG.search(texto_passo))
        if seg:
            passos.append(dict(ordem=ordem, texto=None, classe='seguranca', item_ref=(cit_seg or citados or [None])[0]))
            continue
        t = sem_nome(texto_passo, donos)
        if len(t) > LIMITES['passo']:
            raise Recusa('texto_longo', n)
        if sensivel(t):
            raise Recusa('dado_sensivel', n)
        passos.append(dict(ordem=ordem, texto=t, classe='normal', item_ref=citados[0] if citados else None))

    crit = []
    for nivel, texto_c, n in criterios:
        if PALAVRAS_SEG.search(texto_c):
            continue  # critério deve ser genérico; o que fala de segurança não vai
        t = sem_nome(texto_c, donos)
        if len(t) > LIMITES['criterio'] or sensivel(t):
            raise Recusa('texto_longo' if len(t) > LIMITES['criterio'] else 'dado_sensivel', n)
        crit.append(dict(nivel=nivel, texto=t))

    if not itens:
        raise Recusa('sem_itens')
    for i in itens:
        del i['_linha']
    return dict(formato=FORMATO, versao_leitor=VERSAO_LEITOR, atualizado_em=atualizado, criterios=crit,
                itens=itens, passos=passos)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Leitor do backlog para a cópia central (Time de agentes).')
    ap.add_argument('caminho')
    ap.add_argument('--saida', required=True)
    ap.add_argument('--dono', action='append', default=[], help='nome a trocar por "usuário" (pode repetir)')
    ap.add_argument('--commit', default='', help='commit de origem (vai no corpo, para a função conferir com o token)')
    a = ap.parse_args(argv)
    donos = [d for d in a.dono if d.strip()]
    try:
        if not donos:
            raise Recusa('dono_nao_informado')
        with open(a.caminho, 'rb') as f:
            bruto = f.read()
        try:
            texto = bruto.decode('utf-8')
        except UnicodeDecodeError:
            raise Recusa('arquivo_nao_utf8')
        copia = ler(texto.replace('\r\n', '\n'), donos)
    except Recusa as e:
        print(e.texto(), file=sys.stderr)
        return 1
    except OSError:
        print('recusado: arquivo_ilegivel', file=sys.stderr)
        return 1
    except Exception:  # sem traceback: ele poderia mostrar trecho do arquivo no log
        print('recusado: erro_interno', file=sys.stderr)
        return 1
    copia['resumo'] = hashlib.sha256(bruto).hexdigest()
    if a.commit:
        copia['commit'] = a.commit
    with open(a.saida, 'w', encoding='utf-8') as f:
        json.dump(copia, f, ensure_ascii=False, separators=(',', ':'))
    print('ok: %d itens, %d passos' % (len(copia['itens']), len(copia['passos'])))
    return 0


if __name__ == '__main__':
    sys.exit(main())
