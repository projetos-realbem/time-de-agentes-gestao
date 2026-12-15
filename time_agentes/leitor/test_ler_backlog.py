"""Testes do leitor do backlog (condições N3 e C5 do parecer de Segurança).

Rodar na raiz do repositório:  python3 -m unittest discover -s time_agentes/leitor -v
Usa o backlog fictício de supabase/tests/time_agentes/backlog_ficticio.md.
"""
import contextlib
import io
import json
import os
import re
import tempfile
import unittest

import ler_backlog as lb

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FICTICIO = os.path.join(RAIZ, 'supabase', 'tests', 'time_agentes', 'backlog_ficticio.md')
# marcas de detalhe que NUNCA podem sair (estão em itens e passos de segurança)
MARCAS_SEG = re.compile(r'ZZ(MARCA|ORIGEM|MOTIVO|PRAZO|SITUACAO|PASSO|FAZER|REF)')
TABELA = '## 1. Grupo\n\n| ID | Item | Origem | Depende de | Prior. | Prazo | Situação |\n|---|---|---|---|---|---|---|\n'


def rodar(texto, *extra):
    """Roda o main() como a automação roda. Devolve (código, saída, erro, json ou None)."""
    with tempfile.TemporaryDirectory() as d:
        md, js = os.path.join(d, 'backlog.md'), os.path.join(d, 'copia.json')
        with open(md, 'w', encoding='utf-8') as f:
            f.write(texto)
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            cod = lb.main([md, '--saida', js, '--dono', 'Fulano'] + list(extra))
        dados = None
        if os.path.exists(js):
            with open(js, encoding='utf-8') as f:
                dados = json.load(f)
        return cod, out.getvalue(), err.getvalue(), dados


def linha(conteudo):
    return TABELA + conteudo + '\n'


