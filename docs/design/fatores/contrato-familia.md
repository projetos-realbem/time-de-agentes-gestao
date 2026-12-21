# Contrato técnico: campo `familia` no catálogo de agentes (adendo ao contrato v2)

Arquiteto, 21/12/2026, versão 1. Para o Dev Backend, o Dev Frontend, o QA, a Segurança/LGPD e o DevOps.

Decisão que este contrato cumpre: `docs/adr/0005-fator-por-familia-de-entrega.md` (itens 5 a 11). Tela: `docs/design/fatores/mockup-como-calculamos.html`, aprovada pelo dono em 21/12/2026, com os textos como estão.

**Por que um adendo, e não uma edição do `docs/design/monitor-horas/contrato.md`:** o contrato v2 é o registro da entrega da migration `f`, que já foi publicada. Ele descreve aquela foto (os fatores antigos, "exatamente sete campos", a ordem de publicação daquela entrega). Reescrever trechos dele misturaria duas entregas e apagaria o que valia quando a `f` foi feita. Este adendo traz só o que muda. **Onde este documento e o contrato v2 disserem coisas diferentes, vale este.** Tudo o que não está aqui continua como no contrato v2. O contrato v2 ganhou uma nota no topo apontando para cá.

Este documento descreve formas e regras, não código. Onde aparece SQL ou JSON, é exemplo de formato.

## 0. Resumo do que muda

| Peça | Antes | Depois |
|---|---|---|
| Item do arquivo do catálogo | sete campos | **oito**: entra `familia` |
| Tabela `time_agentes.agentes` | sem a coluna | coluna `familia` e a regra "fator e família juntos" |
| `_catalogo_gravar` | confere sete campos | confere oito, a regra "juntos" e "um fator por família" (2.3) |
| Catálogo da gestão (`atividade_resumo.catalogo` e `atividade_execucoes.catalogo`) | sem a família | com `familia` |
| Vitrine pública e TV | sem fator | **sem mudança**: continuam sem fator e não recebem a família |
| Janela "Como calculamos" (gestão) | duas colunas, texto antigo | textos do mockup, coluna "Tipo de entrega", linha de agente não cadastrado |
| `ta-aviso`, `monitor.js`, política de conteúdo (CSP), funções da API | | **sem mudança**. Nenhuma função nova, nenhum serviço novo. Custo mensal: zero |

Nome na tela: **"Tipo de entrega"**. Nome no arquivo, no banco, na resposta e no código: **`familia`** (sem acento).

## 1. O campo

| | |
|---|---|
| Nome | `familia` |
| Tipo | texto |
| Valores | `documento`, `codigo`, `misto`. Exatamente assim: minúsculas, sem acento, sem espaço. `Documento`, `código` e `""` são recusados |
| Aceita `null`? | Sim, **só junto com `fator` `null`** (regra abaixo) |

**Regra "fator e família juntos":** em cada agente, `fator` e `familia` vêm **os dois preenchidos ou os dois `null`**. Um sem o outro é recusado.

- Os dois preenchidos: o caso normal de todo agente do catálogo (piloto, aprovado ou aposentado).
- Os dois `null`: a exceção do ADR 0005, item 7. Agente pendente (não cadastrado), sempre; e agente cadastrado antes de o Cientista de dados classificar a família. Fica fora da estimativa e as telas avisam.
- Por que juntos: um fator sem família deixaria "—" na coluna "Tipo de entrega" de um papel que tem fator, e uma família sem fator não serve para nada. São os dois erros bobos de digitação que a regra barra.

## 2. Banco: migration nova `g` (Dev Backend)

Arquivo novo **`supabase/migrations/20261215g_time_agentes_familia.sql`**, aplicável por cima de `a` a `f`. Não editar a `f`. O nome precisa conter `time_agentes`, porque o `rodar.sh` dos testes aplica `supabase/migrations/*time_agentes*.sql` em ordem alfabética.

