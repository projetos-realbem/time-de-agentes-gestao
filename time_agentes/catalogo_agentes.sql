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
--   * cada item tem exatamente: codigo, nome, apoio, fator, familia, ciclo, dono, versao;
--   * codigo: minúsculas sem acento, números e hífen; começa por letra; sem
--     hífen no começo, no fim ou dobrado; 2 a 40 caracteres; sem repetir;
--   * nome, apoio e dono: sem espaço nas pontas, sem dois espaços seguidos,
--     sem quebra de linha, sem caractere invisível ou de direção de texto;
--   * fator: número maior que 0 e até 1000, com até 2 casas, ou null;
--   * familia (o "Tipo de entrega" da tela): "documento", "codigo" ou "misto",
--     exatamente assim (minúsculas, sem acento), ou null;
--   * fator e familia vêm os dois preenchidos ou os dois null;
--   * um fator por família: todos os agentes da mesma família têm o mesmo
--     fator, aposentados incluídos;
--   * dono e versao: ou null;
--   * a ordem da lista é a ordem do fluxo nas telas;
--   * agente que já está no banco não pode sair da lista: para tirá-lo das
--     telas, use "ciclo": "aposentado" (o histórico continua nos totais).
--
-- Fator (horas de squad humana = duração das execuções concluídas × fator):
-- um por família de entrega (ADR 0005, docs/adr/0005-fator-por-familia-de-entrega.md).
-- Serve só para ordem de grandeza, não para avaliar pessoas.
--   * documento = 60
--   * codigo    = 40
--   * misto     = 50
-- Mudar o valor de uma família: trocar o fator de TODOS os agentes dela neste
-- arquivo, no mesmo PR (o banco recusa a lista se faltar um), e o texto fixo
-- de "Como calculamos" (docs/app.js), que traz esses três números escritos.
-- Agente novo entra no catálogo já com "familia" e o "fator" dela; quem
-- classifica a família no cadastro é o Cientista de dados, e a descrição do PR
-- diz a família e quem classificou, pelo PAPEL (por exemplo "Cientista de
-- dados"), nunca pelo nome de uma pessoa (fica no histórico do Git).
-- Fator e família só mudam por este arquivo, nunca por update direto na
-- tabela (a trava acima só vale ao aplicar o arquivo; conferência: bloco 12a
-- de time_agentes/conferir_labdame.sql). Fator e família null em agente cadastrado
-- são exceção: só para agente incluído antes de a família ser classificada;
-- ele fica fora da estimativa (ADR 0004) e o banco não aplica valor padrão.
-- Agente não cadastrado (código fora do catálogo) continua sem fator e fora
-- da estimativa.
-- =====================================================================
select time_agentes._catalogo_gravar($$[
  {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 60,
   "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises", "fator": 50,
   "familia": "misto", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "go-to-market", "nome": "Go-to-market", "apoio": "Cliente, preço e funil", "fator": 60,
   "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "arquiteto", "nome": "Arquiteto", "apoio": "Propõe opções e registra ADRs", "fator": 60,
   "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "ux-ui", "nome": "UX/UI", "apoio": "Desenha as telas e o visual", "fator": 60,
   "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-backend", "nome": "Dev Backend/DBA", "apoio": "Banco, regras de acesso, testes", "fator": 40,
   "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-frontend", "nome": "Dev Frontend", "apoio": "Constrói as telas", "fator": 40,
   "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "qa-revisor", "nome": "QA", "apoio": "Confere contra os requisitos", "fator": 50,
   "familia": "misto", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "seguranca-lgpd", "nome": "Segurança/LGPD", "apoio": "Revisa riscos e dados pessoais", "fator": 60,
   "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "devops", "nome": "DevOps", "apoio": "Esteira: verifica o PR e publica", "fator": 40,
   "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null}
]$$::jsonb);
