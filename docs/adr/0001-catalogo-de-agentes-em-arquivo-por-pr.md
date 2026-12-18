# ADR 0001: catálogo de agentes em um arquivo, mudado por PR

- **Status:** Aceito (decisão do dono). Desenho revisado pela Segurança/LGPD em 18/12/2026 (aprovado com ressalvas, já incorporadas abaixo). A implementação ainda passa pelo QA e pela Segurança.
- **Data:** 18/12/2026
- **Documentos:** `docs/design/monitor-horas/arquitetura-catalogo.md` (opções), `docs/design/monitor-horas/proposta.md` e `mockup.html` (tela aprovada), `docs/design/monitor-horas/contrato.md` (contrato técnico, versão 2), `docs/design/monitor-horas/parecer-seguranca.md`.

## Contexto

Novos agentes vão ser criados no plugin e precisam aparecer no monitor e na gestão. Hoje a lista dos dez agentes está repetida em quatro lugares (`docs/app.js`, `docs/monitor.js`, a função `ta-aviso` e o banco), e a execução de um agente fora da lista é recusada e se perde. A faixa "Últimos 30 dias" do monitor (mockup aprovado, Opção A) precisa da estimativa de horas pronta, então o fator de cada papel tem de estar no banco.

## Opções consideradas

- **A. Tabela no banco com tela de cadastro na Administração.** Agente novo sem PR; mais trabalho (tela, mockup, revisão).
- **B. Arquivo no repositório, mudado por PR.** Tudo versionado e revisado; nenhum texto digitado em tela vai para a página pública; exige um passo manual no banco.
- **C. Descoberta automática, sem cadastro.** Descartada: publicaria na TV um texto escolhido por quem tem a chave de envio.

## Decisão

**Do dono:** opção B. A lista de agentes é um arquivo do repositório, mudado por PR. Não haverá tela de cadastro de agentes.

**Detalhamento técnico (Arquiteto):**

1. **Fonte única:** o arquivo `time_agentes/catalogo_agentes.sql`. Ele traz a lista completa, na ordem do fluxo, com código, nome, linha de apoio, fator e os campos de governança (item 9): ciclo de vida, dono e versão.
2. **Como o banco recebe:** o arquivo é uma única chamada à função interna `time_agentes._catalogo_gravar(lista)`, que grava a tabela `time_agentes.agentes`. O dono aplica o arquivo no SQL Editor, como já faz com as migrations. Pode ser aplicado quantas vezes for preciso; o resultado é sempre "a tabela igual ao arquivo".
3. **As páginas não têm mais lista.** O monitor recebe o catálogo ativo (sem fator) na `vitrine()`. A gestão recebe o catálogo completo (com fator) nas funções da Atividade. As listas `AGENTES` de `app.js` e `monitor.js` saem.
4. **A função `ta-aviso` não tem mais lista.** Confere só o formato do código (ADR 0002).
5. **Textos do catálogo (parecer, O3):** nome com até 40 caracteres e linha de apoio com até 60, contados em caracteres. O banco recusa espaço nas pontas, espaço duplo, caracteres de controle, caracteres invisíveis e de direção de texto. Motivo: o nome que aparece na TV tem de ser o mesmo que o revisor leu no PR.
6. **Orientação de tamanho (mockups v4, aprovados pelo dono):** o arquivo traz no topo o comentário "Nome: até 24 caracteres, sem palavra com mais de 14. Linha de apoio: até 30 caracteres." Acima disso, a TV corta com "…". É orientação, não regra: os limites do banco continuam 40 e 60, e a gestão mostra o texto inteiro.
7. **Registro de cada aplicação (parecer, R3):** `_catalogo_gravar` grava, numa tabela fechada, a data e um resumo (SHA-256) da lista aplicada. Serve para conferir se o que está no banco é o que foi aprovado no PR e para explicar um salto nos números.
8. **`_catalogo_gravar` não tem privilégio elevado** (sem `security definer`, parecer R2): só roda no SQL Editor.
9. **Catálogo como registro de governança (decisão do dono em 18/12/2026: incluir já nesta entrega).** Cada agente passa a ter, no arquivo e na tabela:
   - **dono:** a **área** responsável (texto de até 40 caracteres, mesmas regras de texto do nome), não uma pessoa. A área não muda quando alguém troca de função, e nome de pessoa seria dado pessoal guardado no repositório e no histórico do Git. O banco não distingue área de nome: quem garante é a revisão do PR, e a regra fica escrita no topo do arquivo. Pode ficar vazio.
   - **versão:** a versão do agente no plugin, no formato `1.2.3`. Pode ficar vazia.
   - **ciclo de vida:** `piloto`, `aprovado` ou `aposentado`, na mesma coluna de situação. `aposentado` substitui o antigo "inativo" (mesmo comportamento: sai das telas, o histórico fica, as execuções continuam aceitas). `piloto` e `aprovado` são os dois "ativos". `pendente` continua à parte: é o banco que põe, quando chega execução de código desconhecido (ADR 0002), e não pode ser escrito no arquivo. No arquivo, o campo `ciclo` substitui o `ativo: true/false`.
   - **Vitrine pública:** dono, versão e ciclo **nunca** saem. O piloto aparece no monitor igual ao aprovado, sem marca (ele está em uso, e esconder jogaria as execuções dele em "fora do catálogo"). O aposentado sai do monitor.
   - **Gestão:** a resposta da Atividade traz dono, versão e ciclo para uso futuro. Nenhuma tela mostra esses campos nesta entrega; mostrar exige mockup aprovado antes.
   - Os dez agentes de hoje entram como `aprovado`, com dono e versão vazios, até o dono do painel informar.