Mesmo padrão das anteriores: uma transação só (`begin` ... `commit`), `search_path` vazio nas funções, `select time_agentes._fechar();` no fim e as liberações repetidas (regra do `time_agentes/LEIAME.md`, "Regra para migrations futuras"). **Reaplicável:** rodar duas vezes, ou rodar depois de o arquivo novo já ter sido aplicado, não muda nada.

### 2.1 Tabela `time_agentes.agentes`

1. Coluna nova `familia`, texto, vazia por padrão, com a regra: vazia ou um dos três valores.
2. **Preenchimento dos dez agentes de hoje, pelo código, só onde o `fator` não está vazio:**

   | Família | Códigos |
   |---|---|
   | `documento` | `product-owner`, `go-to-market`, `arquiteto`, `ux-ui`, `seguranca-lgpd` |
   | `codigo` | `dev-backend`, `dev-frontend`, `devops` |
   | `misto` | `qa-revisor`, `cientista-de-dados` |

   "Só onde o fator não está vazio" importa em produção: lá o Cientista de dados ainda está sem fator (o arquivo com 60, 40 e 50 ainda não foi aplicado). Ele fica com os dois vazios depois da migration e ganha `50` e `misto` quando o arquivo for aplicado.
3. **A migration não mexe em nenhum fator.** Os números vêm do arquivo, que é a fonte única (ADR 0001). Entre a migration e o arquivo, os agentes ficam com a família nova e o fator que tinham.
4. Regra nova da tabela, depois do preenchimento (nome sugerido: `agentes_fator_familia`): `fator` vazio se e somente se `familia` vazia. Como o pendente já tem `fator` vazio por regra, ele fica com `familia` vazia sem precisar mexer na regra `agentes_situacao_coerente`.
5. Se existir em produção algum agente cadastrado fora dos dez, com fator, a regra do passo 4 falha e a migration inteira é desfeita. A conferência de antes (2.5) mostra isso.

### 2.2 `_catalogo_gravar`: oito campos

Continua interna, **sem `security definer`**, sem permissão para `anon`, `authenticated` e `service_role`, só no SQL Editor. Mesma assinatura e mesma resposta (`{"itens": n, "resumo": "..."}`).

- Lista fechada de campos de cada item, todos obrigatórios: `codigo`, `nome`, `apoio`, `fator`, `familia`, `ciclo`, `dono`, `versao`. Item sem `familia`, ou com campo desconhecido, faz a aplicação falhar, como hoje.
- `familia`: texto JSON com um dos três valores, ou `null` JSON. Número, booleano, lista, texto vazio ou outro texto: falha.
- Regra "fator e família juntos" (seção 1): falha se um vier `null` e o outro não. Mensagem sugerida: `catalogo_agentes: item N (codigo): "fator" e "familia" vêm os dois preenchidos ou os dois null`.
- Grava `familia` como veio, na inclusão e na atualização. Pendente que entra na lista ganha a família junto com o resto.
- **Falha sem gravar nada**, como em todas as outras recusas. Todo o resto de `_catalogo_gravar` (contrato v2, 2.3) fica igual: registro em `catalogo_aplicacoes`, não mexe na foto, agente registrado não pode sair da lista.

Exemplo de formato de um item:

```json
{"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos",
 "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null}
```

### 2.3 O banco confere fator × família? Recomendação: "um fator por família", conferido na aplicação

**Status: recomendação do Arquiteto, decidido pelo dono em 21/12/2026: opção B** (ADR 0005, item 8). As seções 1, 2.1 e 2.2 não dependem dessa resposta.

| Opção | Como funciona | A favor | Contra |
|---|---|---|---|
| A. Sem conferência | O banco aceita qualquer fator com qualquer família | Mais simples; qualquer exceção futura é só um PR | O erro bobo passa: trocar 60 por 70 em quatro dos cinco papéis de documento e esquecer um. Só a revisão do PR pega, e hoje nenhum teste roda sozinho no PR |
| **B. Um fator por família (recomendada)** | Ao aplicar a lista, o banco recusa se dois agentes da mesma família tiverem fatores diferentes | Pega o erro bobo. **Os números 60, 40 e 50 não ficam no banco**: mudar o valor de uma família continua sendo só um PR no arquivo | Um papel com fator próprio, diferente do da família, exige uma migration que mude a regra. O ADR 0005 já pede ADR novo para esse caso |
| C. Tabela família → fator no banco | O banco guarda 60, 40 e 50 e exige (ou calcula) o fator pela família | Trava mais forte | Mudar um número vira migration; o arquivo deixa de ser a fonte única dos fatores; mais código para uma estimativa de ordem de grandeza |

