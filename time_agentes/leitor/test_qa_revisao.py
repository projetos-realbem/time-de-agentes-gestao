"""Casos da revisão do QA (15/12/2026) que os testes do leitor não cobriam.

Rodar na raiz do repositório:  python3 -m unittest discover -s time_agentes/leitor -v
Os casos marcados [DEFEITO] falham enquanto o defeito existir. Dados fictícios.
"""
import unittest

import ler_backlog as lb
from test_ler_backlog import linha, rodar


def item(copia, iid):
    return next(i for i in copia['itens'] if i['id'] == iid)


class Reclassificacao(unittest.TestCase):
    """"Na dúvida, é segurança" (proposta 6.3; parecer N3.4)."""

    def test_defeito_palavras_de_falha_fora_da_lista(self):
        # [DEFEITO] a lista negra do título neutro conhece estas palavras; a regra que classifica, não
        for n, titulo in enumerate(['Corrigir injeção de SQL no filtro', 'Tratar CSRF no formulário',
                                    'Fechar vulnerabilidade no envio de arquivos', 'Corrigir bypass da tela de pagamento'], 1):
            with self.subTest(titulo=titulo):
                cod, _, _, c = rodar(linha('| QA-%03d | **%s.** Detalhe ZZQA. | Conversa | Dev Backend | 1 | | Aberto |'
                                           % (n, titulo)))
                self.assertEqual(cod, 0)
                self.assertEqual(item(c, 'QA-%03d' % n)['classe'], 'seguranca')

    def test_defeito_palavra_de_seguranca_na_situacao(self):
        # [DEFEITO] a classificação olha título, descrição e origem; a situação em texto vai inteira
        cod, _, _, c = rodar(linha('| QA-010 | **Ajustar a tela.** Nada. | Conversa | Dev Backend | 2 | | '
                                   'Aguardando: falha deixa ver a senha de outra pessoa ZZSIT |'))
        self.assertEqual(cod, 0)
        i = item(c, 'QA-010')
        self.assertTrue(i['classe'] == 'seguranca' and i['situacao_texto'] is None, i)


class NomeDoDono(unittest.TestCase):

    def test_sobrenome_do_dono_nao_sobra(self):
        # --dono com o primeiro nome: o sobrenome que vem junto não pode ficar no texto
        cod, _, _, c = rodar(linha('| QA-020 | **Rever o fluxo.** Pedido do Fulano Beltrano. | Conversa | Dev Backend | 2 | | Aberto |'))
        self.assertEqual(cod, 0)
        self.assertNotIn('Beltrano', item(c, 'QA-020')['descricao'])

    def test_sem_dono_informado_recusa(self):
        # variável TA_DONO_DO_BACKLOG esquecida: --dono "" não pode passar calado
        import contextlib, io, os, tempfile
        with tempfile.TemporaryDirectory() as d:
            md, js = os.path.join(d, 'b.md'), os.path.join(d, 'c.json')
            with open(md, 'w', encoding='utf-8') as f:
                f.write(linha('| QA-030 | **Rever.** Pedido do Fulano. | Conversa | Dev Backend | 2 | | Aberto |'))
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                cod = lb.main([md, '--saida', js, '--dono', ''])
        self.assertEqual(cod, 1)


if __name__ == '__main__':
    unittest.main()