10. **Não foi adotado um `docs/agentes.js` lido pelas duas páginas** (a forma como a opção B estava descrita na proposta). Motivos: seriam duas cópias (o arquivo das páginas e a tabela do banco, que precisa do fator); a política de conteúdo das duas páginas teria de mudar; e a página publicaria sozinha no merge, antes de o banco ser atualizado à mão.

## Consequências

- Agente novo: um PR que acrescenta uma linha no arquivo, e o dono aplica o arquivo no SQL Editor. O cartão e o nome aparecem nas duas telas na leitura seguinte (até 30 segundos). Não precisa publicar página nem função.
- Os números públicos de 30 dias e a ordem de uso **não** mudam na hora da aplicação: entram na próxima foto (ADR 0003). Até lá, o agente novo fica no fim da ordem de uso.
- Antes de aplicar o arquivo para um código que estava pendente, conferir no alerta da gestão a data e a quantidade de execuções dele. Se não baterem com o lançamento do agente, descartar o pendente primeiro (ADR 0002).
- Enquanto o arquivo não é aplicado, as execuções do agente novo ficam guardadas como pendentes e a gestão avisa (ADR 0002). Esse aviso também serve de lembrete de que falta aplicar o arquivo.
- Uma cópia só em uso (a tabela). O histórico de mudanças é o histórico do Git.
- A política de conteúdo (CSP) e os Trusted Types das duas páginas não mudam.
- O monitor passa a depender do banco para desenhar os nomes dos cartões. Sem leitura boa ele já não mostra dado nenhum hoje.
- Nome e linha de apoio passam a vir do banco para uma página pública: o banco limita tamanho e caracteres, e as páginas continuam escrevendo tudo como texto puro.
- O histórico de quem é dono, de qual versão está registrada e de quando um agente passou de piloto a aprovado ou foi aposentado é o histórico do Git, mais o registro de cada aplicação no banco.
- O campo dono só é confiável como "área" enquanto a revisão do PR cuidar disso. Se um nome de pessoa entrar, tirá-lo do histórico do Git é trabalhoso.
- Tirar um agente é marcar `"ciclo": "aposentado"` no arquivo. Apagar a linha de um agente já gravado faz a aplicação falhar, de propósito, para o histórico não ficar sem nome.
- Custo mensal: zero.