Regra da opção B, só em `_catalogo_gravar` (não é regra de tabela, porque compara linhas entre si):

- considera todos os itens da lista com `familia` preenchida, **inclusive os aposentados** (o histórico deles continua na soma);
- falha, sem gravar nada, se alguma família aparecer com mais de um valor de `fator`. Mensagem sugerida: `catalogo_agentes: família "documento" com fatores diferentes (60, 70): todos os agentes da mesma família têm o mesmo fator (ADR 0005)`;
- duas famílias com o mesmo fator: permitido;
- família sem nenhum agente na lista: permitido.

Se o dono preferir a opção A: sai esta regra e saem os testes marcados com **(B)** na seção 6. Nada mais muda.

### 2.4 Catálogo da gestão: `_catalogo_gestao()` ganha `familia`

- `time_agentes._catalogo_gestao()` passa a devolver, em cada item, a chave **`familia`**: `"documento"`, `"codigo"`, `"misto"` ou `null`. As outras chaves ficam iguais (`codigo`, `nome`, `apoio`, `fator`, `ativo`, `ciclo`, `dono`, `versao`).
- Por ser a mesma função, a família chega nos dois lugares que já levam o fator, com a mesma forma:
  - **`atividade_resumo(...).catalogo`**: é desta resposta que a tabela de "Como calculamos" é montada;
  - **`atividade_execucoes(...).catalogo`**, na primeira página (sem cursor).
- Mesma porta de sempre: só gestor da ferramenta e administrador do painel, com login. A resposta é igual para os dois. Nenhuma função nova na API, nenhuma liberação nova.
- `estimativa`, `estimativa_seg`, `pendentes` e `agentes`: **sem mudança**. A conta não usa a família.

### 2.5 O que a migration `g` não toca

- **A vitrine.** A migration `g` não recria `vitrine()`, `_vitrine_catalogo()`, `_vitrine_atividade()`, `_vitrine_ordem()`, `_foto_periodo()`, `_foto_ordem()` nem `_foto_avancar()`. Cada item do `catalogo` da vitrine continua com **exatamente** `codigo`, `nome` e `apoio`. A página pública e a TV **não recebem a família**, como já não recebem o fator (RNF-06). A foto não guarda a família.
- `_codigo_valido`: não é redefinida (o teste da `ta-aviso` lê o texto da expressão na migration `f`).
- `receber_aviso`, `_pendente_descartar`, `_pendentes`, `meus_projetos`, a função `ta-aviso`.

### 2.6 Conferência antes e depois (`time_agentes/conferir_labdame.sql`)

- **Bloco novo 11, "antes da migration g"**, só leitura:
  - 11a: agentes cadastrados (situação diferente de `pendente`) cujo código não é um dos dez. Esperado: **0 linhas**. Se vier alguma, parar: a migration precisa incluir a família desse agente;
  - 11b: a coluna `familia` existe em `time_agentes.agentes`? Esperado: **não**. Se já existir, a migration já foi aplicada;
  - 11c: a tabela `time_agentes.agentes` existe (migration `f` aplicada). Esperado: **sim**.
- **Bloco 10b** (catálogo): a consulta ganha a coluna `familia`.

### 2.7 Arquivo do catálogo (`time_agentes/catalogo_agentes.sql`)