class TestFicticio(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(FICTICIO, encoding='utf-8') as f:
            cls.texto = f.read()
        cls.cod, cls.out, cls.err, cls.copia = rodar(cls.texto, '--commit', 'a' * 40)

    def test_aceita(self):
        self.assertEqual(self.cod, 0)
        self.assertEqual(len(self.copia['itens']), 9)
        self.assertEqual(self.copia['commit'], 'a' * 40)
        self.assertRegex(self.copia['resumo'], r'^[0-9a-f]{64}$')

    def test_classificacao(self):
        seg = sorted(i['id'] for i in self.copia['itens'] if i['classe'] == 'seguranca')
        # grupo de segurança, título neutro, palavra no detalhe, riscos a vigiar, palavra no concluído
        self.assertEqual(seg, ['BL-010', 'BL-020', 'BL-022', 'BL-030', 'BL-041'])

    def test_item_de_seguranca_sem_detalhe(self):
        for i in self.copia['itens']:
            if i['classe'] == 'seguranca':
                for campo in ('descricao', 'origem', 'referencia', 'situacao_texto', 'prioridade_motivo'):
                    self.assertIsNone(i[campo], (i['id'], campo))
                self.assertTrue(lb.titulo_neutro_ok(i['titulo']), i['id'])

    def test_nenhuma_marca_de_seguranca_na_copia(self):
        self.assertIsNone(MARCAS_SEG.search(json.dumps(self.copia, ensure_ascii=False)))
        self.assertIn('ZZNORMAL1', json.dumps(self.copia, ensure_ascii=False))  # a busca enxerga

    def test_passos_de_seguranca_sem_texto(self):
        p = {x['ordem']: x for x in self.copia['passos']}
        self.assertEqual(p[1]['classe'], 'normal')
        self.assertEqual((p[2]['classe'], p[2]['texto'], p[2]['item_ref']), ('seguranca', None, 'BL-010'))
        self.assertEqual((p[3]['classe'], p[3]['texto']), ('seguranca', None))

    def test_saida_do_terminal_so_com_numeros(self):
        self.assertEqual(self.err, '')
        self.assertRegex(self.out.strip(), r'^ok: \d+ itens, \d+ passos$')  # sem contar os de segurança

    def test_nome_do_dono_trocado(self):
        self.assertNotIn('Fulano', json.dumps(self.copia, ensure_ascii=False))
        b002 = [i for i in self.copia['itens'] if i['id'] == 'BL-002'][0]
        self.assertEqual(b002['situacao_texto'], 'Aguardando o usuário')

    def test_prazo_e_papeis_reduzidos(self):
        b010 = [i for i in self.copia['itens'] if i['id'] == 'BL-010'][0]
        self.assertEqual((b010['prazo'], b010['depende_de']), ('31/01/2027', 'usuário, Dev Backend'))

    def test_mesmo_arquivo_mesmo_resumo(self):
        self.assertEqual(rodar(self.texto)[3]['resumo'], self.copia['resumo'])


class TestRecusas(unittest.TestCase):
    def recusa(self, texto, regra, segredo):
        cod, out, err, dados = rodar(texto)
        self.assertEqual(cod, 1)
        self.assertIsNone(dados, 'não grava a cópia quando recusa')
        self.assertRegex(err.strip(), r'^recusado: %s( \(linha \d+\))?$' % regra)
        self.assertNotIn(segredo, out + err, 'a recusa não mostra o conteúdo')
        return err

    def test_email(self):
        err = self.recusa(linha('| BL-001 | **Falar com a cliente.** pessoa.real@empresa.com.br | X | Y | 1 | | Aberto |'),
                          'dado_sensivel', 'pessoa.real')
        self.assertIn('linha 5', err)

    def test_email_de_exemplo_passa(self):
        # só os domínios reservados da RFC 2606
        self.assertEqual(rodar(linha('| BL-001 | **Formato.** a@example.com b@x.test c@y.invalid d@z.example '
                                     'e@w.localhost | X | Y | 1 | | Aberto |'))[0], 0)

    def test_email_tld_e_exemplo_br_recusados(self):
        self.recusa(linha('| BL-001 | **Formato.** algo@dominio.tld | X | Y | 1 | | Aberto |'), 'dado_sensivel', 'dominio')
        self.recusa(linha('| BL-001 | **Formato.** algo@exemplo.com.br | X | Y | 1 | | Aberto |'), 'dado_sensivel', 'exemplo')

    def test_erro_inesperado_sem_traceback(self):
        import unittest.mock as um
        with um.patch.object(lb, 'ler', side_effect=ValueError('conteúdo ZZSEGREDO')):
            cod, out, err, dados = rodar(linha('| BL-001 | **A.** | X | Y | 1 | | Aberto |'))
        self.assertEqual((cod, dados, err.strip()), (1, None, 'recusado: erro_interno'))
        self.assertNotIn('ZZSEGREDO', out + err)

    def test_palavra_so_em_outro_campo(self):
        casos = ['| BL-001 | **A.** | X | Y | 1 (risco de injeção) | | Aberto |',
                 '| BL-001 | **A.** | X | Y; Segurança e LGPD | 1 | | Aberto |',
                 '| BL-001 | **A.** | X | Y | 1 | antes da auditoria OWASP | Aberto |',
                 '| BL-001 | **A.** | X | Y | 1 | | Aberto: a falha continua |']
        for c in casos:
            with self.subTest(c=c):
                cod, _, _, d = rodar(linha(c))
                self.assertEqual((cod, d['itens'][0]['classe']), (0, 'seguranca'))

    def test_criterio_de_seguranca_nao_vai(self):
        t = '- **Prioridade.**\n  - **1** = reduz risco de segurança;\n  - **2** = comercial.\n\n' + linha('| BL-001 | **A.** | X | Y | 1 | | Aberto |')
        cod, _, _, d = rodar(t)
        self.assertEqual((cod, [c['texto'] for c in d['criterios']]), (0, ['comercial']))

    def test_chave(self):
        self.recusa(linha('| BL-001 | **Configurar.** usar sb_secret_AbCdEf123456 | X | Y | 1 | | Aberto |'),
                    'dado_sensivel', 'sb_secret_')

    def test_chave_em_item_de_seguranca_tambem(self):
        # o detalhe seria descartado, mas um segredo no arquivo é sinal de erro: recusa
        self.recusa(linha('| BL-001 | **Senha do banco.** eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0 | X | Y | 1 | | Aberto |'),
                    'dado_sensivel', 'eyJhbGci')

    def test_coluna_desconhecida(self):
        self.recusa('## 1. G\n\n| ID | Item | Segredo |\n|---|---|---|\n| BL-001 | **A.** | x |\n', 'coluna_desconhecida', 'Segredo')

    def test_id_repetido(self):
        self.recusa(linha('| BL-001 | **A.** | X | Y | 1 | | Aberto |\n| BL-001 | **B.** | X | Y | 1 | | Aberto |'),
                    'id_repetido', '**B.**')

    def test_situacao_fora_da_lista(self):
        self.recusa(linha('| BL-001 | **A.** | X | Y | 1 | | Quem sabe ZZSIT |'), 'situacao_fora_da_lista', 'ZZSIT')

    def test_numero_de_colunas(self):
        self.recusa(linha('| BL-001 | **A.** | X | Y | 1 | Aberto |'), 'numero_de_colunas', '**A.**')

    def test_titulo_neutro_que_cita_a_falha(self):
        t = ('## 1. G\n\n| ID | Item | Origem | Depende de | Prior. | Prazo | Situação | Título neutro |\n'
             '|---|---|---|---|---|---|---|---|\n'
             '| BL-001 | **A.** | X | Y | 1 | | Aberto | Segurança: corrigir XSS no campo nome |\n')
        self.recusa(t, 'titulo_neutro_invalido', 'XSS')

    def test_sem_itens(self):
        self.recusa('# Backlog\n\nNada.\n', 'sem_itens', 'Nada')


class TestRegras(unittest.TestCase):
    def test_titulo_neutro(self):
        ok = ['Item de segurança', 'Segurança: ajuste no módulo de anexos', 'Segurança: revisão de acesso']
        nao = ['Segurança: corrigir XSS', 'Segurança: senha fraca', 'Segurança: upload sem validação',
               'Segurança: policy da tabela', 'Segurança: rota /api/x', 'Segurança: ajuste_no_codigo',
               'Ajuste no módulo de anexos', 'Segurança: ' + 'a' * 49, 'Segurança: token', 'Segurança: bypass do login']
        for t in ok:
            self.assertTrue(lb.titulo_neutro_ok(t), t)
        for t in nao:
            self.assertFalse(lb.titulo_neutro_ok(t), t)

    def test_regra_de_seguranca(self):
        self.assertTrue(lb.e_seguranca('Riscos a vigiar', 'Qualquer', '', ''))
        self.assertTrue(lb.e_seguranca('Construção', 'Tela', 'depois do login', ''))
        self.assertTrue(lb.e_seguranca('Construção', 'Tela', '', 'parecer de LGPD'))
        self.assertFalse(lb.e_seguranca('Construção', 'Relatório mensal', 'Descrição', 'Conversa'))

    def test_papeis(self):
        self.assertEqual(lb.papeis('usuário aprovar; Dev Backend e QA (parecer XYZ)'), 'usuário, Dev Backend, QA')
        self.assertIsNone(lb.papeis('ninguém conhecido'))

    def test_prazo(self):
        self.assertEqual(lb.prazo_reduzido('14 a 20/12/2026 (semana 1)'), '20/12/2026')
        self.assertEqual(lb.prazo_reduzido('de 01/01/2027 a 31/01/2027'), '01/01/2027 a 31/01/2027')
        self.assertEqual(lb.prazo_reduzido('antes do primeiro encerramento'), 'com prazo')


if __name__ == '__main__':
    unittest.main()
