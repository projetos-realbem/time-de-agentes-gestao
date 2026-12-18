-- =====================================================================
-- Catálogo dos agentes do time: a fonte única (ADR 0001; contrato 2.3).
-- Mudança só por PR. Depois do merge, o dono aplica este arquivo inteiro no
-- SQL Editor do Supabase (papel postgres). Pode ser aplicado quantas vezes
-- for preciso: a tabela fica sempre igual a esta lista. Passo a passo:
-- time_agentes/LEIAME.md, "Catálogo de agentes".
--
-- Nome: até 24 caracteres, sem palavra com mais de 14. Linha de apoio: até 30 caracteres.
-- Mais que isso aparece cortado com "…" na TV. (O banco aceita até 40 e 60.)
-- Dono: a ÁREA responsável (até 40 caracteres), nunca o nome de uma pessoa
-- (o arquivo fica no repositório e no histórico do Git).
-- Ciclo: "piloto", "aprovado" ou "aposentado". Versão: a do agente no plugin, como 1.2.3.
--
-- Regras (o banco recusa a lista inteira se alguma falhar):
--   * cada item tem exatamente: codigo, nome, apoio, fator, ciclo, dono, versao;
--   * codigo: minúsculas sem acento, números e hífen; começa por letra; sem
--     hífen no começo, no fim ou dobrado; 2 a 40 caracteres; sem repetir;
--   * nome, apoio e dono: sem espaço nas pontas, sem dois espaços seguidos,
--     sem quebra de linha, sem caractere invisível ou de direção de texto;
--   * fator: número maior que 0 e até 1000, com até 2 casas, ou null (sem
--     estimativa até o Cientista de dados definir); dono e versao: ou null;
--   * a ordem da lista é a ordem do fluxo nas telas;
--   * agente que já está no banco não pode sair da lista: para tirá-lo das
--     telas, use "ciclo": "aposentado" (o histórico continua nos totais).
-- =====================================================================
select time_agentes._catalogo_gravar($$[
  {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 22,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises", "fator": null,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "go-to-market", "nome": "Go-to-market", "apoio": "Cliente, preço e funil", "fator": 115,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "arquiteto", "nome": "Arquiteto", "apoio": "Propõe opções e registra ADRs", "fator": 63,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "ux-ui", "nome": "UX/UI", "apoio": "Desenha as telas e o visual", "fator": 80,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-backend", "nome": "Dev Backend/DBA", "apoio": "Banco, regras de acesso, testes", "fator": 36,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-frontend", "nome": "Dev Frontend", "apoio": "Constrói as telas", "fator": 52,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "qa-revisor", "nome": "QA", "apoio": "Confere contra os requisitos", "fator": 31,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "seguranca-lgpd", "nome": "Segurança/LGPD", "apoio": "Revisa riscos e dados pessoais", "fator": 60,
   "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "devops", "nome": "DevOps", "apoio": "Esteira: verifica o PR e publica", "fator": 75,
   "ciclo": "aprovado", "dono": null, "versao": null}
]$$::jsonb);