- Cada um dos dez itens ganha `"familia"`, conforme a tabela de 2.1, ao lado do `fator` que já está no arquivo (60, 40, 50).
- O cabeçalho muda: a regra passa a ser "cada item tem exatamente: codigo, nome, apoio, fator, familia, ciclo, dono, versao"; entram os três valores de `familia`, a regra "fator e família juntos" e "um fator por família" (decidido pelo dono em 21/12/2026); **sai** a frase "A família não é um campo do banco: fica só neste cabeçalho" e a lista de códigos por família (agora está em cada item). Fica a tabela dos três valores com o fator de cada um e a remissão ao ADR 0005.

### 2.8 Compatibilidade e ordem

A migration vai **antes** do arquivo. As duas ordens erradas falham sem gravar nada:

| Situação | O que acontece |
|---|---|
| Arquivo novo (oito campos) no banco sem a migration `g` | `_catalogo_gravar` antiga recusa: "os campos têm de ser exatamente..." (sete). Nada gravado |
| Arquivo antigo (sete campos) no banco com a migration `g` | `_catalogo_gravar` nova recusa pelo mesmo motivo (oito). Nada gravado |
| Migration `g` aplicada, arquivo ainda não | Banco coerente: nove agentes com família e fator antigo, Cientista de dados sem os dois. Gestão antiga funciona e ignora a chave `familia` |
| Página nova no banco sem a migration `g` | A resposta vem sem `familia`: a coluna "Tipo de entrega" mostra "—" em todas as linhas (seção 4). Não é tela de erro |

Por isso migration e arquivo vão no **mesmo PR**, e a partir da `g` não existe mais arquivo de sete campos válido.

## 3. Vitrine pública e TV: confirmação

Nenhuma mudança de forma, de função ou de página. `docs/monitor.js`, `docs/monitor.html` e `docs/monitor.css` não são tocados. O rodapé da TV ("Squad humana: estimativa, duração × fator de cada papel.") fica como está.

O que muda **no número** da TV: a estimativa de 30 dias passa a usar os fatores novos quando a foto avançar depois da aplicação do arquivo (ADR 0003; ADR 0005, Consequências). Isso vem da troca dos fatores, não da família.

## 4. Gestão: janela "Como calculamos" (Dev Frontend)

Textos exatos: tabela "Textos exatos" do mockup. Este contrato diz de que dado cada parte sai. Tudo continua escrito como texto (`textContent`), sem `innerHTML`.

### 4.1 Leitura do catálogo

- `lerCatalogo` passa a guardar `familia` em cada agente: o valor recebido, se for exatamente `documento`, `codigo` ou `misto`; qualquer outra coisa (ausente, `null`, outro texto, outro tipo) vira `null`.
- Rótulos, fixos na página: `documento` → "Documento"; `codigo` → "Código"; `misto` → "Misto". `null` → "—", com o texto "sem tipo" para leitor de tela.
- **A página não deduz o tipo pelo valor do fator**, nem o fator pelo tipo.
- A família aparece **só** na coluna "Tipo de entrega" desta janela. Em nenhum outro lugar da página, nem em `title`, `aria-label` ou atributo. `ciclo`, `dono` e `versao` continuam sem aparecer em lugar nenhum.

### 4.2 Linhas da tabela, nesta ordem

1. **Agentes do `catalogo`**, todos, na ordem em que vêm (como hoje):

   | Caso | Papel | Tipo de entrega | Fator |
   |---|---|---|---|
   | com fator | nome | rótulo da `familia` ("—" se vier `null`) | "× {fator}" |
   | sem fator (exceção) | nome | "—" (leitor de tela: "sem tipo"), **mesmo que venha família** | "Sem fator: fora da soma" |

2. **Agentes não cadastrados**: os códigos de `estimativa.sem_fator` (da mesma resposta `atividade_resumo` que está na tela) **que não estão no `catalogo`**, na ordem em que o banco manda (já é alfabética entre os pendentes). No máximo 5.

   | Papel | Tipo de entrega | Fator |
   |---|---|---|
   | o código, em fonte mono, e embaixo "⚠ Ainda não cadastrado" (⚠ só visual, `aria-hidden`) | "—" (leitor de tela: "sem tipo") | "Sem fator: fora da soma" |

   - A lista é a mesma que já alimenta o texto "Não inclui …, sem fator." do cartão. Por isso a linha aparece exatamente quando o cartão avisa: pendente que **não teve execução concluída com duração no período** não aparece na tabela (nem no cartão). Não há dado novo do servidor para isso.
   - A janela usa o resumo que está na tela na hora em que abre. Não recarrega sozinha enquanto aberta.

### 4.3 Frase embaixo da tabela

| Situação | Frase |
|---|---|
| Há pelo menos uma linha de agente não cadastrado | "Agente ainda não cadastrado fica sem fator e fora da soma. Quando for cadastrado, recebe o fator do seu tipo de entrega." |
| Não há, mas há papel do catálogo sem fator | "Papel sem fator fica fora da soma." |
| Nenhuma linha sem fator | sem frase |

### 4.4 Parágrafos

Os quatro parágrafos do mockup, texto fixo no `app.js`. **O parágrafo 3 traz "documento × 60, misto × 50, código × 40" escrito**, como o dono aprovou; não é montado a partir do catálogo. Consequência: se um PR mudar o valor de uma família no arquivo, o mesmo PR muda esse texto. O teste de banco de 6.1 falha quando os valores do arquivo mudam e a mensagem dele manda conferir o texto.

Botão, título, foco ao abrir, Esc e o texto do cartão: sem mudança.

## 5. Quem faz o quê

Um PR só, como na entrega anterior.

| Quem | Arquivo | O que |
|---|---|---|
| Dev Backend | `supabase/migrations/20261215g_time_agentes_familia.sql` (novo) | seção 2 |
| Dev Backend | `time_agentes/catalogo_agentes.sql` | 2.7 |
| Dev Backend | `time_agentes/conferir_labdame.sql` | 2.6 |
| Dev Backend | `supabase/tests/time_agentes/` | 6.1 |
| Dev Backend | `time_agentes/LEIAME.md` | lista e tabela das migrations (entra a `g`); seção "Catálogo de agentes": o campo `familia`, "os oito são obrigatórios", as regras novas, o passo de incluir agente (a família vai no item, não mais no cabeçalho); descrição do `catalogo` da gestão |
| Dev Frontend | `docs/app.js`, `docs/app.css` | seção 4 (as classes novas do mockup: marca "Ainda não cadastrado" na tabela e a frase de baixo) |
| Dev Frontend | `testes-tela/` | 6.2 |
| Dev Frontend | `README.md` | onde descreve os fatores e "Como calculamos" |
| Product Owner | `docs/design/monitor-horas/requisitos.md` | D9, MON-04, CA-19, CA-90, **RNF-06** (a família entra na lista do que a página pública não recebe) e **CA-89** (a família é mostrada na gestão, só em "Como calculamos") |
| QA e Segurança/LGPD | | revisão antes de produção. Ponto de atenção da Segurança: a família não sai na vitrine (2.5 e 6.1) |

O Dev Frontend não mexe em `supabase/` nem em `time_agentes/`. O Dev Backend não mexe em `docs/*.js`, `docs/*.css` nem em `testes-tela/`.

## 6. Testes que precisam existir

### 6.1 Banco (`supabase/tests/time_agentes/`)

Ajustes no que já existe:

- todas as chamadas de `_catalogo_gravar` com item (em `10_portas_fechadas.sql`, `97_catalogo.sql` e `98_qa_catalogo.sql`) passam a ter os oito campos;
- a cópia da lista do arquivo, em `97_catalogo.sql`, ganha `familia`;
- `rodar.sh` não muda (já aplica todas as migrations `*time_agentes*` e depois o arquivo); conferir que a `g` entra depois da `f`.

Casos novos (sugestão: dentro de `97_catalogo.sql`):

1. **Depois das migrations e do arquivo:** os dez agentes têm a família da tabela de 2.1 e os fatores 60, 40 e 50; aplicar o arquivo de novo não muda nada.
2. **Valores de cada família no arquivo:** documento = 60, código = 40, misto = 50. Mensagem de falha: "os fatores por família mudaram: atualizar o parágrafo 3 de 'Como calculamos' (`docs/app.js`) e o ADR 0005".
3. **Estado entre a migration e o arquivo** (o de produção): com os fatores antigos e o Cientista de dados sem fator, aplicar só a parte de dados da `g` deixa nove agentes com família e o Cientista de dados com `fator` e `familia` vazios, sem erro. Reaplicar a migration não muda nada. (Se o `rodar.sh` não permitir parar entre a migration e o arquivo, simular com `update` direto antes de repetir o preenchimento.)
4. **`_catalogo_gravar` falha sem gravar** com: item sem a chave `familia`; `familia` com valor fora da lista (`"outro"`, `"Documento"`, `"código"` com acento, `""`); `familia` número ou booleano; `fator` preenchido com `familia` `null`; `fator` `null` com `familia` preenchida. Em cada caso, a tabela `agentes` e `catalogo_aplicacoes` ficam iguais.
5. **`_catalogo_gravar` aceita:** `fator` e `familia` os dois `null` (o agente entra em `estimativa.sem_fator` quando tem execução concluída); cada um dos três valores.
6. **(B)** falha sem gravar com dois agentes da mesma família e fatores diferentes, inclusive quando um deles é aposentado; aceita trocar o fator de **todos** os agentes de uma família de uma vez (por exemplo documento de 60 para 70); aceita duas famílias com o mesmo fator.
7. **Regra da tabela**, com `insert` e `update` diretos: recusa `familia` fora da lista; recusa `fator` sem `familia` e `familia` sem `fator`; recusa pendente com `familia`.
8. **Pendente que entra na lista** ganha a família e mantém as execuções. Início de código novo continua criando pendente com `familia` vazia.
9. **Gestão recebe:** cada item de `atividade_resumo.catalogo` e do `catalogo` da primeira página de `atividade_execucoes` tem a chave `familia`, com o valor da tabela; `null` para o agente sem fator; aposentado mantém a dele. Resposta igual para gestor e para administrador.
10. **A vitrine não recebe (RNF-06):** cada item de `catalogo` da `vitrine()` tem **exatamente** as chaves `codigo`, `nome` e `apoio` (teste que já existe e tem de continuar passando); e `vitrine()::text` não contém o texto `familia`, com a atividade ligada e desligada, depois de avançar a foto. A linha de `vitrine_foto` também não contém `familia`. **Atenção ao escrever o teste:** o valor `codigo` da família é igual ao nome da chave `codigo` da vitrine, então **não** dá para procurar a palavra `codigo` no texto; a prova é pelas chaves exatas e pela ausência de `familia`. Não procurar também `documento` e `misto` como palavras soltas: uma linha de apoio futura pode contê-las.
11. **A conta não mudou:** para os mesmos dados, `estimativa.segundos` e `estimativa_seg` dão duração `ok` × fator, com os fatores do arquivo; trocar só a `familia` de um agente (mantendo a regra) não muda nenhum número.
12. `10_portas_fechadas.sql` continua passando: `_catalogo_gravar` sem `security definer` e sem permissão para os papéis da API; nenhuma função nova aberta; `vitrine()` continua `stable`.

### 6.2 Tela (`testes-tela/`)

- `simulador.js`: os itens de `catalogo` de `atividade_resumo` e de `atividade_execucoes` ganham `familia`.
- `atividade.spec.js` e `qa-atividade.spec.js` (hoje conferem o texto antigo e as linhas "Papel = × fator"; os dois mudam):
  1. os quatro parágrafos com o texto exato do mockup; a frase "calibrado pela mediana das estimativas manuais do painel antigo" não existe mais na página;
  2. cabeçalhos "Papel", "Tipo de entrega", "Fator"; legenda para leitor de tela "Tipo de entrega e fator de cada papel";
  3. uma linha por agente do `catalogo`, na ordem, com o rótulo certo para cada um dos três valores e "× {fator}";
  4. **a página não deduz:** agente com `fator` 60 e `familia` `codigo` nos dados simulados aparece como "Código" e "× 60";
  5. `familia` ausente, `null` ou com valor desconhecido: "—" com "sem tipo" para leitor de tela, sem erro de carga (é o caso da página nova com o banco antigo);
  6. papel do catálogo sem fator: nome, "—", "Sem fator: fora da soma", e a frase "Papel sem fator fica fora da soma.";
  7. agente não cadastrado em `estimativa.sem_fator`: linha no fim, código em fonte mono, "⚠ Ainda não cadastrado" com o ⚠ fora da leitura de tela, "—", "Sem fator: fora da soma", e a frase "Agente ainda não cadastrado fica sem fator e fora da soma. Quando for cadastrado, recebe o fator do seu tipo de entrega."; com os dois casos juntos, vale esta frase;
  8. sem nenhuma linha sem fator: não há frase embaixo da tabela;
  9. pendente que não está em `estimativa.sem_fator` não ganha linha;
  10. código pendente com sinais de HTML aparece como texto;
  11. 375 px de largura: a janela não tem rolagem lateral; com 5 pendentes (15 linhas) ela rola por dentro;
  12. foco em "Fechar" ao abrir; Esc fecha e o foco volta ao botão "Como calculamos" (já existe; tem de continuar passando);
  13. valores inconfundíveis de `dono`, `versao` e `ciclo` continuam sem aparecer em lugar nenhum; o rótulo da família aparece só dentro da janela.
- `monitor.spec.js`: nenhuma mudança. Tem de continuar passando.

## 7. Ordem de publicação (para o dono)

Mesmo desenho do `docs/design/monitor-horas/roteiro-publicacao.md`: o banco vai antes das páginas, e os passos 1 a 4 usam os arquivos **do ramo do PR**, antes do merge. Ninguém além do dono roda estes passos. Conferido pelo DevOps contra os arquivos finais em 21/12/2026.

- **Ponto de partida:** a migration `f` já está em produção (consulta 11c conferida pelo dono em 21/12/2026). Esta entrega começa pela `g`.
- **Nenhuma função a publicar:** `supabase/functions` não mudou neste ramo. Não há `supabase functions deploy` nesta entrega.
- **Ramo do PR** (para ter os arquivos no computador):
  ```bash
  git fetch origin
  git switch claude/fator-papel-configuracao-8ebc18
  git pull
  ```

| Passo | O que fazer | Como verificar | Como voltar atrás |
|---|---|---|---|
| 0 | Conferir a cópia de segurança do banco em *Database › Backups* (como no roteiro anterior) | cópia de hoje ou de ontem | — |
| 1 | No SQL Editor, rodar o **bloco 11** de `time_agentes/conferir_labdame.sql` ("Antes da migration g"), uma consulta de cada vez | **11a**: 0 linhas (se vier alguma, PARAR e chamar o Dev Backend: a `g` falharia). **11b**: `familia_existe` = `false` (se der `true`, a `g` já foi aplicada: pular para o passo 3). **11c**: `catalogo_existe` = `true` (já conferido em 21/12/2026) | só leitura |
| 2 | Copiar `supabase/migrations/20261215g_time_agentes_familia.sql` inteiro para o SQL Editor e rodar uma vez | "Success", sem erro. **11b** de novo: agora `true`. **10b**: nove agentes com `familia` preenchida, Cientista de dados com `fator` e `familia` vazios, fatores ainda os antigos | Com erro, nada foi gravado: copiar a mensagem e chamar o Dev Backend. Depois de aplicada, não precisa ser desfeita: as páginas antigas funcionam com ela |
| 3 | Copiar `time_agentes/catalogo_agentes.sql` inteiro para o SQL Editor e rodar uma vez | resposta `{"itens": 10, "resumo": "..."}`; anotar o resumo. **10a**: o mesmo resumo. **10b**: os dez agentes com `familia`; fator 60 em `documento`, 40 em `codigo`, 50 em `misto` | Com erro, nada foi gravado (copiar a mensagem e chamar o Dev Backend). **Atenção: é neste passo que o número da estimativa muda** — na gestão na hora (ao recarregar); na TV e na vitrine, quando a foto avançar (o **10d** mostra o corte da foto atual) |
| 4 | Rodar o **bloco 12** de `time_agentes/conferir_labdame.sql` ("Depois da migration g"): consulta **12a**, "famílias com mais de um fator" | 0 linhas | só leitura. Se vier linha, reaplicar o arquivo do passo 3 e rodar o 12a de novo |
| 5 | **Por último:** comentar no PR que os passos 1 a 4 foram feitos, com a data e o resumo do passo 3, e fazer o merge **à mão** | *Actions*: `pages-build-deployment` verde. Na gestão (recarregada), aba Fluxo, "Como calculamos": texto novo e as três colunas | Botão **Revert** no PR. As páginas antigas funcionam com o banco novo |

Os blocos 10a/10b e 12a dependem da coluna `familia`: antes da `g`, o 10b só roda tirando `familia` da consulta, e o 12a dá erro (esperado; não rodar).

**Se a ordem for trocada:**

| O que aconteceu | Efeito | O que fazer |
|---|---|---|
| Arquivo antes da migration | A aplicação falha ("os campos têm de ser exatamente..."). Nada gravado | Fazer o passo 2 e repetir os passos 3 e 4 |
| Migration sem o arquivo | Nada visível; os fatores continuam os antigos | Fazer os passos 3 e 4 |
| Merge antes do banco | "Como calculamos" mostra o texto novo, "—" na coluna "Tipo de entrega" e os fatores antigos na tabela, diferentes dos 60, 50 e 40 do parágrafo. Sem tela de erro | Fazer os passos 1 a 4 |

**O que não tem volta simples depois da migration `g`:** o arquivo de sete campos deixa de ser aceito (um PR antigo ainda aberto, com o arquivo no formato antigo, precisa ser atualizado). E, com a trava de 2.3 (decidido pelo dono em 21/12/2026), **voltar aos nove fatores antigos não é possível pelo arquivo** (eles têm valores diferentes dentro da mesma família): exigiria uma migration. Trocar os valores das famílias, ou pôr `fator` e `familia` `null` num agente, continua sendo só um PR no arquivo.

Depois, a cada agente novo: PR que muda só `time_agentes/catalogo_agentes.sql`, já com `familia` e `fator`; o dono aplica o arquivo e roda o 10a e o 12a. Nada a publicar.

## 8. Segurança e privacidade: o que conferir

- **Controle de acesso:** a família chega só pelo `catalogo` da gestão, atrás da porta que já existe (gestor ou administrador, com login e segundo fator). Nenhuma função nova, nenhuma liberação nova.
- **Página pública:** não recebe a família nem o fator. A migration `g` não recria nenhuma função da vitrine; o teste 10 de 6.1 prova.
- **LGPD:** a família descreve um papel de agente, não uma pessoa. Nenhum dado pessoal novo. A estimativa continua por papel, nunca por apelido.
- **Texto na tela:** a página mostra rótulos fixos escolhidos pelo valor (`documento`, `codigo`, `misto`), nunca o texto que veio do banco. Valor desconhecido vira "—".
- **Registro de ações:** cada aplicação do arquivo continua registrada em `catalogo_aplicacoes` (data, quantidade, resumo). A data da aplicação com os fatores novos explica o salto da estimativa.
- **Cópia de segurança:** a do projeto no Supabase, conferida no passo 0. A migration é uma transação só.

## 9. Pontos em aberto

1. **Trava "um fator por família" (2.3):** decidido pelo dono em 21/12/2026: opção B (com a trava).
2. **Requisitos:** RNF-06 e CA-89 precisam do ajuste do Product Owner (seção 5). Enquanto não ajustados, vale o ADR 0005.
3. **Agente cadastrado fora dos dez em produção:** não consegui conferir daqui. O bloco 11a mostra. Pelo arquivo do repositório, não há.
4. **Testes automáticos no PR:** continuam desligados (o `ci-proposta.yml` não foi ativado). Os testes desta entrega rodam na máquina de quem desenvolve e de quem revisa.
