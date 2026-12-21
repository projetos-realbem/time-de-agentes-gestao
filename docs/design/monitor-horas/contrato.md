# Contrato técnico: catálogo de agentes, vitrine com 30 dias e estimativa no banco

Arquiteto, 18/12/2026, **versão 2**. Para o Dev Backend, o Dev Frontend, o QA e a Segurança/LGPD.

Decisões que este contrato cumpre: `docs/adr/0001` a `0004`. Tela: `mockup.html` (seção "Opção A: estados novos"), `mockup-gestao-pendente.html` e `proposta.md` versão 4, aprovados pelo dono em 18/12/2026. Parecer: `parecer-seguranca.md` (aprovado com ressalvas). Opções estudadas: `arquitetura-catalogo.md`.

> **Adendo de 21/12/2026: campo `familia` (ADR 0005).** O catálogo ganhou o campo `familia` (tipo de entrega do papel), com a migration `g`. Mudam, em relação a este contrato: os campos de cada item do arquivo e de `_catalogo_gravar` (2.3: de sete para oito), a tabela `agentes` (2.1), o `catalogo` da gestão (4.1 e 4.2: ganha `familia`), a janela "Como calculamos" (4.1) e os fatores citados como exemplo (agora 60, 40 e 50). A vitrine (seção 3) não muda. Está tudo em `docs/design/fatores/contrato-familia.md`; **onde os dois documentos disserem coisas diferentes, vale o adendo.** O texto abaixo fica como foi escrito em 18/12/2026.

Este documento descreve formas e regras, não código. Onde aparece SQL ou JSON, é exemplo de formato. **Os textos de tela não são repetidos aqui: valem os da `proposta.md` versão 4.** Este contrato diz de que dado cada texto sai.

## 0. O que mudou da versão 1 para a 2

| Origem | Mudança | Onde |
|---|---|---|
| O1, opção (a), escolhida pelo dono | Números públicos de 30 dias e `ordem_30d` vêm de uma **foto** guardada numa tabela de uma linha. Na hora cheia, a foto só avança com pelo menos 3 execuções terminadas **com duração** (`ok`, `falhou`, `interrompido`) desde a anterior (regra mudada em 18/12/2026, ver 2.6) | 2.6, 3.5, 3.6, ADR 0003 |
| O2 | Teste: o código pendente e o inativo não aparecem em nenhum lugar do texto da `vitrine()` | 8 |
| O3 | `nome` e `apoio` sem caracteres invisíveis nem de direção de texto; tamanho em caracteres; sem espaço duplo | 2.1, 2.3 |
| O4 | Uma função só para o formato do código, `_codigo_valido`; teste que amarra a `validar.ts` ao banco | 2.2, 5, 8 |
| R1 | `pendentes` traz a quantidade de execuções de cada código | 4.1 |
| R2 | `_catalogo_gravar` e `_pendente_descartar` sem `security definer`; descarte durante um início não grava metade | 2.3, 2.5 |
| R3 | Registro de cada aplicação do catálogo (data e resumo) | 2.3 |
| R4 | "● N rodando fora da tela" é calculado na página, a partir de `agora`, sem pendentes | 3.8 |
| Mockups v4 | Alerta de pendente na gestão (quem vê o quê), tipo `pendente` em `alertas.limite`, textos de papel sem fator, orientação de 24 e 30 caracteres | 2.3, 4.1, 4.6 |
| Correção de texto | "Sem duração" sai do README e do comentário da vitrine | 7.1 |
| Governança, decisão do dono em 18/12/2026 | O catálogo vira o registro dos agentes: cada um com **dono** (área responsável), **versão** e **ciclo de vida** (piloto, aprovado, aposentado). Dono e versão nunca saem na vitrine. Nenhuma tela nova | 2.1, 2.3, 3.2, 4.1, 7, 8, ADR 0001 |
| Requisitos v2, conflito 1 | O mínimo de 10 passa a contar as **concluídas** (`ok`), uma regra só, com o texto "após 10 concluídas". Regra e texto confirmados pelo dono em 18/12/2026 (ADR 0003) | 3.5 |
| Decisão do dono em 18/12/2026 | Atividade da vitrine ligada já nesta publicação, com o risco B1 do `parecer-seguranca-codigo.md` aceito (ADR 0003) | 7.1 |
| Requisitos v2, pergunta 5 | Agente aposentado que continua mandando execução: aceito e somado, sem alerta nesta entrega | 2.5 |
| Nome do arquivo | A migration passa a se chamar `20261215f_time_agentes_catalogo.sql`, na mesma série de `a` a `e` | 2 |

## 1. Visão geral

| Peça | Hoje | Depois |
|---|---|---|
| Lista de agentes | quatro cópias (`app.js`, `monitor.js`, `ta-aviso`, banco) | um arquivo, `time_agentes/catalogo_agentes.sql`, que grava a tabela `time_agentes.agentes` |
| Monitor (`monitor.js`) | lista própria | lê `catalogo` da `vitrine()` |
| Gestão (`app.js`) | lista própria, com fatores, e faz a conta da estimativa | lê `catalogo` e a estimativa pronta do `atividade_resumo` |
| `ta-aviso` | recusa código fora da lista | confere só o formato do código |
| Banco, no recebimento | recusa código fora da lista | aceita código no formato; fora do catálogo vira pendente |
| Números públicos de 30 dias | não existem | lidos de uma foto guardada no banco (2.6) |
| Política de conteúdo (CSP) e Trusted Types | | **sem mudança**: nenhum arquivo novo nas páginas, nenhum endereço novo |
| Serviços | | **nenhum serviço novo**, pago ou não. Custo mensal: zero |

Não muda: a vitrine continua sem pessoa, sem apelido, sem projeto da execução e sem horário de execução. As páginas continuam escrevendo todo dado do banco como texto (`textContent`), sem `innerHTML`. O monitor continua chamando só a `vitrine()`, que continua só lendo.

## 2. Banco: migration nova `f` (Dev Backend)

Arquivo novo `supabase/migrations/20261215f_time_agentes_catalogo.sql`, aplicável por cima de `a` a `e`. Não editar a `e`.

### 2.1 Tabela `time_agentes.agentes`

Schema fechado, RLS ligada, nenhuma policy, nenhuma permissão para os papéis da API (como as outras).

| Coluna | Tipo | Regra |
|---|---|---|
| `codigo` | texto, chave | `time_agentes._codigo_valido(codigo)` (2.2) |
| `situacao` | texto | `pendente`, `piloto`, `aprovado` ou `aposentado` (ciclo de vida, abaixo) |
| `nome` | texto | 1 a 40 caracteres; regra de texto abaixo; vazio só em pendente |
| `apoio` | texto | 1 a 60 caracteres; regra de texto abaixo; vazio só em pendente |
| `ordem` | inteiro | posição no fluxo (1, 2, 3...), sem repetição; vazio só em pendente |
| `fator` | número com até 2 casas, ou vazio | maior que 0 e até 1000; vazio = sem estimativa |
| `dono` | texto, ou vazio | **área** responsável pelo agente; 1 a 40 caracteres; regra de texto abaixo; vazio = sem dono definido |
| `versao` | texto, ou vazio | versão do agente no plugin, no formato `1.2.3` (o mesmo de `versao_plugin`: `^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$`); vazio = não informada |
| `criado_em` | data e hora | preenchido pelo banco; no pendente, é a hora em que o código apareceu |

Regra da tabela: `pendente` tem `nome`, `apoio`, `ordem`, `fator`, `dono` e `versao` vazios; as outras situações têm `nome`, `apoio` e `ordem` preenchidos.

**Ciclo de vida: uma coluna só, `situacao`.** Os valores `ativo` e `inativo` da versão anterior deste contrato deixam de existir.

| Situação | Quem põe | Aparece no monitor e nos cartões da gestão? | Aceita execução? |
|---|---|---|---|
| `pendente` | o banco, sozinho, quando chega execução de código desconhecido (2.5) | não (só o alerta e o cartão de pendente na gestão) | sim, guardada |
| `piloto` | o arquivo do catálogo | **sim**, igual ao aprovado | sim |
| `aprovado` | o arquivo do catálogo | sim | sim |
| `aposentado` | o arquivo do catálogo | **não**; o histórico continua nos totais | sim (pode haver máquina com plugin antigo) |

- `pendente` fica à parte: não é uma etapa que alguém escolhe, é o estado de "ainda não registrado". Não pode ser escrito no arquivo.
- `aposentado` substitui `inativo`, com o mesmo comportamento.
- **Neste contrato, "ativo" quer dizer `piloto` ou `aprovado`, e "inativo" quer dizer `aposentado`.** Todas as regras abaixo que falam em agente ativo ou inativo valem assim. Sugestão ao Dev Backend: uma função interna `_agente_ativo(situacao)` para não repetir a lista.
- Por que o piloto aparece: ele está em uso, e o monitor existe para mostrar quem está trabalhando. Escondê-lo faria as execuções dele caírem em `outros`, sem cartão. A vitrine **não diz** quem é piloto: não há marca de piloto na TV nesta entrega.
- Qualquer troca entre `piloto`, `aprovado` e `aposentado` é permitida, em qualquer sentido, por PR no arquivo.

**`dono` é área, não pessoa** (por exemplo "Produto", "Tecnologia", "Jurídico"). Motivos: a área não muda quando alguém sai ou troca de função; e o nome de uma pessoa seria dado pessoal guardado num arquivo do repositório e no histórico do Git, de onde não se apaga com facilidade. O banco não consegue distinguir área de nome de pessoa: a regra é de revisão do PR e fica escrita no topo do arquivo. Onde o `dono` aparece: no arquivo do catálogo (repositório), na tabela fechada e na resposta da gestão (só gestores e administradores, com login). Nunca na vitrine.

**Regra de texto de `nome`, `apoio` e `dono` (O3)**, na tabela e em `_catalogo_gravar`, numa função só (sugestão: `time_agentes._texto_catalogo_valido(texto, maximo)`):

- tamanho medido com `char_length` (caracteres, não bytes);
- sem espaço nas pontas e sem dois espaços seguidos;
- recusa caracteres de controle (U+0000 a U+001F, U+007F a U+009F), o que inclui quebra de linha e tabulação;
- recusa caracteres invisíveis e de direção de texto: U+00AD, U+0600 a U+0605, U+061C, U+06DD, U+070F, U+0890, U+0891, U+08E2, U+180E, U+200B a U+200F, U+202A a U+202E, U+2060 a U+2064, U+2066 a U+206F, U+FEFF, U+FFF9 a U+FFFB;
- recusa os separadores U+2028 e U+2029;
- recusa qualquer caractere acima de U+FFFF (os invisíveis que existem lá ficam cobertos de uma vez; nome de papel não precisa deles).

`<`, `>` e `&` **não** são barrados: as páginas escrevem como texto. O Dev Backend pode usar uma regra mais fechada, desde que os dez nomes e linhas de apoio de hoje passem e os testes de 8 também.

A migration `f` grava os dez agentes de hoje, na ordem e com os fatores atuais do `app.js` (Product Owner 22, Cientista de dados sem fator, Go-to-market 115, Arquiteto 63, UX/UI 80, Dev Backend/DBA 36, Dev Frontend 52, QA 31, Segurança/LGPD 60, DevOps 75). Todos entram como `aprovado` (já estão em uso em produção), com `dono` e `versao` vazios até o dono do painel informar (ponto em aberto 6). É a foto do dia; depois dela vale o arquivo do catálogo (2.3).

### 2.2 Formato do código do agente (um só, em todos os lugares)

- Expressão: `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`
- Tamanho: de 2 a 40 caracteres.
- Em palavras: letras minúsculas sem acento, números e hífen; começa por letra; sem hífen no começo, no fim ou dobrado. Sem o prefixo `time-de-produto:` (os dois-pontos não passam).

**No banco, uma função só (O4):** `time_agentes._codigo_valido(text)`, imutável, sem permissão para os papéis da API. Confere **primeiro o tamanho** (`char_length` entre 2 e 40) e só depois a expressão. Nulo devolve falso. É usada em: a regra da coluna `agentes.codigo`, `receber_aviso`, o filtro `p_agente` do `atividade_execucoes` e `_catalogo_gravar`. Nenhum desses pontos repete a expressão.

**Na função `ta-aviso`:** a mesma expressão e o mesmo tamanho em `validar.ts` (seção 5). Um teste compara o texto da expressão dos dois lados (seção 8).

### 2.3 Arquivo do catálogo e funções internas

`time_agentes/catalogo_agentes.sql` é a fonte única. Formato: uma chamada, com a lista completa na ordem do fluxo.

```sql
-- Nome: até 24 caracteres, sem palavra com mais de 14. Linha de apoio: até 30 caracteres.
-- Mais que isso aparece cortado com "…" na TV. (O banco aceita até 40 e 60.)
-- Dono: a ÁREA responsável (até 40 caracteres), nunca o nome de uma pessoa.
-- Ciclo: "piloto", "aprovado" ou "aposentado". Versão: a do agente no plugin, como 1.2.3.
select time_agentes._catalogo_gravar($$[
  {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 22,
   "ciclo": "aprovado", "dono": "Produto", "versao": "1.4.0"},
  {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises", "fator": null,
   "ciclo": "piloto", "dono": null, "versao": null}
]$$::jsonb);
```

("Produto" e "1.4.0" são exemplos de formato, não valores reais.)

Campos de cada item, lista fechada: `codigo`, `nome`, `apoio`, `fator`, `ciclo`, `dono`, `versao`. Todos obrigatórios no arquivo; `fator`, `dono` e `versao` aceitam `null`. O campo `ativo` da versão anterior deste contrato **não existe mais** (é campo desconhecido, e a aplicação falha).

O comentário de orientação fica no topo do arquivo. Os tamanhos de 24 e 30 são orientação para quem escreve o PR, não regra do banco: uma linha de apoio de hoje tem 32 caracteres e continua valendo.

`time_agentes._catalogo_gravar(lista)`: interna, **sem `security definer`** (R2), sem permissão para `anon`, `authenticated` nem `service_role`. Só roda no SQL Editor (papel `postgres`). Regras:

- Grava cada item: `ordem` = posição na lista; `situacao` = o valor de `ciclo`; `dono` e `versao` como vieram.
- Código que estava `pendente` e entra na lista passa à situação do `ciclo`; as execuções já guardadas continuam.
- Código `pendente` que não está na lista continua pendente.
- **Falha, sem gravar nada**, se: a lista estiver vazia; houver código repetido ou fora do formato (2.2); `nome` ou `apoio` faltar ou não passar na regra de texto (2.1); `dono` não for `null` e não passar na regra de texto; `versao` não for `null` e estiver fora do formato; `ciclo` faltar ou não for `piloto`, `aprovado` ou `aposentado` (`pendente` não é aceito); `fator` fora da regra; faltar algum campo ou houver campo desconhecido; ou um código já registrado na tabela (qualquer situação menos `pendente`) não estiver na lista. Para tirar um agente das telas, usar `"ciclo": "aposentado"`.
- Pode ser aplicada várias vezes: o resultado é sempre a tabela igual ao arquivo.
- **Não mexe na foto** (2.6). Agente novo, agente desativado e fator trocado entram nos números públicos na próxima foto.
- **Registra a aplicação (R3):** a cada chamada que deu certo, uma linha na tabela fechada `time_agentes.catalogo_aplicacoes` com `aplicado_em` (agora), `itens` (quantidade na lista) e `resumo` (SHA-256, em hexadecimal, do texto `jsonb` da lista recebida). Sem pessoa. As linhas não são apagadas (uma por aplicação; volume desprezível). O `conferir_labdame.sql` ganha uma consulta que mostra a última linha.

`time_agentes._pendente_descartar(codigo)`: interna, mesma restrição, também sem `security definer`. Só age em código `pendente`: apaga as execuções dele (`execucoes` e `execucoes_mensal`) e a linha da tabela, numa transação só. Código que não é pendente (ou não existe): não apaga nada e devolve falso. Também não mexe na foto.

### 2.4 Tabelas `execucoes` e `execucoes_mensal`

- Sai a regra `agente = any (time_agentes._agentes())`.
- Entra chave estrangeira `agente` → `agentes(codigo)`.
- A função `time_agentes._agentes()` é apagada no fim da migration, depois de trocar todos os usos.
- Índice novo em `execucoes (agente, inicio)`, se o plano das consultas de 30 dias por agente pedir (decisão do Dev Backend).
- Antes de aplicar em produção: bloco novo em `time_agentes/conferir_labdame.sql`, só de leitura, que confirma que não há execução com código fora dos dez e mostra o nome das regras que serão trocadas.

### 2.5 `receber_aviso` (assinatura e respostas iguais)

1. Formato: `agente` (quando o tipo tem o campo) é conferido por `_codigo_valido`, não mais pela lista. Fora do formato: `recusado`/`formato`, como hoje.
2. Logo depois do formato, junto da guarda do dia: chama `time_agentes._foto_avancar()` (2.6).
3. Limites de volume: sem mudança, na mesma ordem.
4. Só no `inicio`, depois dos limites e antes de gravar a execução:
   - código que está na tabela (qualquer situação): segue como hoje;
   - **agente `aposentado` que continua mandando execução: aceito e somado, sem alerta nesta entrega (regra confirmada).** Motivos: aposentar é tirar das telas, não bloquear; pode haver máquina com versão antiga do plugin; recusar faria os totais ficarem abaixo do real sem ninguém saber. Onde isso fica visível: na TV, entra em `outros` e na frase do rodapé; na gestão, o agente ganha o cartão "desativado" quando tem execução no período (4.1), com a data da última. Um alerta próprio ("agente aposentado ainda em uso") faz sentido para a governança, mas é texto novo de tela e exige mockup: fica como sugestão de backlog. O dado para ele já vem (linha em `agentes` com `ultima_inicio` e o `ciclo` no `catalogo`), então não muda o banco depois. Bloquear de fato um agente seria uma situação nova do ciclo de vida, fora desta entrega;
   - código que não está na tabela e há menos de 5 pendentes: cria a linha `pendente` e grava a execução;
   - código que não está na tabela e já há 5 pendentes: `{"resultado":"recusado","motivo":"limite"}`. Não grava execução, pendente nem o teto do dia (`diario`), e soma no contador `estouro:pendente`. Os contadores de limite por apelido, por origem e global já foram somados no passo 3, como em toda recusa por limite, e ficam (B2 do parecer de código da Segurança e QA Q8). A regra da coluna `contadores.chave` ganha esse valor.
5. `fim` e `falha` de código que não está na tabela: não acham execução e respondem `ignorado`, como hoje. Nunca criam pendente.
6. Guarda do dia: apaga linha `pendente` que não tem mais nenhuma execução em `execucoes` nem em `execucoes_mensal`.
7. **Descarte no meio de um início (R2):** se `_pendente_descartar` apagar o código enquanto um início dele está sendo gravado, a chave estrangeira recusa a gravação. A `receber_aviso` **não trata esse erro**: ele sobe, a transação inteira é desfeita (execução, pendente e contadores daquele aviso) e a `ta-aviso` responde 500 sem detalhe, como já faz. O plugin não repete o aviso; perde-se uma execução de um código que alguém acabou de descartar.

Dois inícios simultâneos de códigos novos podem passar juntos pela contagem dos 5. O Dev Backend escolhe entre travar (trava de transação) ou aceitar o excesso de um; o teste cobre o caso em sequência.

### 2.6 A foto dos números públicos (O1, opção a)

**Para que serve:** impedir que alguém, comparando a vitrine de uma hora com a da hora seguinte, descubra quanto durou e como terminou **uma** execução. Os números públicos só mudam quando pelo menos 3 execuções mudaram juntas.

**Tabela `time_agentes.vitrine_foto`**, uma linha só, schema fechado, RLS ligada, sem policy, sem permissão para os papéis da API:

| Coluna | Tipo | O que é |
|---|---|---|
| `id` | booleano, chave, sempre verdadeiro | garante uma linha só (mesmo padrão de `atividade_config`) |
| `corte` | data e hora, ou vazio | a hora cheia que a foto retrata; vazio = ainda não há foto |
| `conferido_ate` | data e hora, ou vazio | a última hora cheia em que a regra foi conferida (para conferir uma vez por hora) |
| `periodo_30d` | `jsonb`, ou vazio | o objeto de 3.5, pronto para publicar |
| `ordem_30d` | `jsonb`, ou vazio | lista de códigos por uso, de 3.6 |
| `gravada_em` | data e hora | quando a foto foi gravada (para diagnóstico; nunca publicada) |

Só somas e uma ordem de códigos: nenhum apelido, projeto ou horário de execução. Cada avanço substitui a linha; não há histórico de fotos.

**Função `time_agentes._foto_avancar()`**, interna, sem permissão para os papéis da API, no mesmo padrão das internas da migration `e` (como `_guarda_do_dia`). Passos:

1. `novo_corte` = início da hora atual do servidor.
2. Pega a linha com trava que não espera (`for update skip locked`). Se outra chamada já está com ela, sai sem fazer nada.
3. Se `conferido_ate >= novo_corte`, sai: a regra desta hora já foi conferida. É uma leitura de uma linha; custa quase nada em cada aviso.
4. Se `corte` está vazio (primeira foto): grava a foto.
5. Senão, conta as **mudanças** entre `corte` e `novo_corte`: execuções em `execucoes` que terminaram **com duração** no intervalo (`fim >= corte`, `fim < novo_corte` e situação `ok`, `falhou` ou `interrompido`). As que viraram "sem sinal" **não contam**.

   Com **3 ou mais**, grava a foto. Com menos, a foto anterior fica.

   > **Mudança de 18/12/2026 (R1 do parecer do QA).** Antes, a regra contava também as que viraram "sem sinal". Como elas não têm duração, 1 concluída + 2 "sem sinal" na mesma hora avançavam a foto, e a diferença entre as duas fotos mostrava o resultado e a duração daquela concluída (1234 s apareceram como +1260 s). Agora só contam as que têm duração, então cada avanço soma pelo menos 3 durações. As "sem sinal" não avançam a foto sozinhas (nem 3 delas): as contagens delas (`sem_sinal` e o "em andamento" que diminui) entram na próxima foto que avançar. Foi a regra mais simples que fecha o caso; deixar "sem sinal" avançar quando não há nenhuma com duração seria seguro, mas exige um segundo ramo e só adianta contagens que a TV já mostra em tempo real nos cartões. Testes: `97_catalogo.sql` (G) e `98_qa_catalogo.sql` (Q2).
6. Em qualquer caso, grava `conferido_ate = novo_corte`.

"Gravar a foto" = calcular `periodo_30d` (3.5) e `ordem_30d` (3.6) **como eram em `novo_corte`**, guardar os dois e pôr `corte = novo_corte`.

Conferir uma vez por hora basta: `fim` é sempre a hora do servidor, então nada que terminou antes de `novo_corte` chega depois dele.

**Quem chama, e quando** (não há agendador garantido no projeto, e nenhum serviço novo é necessário):

| Chamador | Quando | Observação |
|---|---|---|
| `receber_aviso` | em todo aviso com formato válido (2.5, passo 2) | é o caminho principal: se 3 execuções terminaram, é porque chegaram avisos; o primeiro aviso depois da hora cheia avança a foto |
| `_limpar()` | quando alguém abre a gestão (`meus_projetos`) e em cada recebimento de backlog | cobre o caso em que as execuções terminaram e não chegou mais aviso |
| fim da migration `f` | uma vez | grava a primeira foto, para a chave `periodo_30d` já existir |
| `pg_cron`, **opcional** | minuto 2 de cada hora | só se a extensão já estiver ligada no projeto. Não vem na migration (o esquema `cron` é do projeto inteiro). Fica no LEIAME, ao lado do agendamento opcional da guarda: `select cron.schedule('time_agentes_foto', '2 * * * *', 'select time_agentes._foto_avancar()');` |

**A `vitrine()` nunca avança a foto.** Ela continua `stable` e só lê. Motivo: é chamada por qualquer pessoa, sem login, com a frequência que quiser; não deve gravar nada no banco.

**O que isso significa na TV:**

- A foto muda no máximo uma vez por hora, e só quando a regra dos 3 passa.
- Sem o `pg_cron`, a foto muda no primeiro aviso (ou na primeira abertura da gestão) depois da hora cheia, não no minuto zero. Se as últimas execuções do dia terminam às 17:50 e ninguém mais usa o plugin nem abre a gestão, a TV mostra a foto das 17:00 até a manhã seguinte.
- Em horas paradas (menos de 3 mudanças), a foto pode ficar vários dias igual. Os cartões e o grupo Hoje continuam em tempo real.
- Exclusão por apelido, troca de fator, aplicação do catálogo, descarte de pendente e correção por falha **não** mudam a foto na hora. Entram misturados no próximo avanço.
- Ligar ou desligar a atividade na vitrine não mexe na foto (ela é calculada sempre; só é publicada com a atividade ligada).

Para o teste conseguir escolher a hora, o Dev Backend pode dar à função um parâmetro de data com padrão "agora" (função interna, sem permissão na API), ou outro meio equivalente.

## 3. `time_agentes_api.vitrine()`: JSON novo (Dev Backend entrega, Dev Frontend consome)

Mesma função, mesmas permissões (`anon` e `authenticated`), sem parâmetros, continua `stable`. Só acrescenta chaves; nenhuma chave atual muda de nome ou de tipo.

```json
{
  "projetos": [],
  "catalogo": [
    {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos"},
    {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises"}
  ],
  "atividade": {
    "agora": [{"agente": "arquiteto", "rodando": 1}],
    "hoje": [{"agente": "product-owner", "execucoes": 3}],
    "outros": {"rodando": 0, "execucoes": 2},
    "periodo_30d": {
      "execucoes": 102, "ok": 95, "falhou": 0, "interrompido": 1, "sem_sinal": 4,
      "duracao_seg": 49080, "com_duracao": 96,
      "estimativa_seg": 1882800, "sem_fator": true
    },
    "ordem_30d": ["dev-frontend", "product-owner", "arquiteto"]
  }
}
```

### 3.1 `projetos`

Sem mudança.

### 3.2 `catalogo` (novo, fora de `atividade`, sempre presente)

- Agentes ativos (`piloto` e `aprovado`, sem distinção), **na ordem do fluxo** (a ordem da lista é a ordem; não há campo de ordem). `aposentado` e `pendente` não entram. Lido da tabela na hora, não da foto.
- Campos: `codigo`, `nome`, `apoio`, e só esses. **`dono` e `versao` nunca saem na vitrine**, em nenhuma chave. Também não saem o fator nem a situação (a página pública não sabe quem é piloto).
- Vem também com a atividade desligada (o monitor desenha os cartões com "—", como hoje).
- **Total de agentes do time** ("8 de 15", "15 no time"): é o tamanho desta lista. Não há campo separado, para não existirem dois números que possam divergir.
- Tabela vazia: `[]`.

### 3.3 `atividade.agora` e `atividade.hoje` (mudam de regra)

- Mesma forma de hoje, em tempo real, mas **só com agentes ativos do catálogo**.
- Código pendente ou agente inativo nunca aparece aqui.

### 3.4 `atividade.outros` (novo)

- `{"rodando": N, "execucoes": N}`: o que está rodando agora e as execuções de hoje de quem **não** é agente ativo (pendentes e inativos), somados, sem código. Em tempo real.
- Só essas duas chaves. Sempre presente quando `atividade` vem; zeros quando não há.
- Uso no monitor: "Execuções hoje" = soma de `hoje` + `outros.execucoes`. Com `outros.execucoes > 0`, o rodapé mostra "Os totais incluem N execuções de agente que não está no catálogo." `outros` não entra em "Agentes usados hoje", não ocupa cartão e **não entra em "rodando fora da tela"** (3.8).

### 3.5 `atividade.periodo_30d` (novo): só somas, lidas da foto

A `vitrine()` devolve o `periodo_30d` guardado em `vitrine_foto`, sem recalcular. Sem foto (`corte` vazio): a chave não vem, e o monitor mostra "sem dados".

Como a foto calcula, com `corte` = o `novo_corte` de 2.6: período = execuções com `inicio >= corte − 30 dias` e `inicio < corte`. Todas as execuções entram, de qualquer agente (ativo, inativo ou pendente).

Situação **como era no corte**:

- terminou antes do corte (`fim < corte`): a situação gravada (`ok`, `falhou`, `interrompido`);
- não tinha terminado no corte e começou há mais de 3 horas do corte: `sem_sinal`;
- não tinha terminado no corte e começou há menos de 3 horas do corte: em andamento (conta em `execucoes` e em nenhuma das outras).

| Campo | Tipo | O que é |
|---|---|---|
| `execucoes` | inteiro | iniciadas no período |
| `ok`, `falhou`, `interrompido`, `sem_sinal` | inteiros | pela situação no corte |
| `com_duracao` | inteiro | terminadas antes do corte, com duração (`ok`, `falhou`, `interrompido`) |
| `duracao_seg` | inteiro ou `null` | soma das durações dessas, arredondada para múltiplo de 60 |
| `estimativa_seg` | inteiro ou `null` | soma, nos papéis com fator, de (duração das `ok` × fator do papel na hora da foto); arredonda só o total, para múltiplo de 60 |
| `sem_fator` | booleano | verdadeiro se algum papel sem fator (inclusive pendente) teve execução `ok` com duração maior que zero no período |

**Mínimo de 10: uma regra só, pelo número de concluídas.** Com `ok < 10`, `duracao_seg` e `estimativa_seg` vêm `null` e `sem_fator` vem `false`. As contagens vêm sempre.

- **Por que `ok` e não "terminadas":** "terminadas", na tela, inclui as "sem sinal", que não têm duração. Com 10 terminadas, 9 delas "sem sinal", a soma publicada seria a duração de uma execução só. E a estimativa soma só as concluídas: com 10 com duração e 1 concluída, a estimativa seria uma execução vezes o fator. Com `ok >= 10`, as duas somas têm sempre pelo menos 10 execuções (toda concluída tem duração).
- **Por que fica coerente na tela:** o número que decide é o do bloco "Concluídas", que está ao lado. Quem vê "Concluídas 8" entende "Aparece após 10 concluídas".
- **Texto, confirmado pelo dono em 18/12/2026 (ADR 0003)** (muda uma palavra dos textos aprovados na D12; mesmo tamanho, 26 e 31 caracteres): **"Aparece após 10 concluídas"** e **"Estimativa · após 10 concluídas"**. Leitor de tela: "Horas de trabalho dos agentes: aparecem após 10 execuções concluídas".
- O complemento do bloco Concluídas ("N% das que terminaram" com 10 ou mais terminadas; "Das N que terminaram" abaixo disso) **não muda**: é outra regra, só de apresentação do percentual, igual à da gestão, e fala de "terminaram", não de "concluídas". Exemplo do PO (12 terminadas: 8 concluídas, 4 sem sinal): a TV mostra "Concluídas 8 · 67% das que terminaram" e, nas horas, "— · Aparece após 10 concluídas".
- A gestão não tem esse mínimo: mostra as horas sempre, como hoje.

Não há data, hora nem o instante do corte na resposta.

Em andamento = `execucoes − ok − falhou − interrompido − sem_sinal`. "Das que terminaram" = `ok + falhou + interrompido + sem_sinal`, como na gestão.

**Nota de 18/12/2026 (R1 do QA):** a situação no corte não mudou: uma execução que virou "sem sinal" antes do corte conta em `sem_sinal` na foto. O que mudou é quando a foto avança (2.6): virar "sem sinal" não faz a foto avançar, então `sem_sinal` só cresce na TV junto de um avanço causado por pelo menos 3 execuções com duração.

### 3.6 `atividade.ordem_30d` (novo): ordem de uso, sem números, lida da foto

Aprovada pela Segurança (risco baixo).

- **Na foto:** lista dos códigos de **todos** os agentes da tabela naquele momento (ativos, inativos e pendentes), do que teve mais execuções no período de 3.5 para o que teve menos. Empate: ordem do fluxo; pendentes por último, em ordem alfabética do código. Sem contagens. Essa lista completa fica só na tabela fechada.
- **Na resposta:** a `vitrine()` filtra na hora da leitura. Devolve, na ordem da foto, só os códigos que são agentes **ativos agora**; depois acrescenta, na ordem do fluxo, os ativos que não estavam na foto. Resultado: `ordem_30d` é sempre uma permutação de `catalogo`, e código pendente, inativo ou descartado nunca sai, mesmo que a situação tenha mudado depois da foto.
- Sem foto: a chave não vem, e o monitor pula o critério 3 da prioridade (rodando, hoje, ordem do fluxo).

### 3.7 Atividade desligada

Como hoje: a chave `atividade` não vem (nem `outros`, `periodo_30d`, `ordem_30d`). `catalogo` e `projetos` vêm.

### 3.8 Como o monitor lê (regras para o Dev Frontend)

- Sem `catalogo` ou com `catalogo` que não é lista: leitura fora do contrato, tratada como leitura que falhou (estado de erro que já existe). O `monitor.js` **não guarda lista de reserva**.
- Antes da primeira leitura boa: dez posições vazias, no estado "sem dados".
- Item de `catalogo` é aceito só com `codigo` no formato de 2.2 e `nome` texto; o resto é ignorado. `agora`, `hoje` e `ordem_30d` com código que não está no `catalogo`: ignorados.
- Sem `periodo_30d` (ou com tipo errado): a faixa fica em "sem dados"; o resto da tela funciona.
- `periodo_30d` com `execucoes = 0`: estado "zero no período", mesmo com as horas `null`.
- `periodo_30d` com `execucoes > 0` e `duracao_seg` ou `estimativa_seg` `null`: estado próprio, "—" com os complementos "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas" (3.5). Não é "sem dados" nem "zero". A página decide pelo `null`, não refaz a conta do mínimo.
- `sem_fator` verdadeiro: complemento "Estimativa · exclui papéis sem fator". Falso: só "Estimativa".
- Sem `ordem_30d`: prioridade sem o critério 3.
- Sem `outros`: zeros.
- Mudança no `catalogo` entre duas leituras (agente novo, nome trocado, agente desativado): o monitor remonta as 10 posições do zero nessa leitura, como faz ao abrir.
- A escolha das 10 posições, a estabilidade e as transições são da `proposta.md` ("Novos agentes"), feitas na página com `agora`, `hoje`, `ordem_30d` e a ordem do `catalogo`.
- Nome, apoio e código entram sempre como texto; código usado em atributo (`data-agente`) só depois de conferido pelo formato. O corte de nome e apoio longos é só visual (CSS); o nome completo fica no `aria-label` do cartão.

**"● N rodando fora da tela" (R4): calculado na página, sem dado novo do servidor.**

- N = quantidade de agentes do `catalogo` que têm `rodando > 0` em `agora` **desta leitura** e não ocupam nenhuma das 10 posições depois de aplicada a regra das posições nesta mesma leitura.
- Um agente com duas execuções conta 1.
- `outros.rodando` (pendentes e inativos) **não entra**.
- Aparece só com N maior que zero e dado em dia. Não aparece com dado antigo (sem leitura boa há 5 minutos ou mais), com a atividade desligada nem com 10 agentes ou menos no `catalogo` (aí N é sempre zero).
- Troca o texto do complemento de "Agentes usados hoje"; quando N volta a zero, volta "15 no time · 10 na tela". Texto, cor e leitor de tela: `proposta.md`, "Estados novos da versão 4".

## 4. Funções da gestão (Dev Backend entrega, Dev Frontend consome)

A estimativa vem do banco e a tela só mostra (ADR 0003). A gestão **não usa a foto**: os números dela são calculados na hora, até agora, como hoje. Por isso a TV pode mostrar números mais antigos que os da gestão.

### 4.1 `atividade_resumo(p_dias, p_atualizacao)`: acrescenta

Assinatura, porta e registro em `acessos` iguais. Período igual ao de hoje. Chaves novas:

```json
{
  "catalogo": [
    {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 22, "ativo": true,
     "ciclo": "aprovado", "dono": "Produto", "versao": "1.4.0"}
  ],
  "estimativa": {"segundos": 1882800, "sem_fator": ["cientista-de-dados", "suporte"]},
  "pendentes": [
    {"agente": "suporte", "apareceu_em": "2026-12-18T09:12:00-03:00", "execucoes": 4}
  ],
  "alertas": {
    "limite": [
      {"tipo": "pendente", "vezes": 3, "primeira_em": "2026-12-17T14:00:00-03:00", "ultima_em": "2026-12-18T10:00:00-03:00"}
    ],
    "dias_sem_aviso": 0
  }
}
```

- `catalogo`: agentes `piloto`, `aprovado` e `aposentado`, na ordem do fluxo. Pendentes não entram aqui. Campos:
  - `codigo`, `nome`, `apoio`, `fator` (número ou `null`);
  - `ativo`: verdadeiro para `piloto` e `aprovado`, falso para `aposentado`. É o campo que a tela usa nesta entrega;
  - `ciclo` (`piloto`, `aprovado` ou `aposentado`), `dono` (texto ou `null`) e `versao` (texto ou `null`): **vêm para uso futuro**. O `app.js` desta entrega **não mostra** nenhum dos três, em lugar nenhum (nem em `title`, `aria-label` ou atributo). Mostrar o registro de governança é tela nova e exige mockup aprovado antes.
- Cada linha de `agentes` ganha `estimativa_seg`: inteiro (duração das `ok` × fator, arredondado para o segundo) ou `null` quando o papel não tem fator ou é pendente. `duracao_ok_seg` **continua vindo** (a página antiga usa).
- `estimativa.segundos`: soma das parcelas sem arredondar, arredondada uma vez para o segundo.
- `estimativa.sem_fator`: códigos sem fator com `duracao_ok_seg > 0` no período. Ordem: primeiro os cadastrados, na ordem do fluxo; depois os pendentes, em ordem alfabética. Lista vazia quando a soma está completa.
- `pendentes` (R1): um item por código com `situacao = 'pendente'`, do que apareceu por último para o mais antigo.
  - `agente`: o código;
  - `apareceu_em`: `agentes.criado_em`, em ISO com o fuso de São Paulo;
  - `execucoes`: total guardado desse código (linhas em `execucoes` mais a soma de `quantidade` em `execucoes_mensal`), qualquer que seja o período escolhido na tela. Sem apelido, sem projeto.
  - Lista vazia quando não há. No máximo 5 itens.
- `alertas.limite` ganha o tipo **`pendente`**: avisos de início recusados por já haver 5 pendentes, nos últimos 7 dias. Mesma forma dos outros tipos (`tipo`, `vezes`, `primeira_em`, `ultima_em`), saída do contador `estouro:pendente`. O código recusado não é guardado: o alerta diz só quantas vezes e quando.
- `agentes` continua trazendo só quem teve execução no período, inclusive inativos e pendentes.

**Quem recebe o quê: a resposta é a mesma para o gestor da ferramenta e para o administrador do painel.** O banco não separa os dois aqui. O caminho do arquivo (`time_agentes/catalogo_agentes.sql`) e o comando de descarte são **texto fixo do `app.js`**, não dado do servidor, e a página decide se mostra pelo papel que já conhece (`S.admin`, vindo de `meus_projetos().admin_painel`), como já faz em "Avalie trocar a chave de envio". Isso é orientação de tela, **não controle de acesso**: o caminho e o comando não são segredo (estão no repositório), o código o gestor já vê, e o comando só funciona no SQL Editor, onde só o dono entra.

Como a tela usa (textos: `proposta.md`, "Gestão: agente não cadastrado e papel sem fator"):

- Cartões: os ativos do `catalogo`, na ordem; depois os inativos **que tiveram execução no período**, marcados como desativados; por último os códigos que não estão no `catalogo`, com "⚠ Ainda não cadastrado" e "sem estimativa" (substitui "Agente fora da lista desta página").
- "Agentes no time": quantidade de ativos do `catalogo`.
- "Horas de uma squad humana": `estimativa.segundos`. Abaixo, conforme `estimativa.sem_fator`: vazia, nada; 1 código, "Não inclui {Nome}, sem fator."; 2, "Não inclui {Nome 1} e {Nome 2}, sem fator."; 3 ou mais, "Não inclui {N} papéis sem fator." O nome sai do `catalogo`; código que não está nele (pendente) aparece como código.
- "Como calculamos": tabela montada com `catalogo` (nome e fator).
- **Faixa de agente não cadastrado**, quando `pendentes` não está vazia:
  - título pela quantidade (1; 2 a 4, com a lista; 5 = limite atingido);
  - cada código com `apareceu_em` e a quantidade de execuções, no formato do mockup v2 do UX/UI, aprovado pelo dono: "`suporte` apareceu em 18/12, 09:12 · 4 execuções" ("· 1 execução" no singular);
  - com 5 pendentes: se `alertas.limite` tem o tipo `pendente`, a frase "Isso já aconteceu {vezes} vez(es) nos últimos 7 dias, a última em {ultima_em}."; se não tem, a frase no futuro;
  - administrador (`S.admin`): os parágrafos "Para cadastrar" e "Se o código for um engano", com o caminho do arquivo e a caixa do comando. Com 1 pendente, o comando já vem com o código; com 2 ou mais, com `'código'`;
  - gestor: no lugar deles, "Para cadastrar ou descartar, avise um administrador do painel.";
  - ordem entre as faixas do Fluxo: limite geral, teto diário, **agente não cadastrado**, limite por apelido ou origem, dias sem aviso.
- **Tipo `pendente` com menos de 5 pendentes** (as recusas são antigas): frase própria dentro da faixa "Avisos recusados por excesso de volume", que já existe: "O limite de 5 agentes não cadastrados foi atingido {vezes} vez(es) nos últimos 7 dias, a última em {ultima_em}." O texto genérico "O limite por {tipo}…" **não** é usado para esse tipo. Com 5 pendentes, o tipo aparece só na faixa do pendente, não nas duas.
- Tipo de limite que a página não conhece: ignorado, como hoje.
- O `app.js` deixa de ter `AGENTES`, `estimativaSeg` e a regra fixa do `cientista-de-dados`.
- Resposta sem `catalogo`: erro de carga que a tela já tem. Sem lista de reserva.
- Código pendente: sempre como texto (`textContent`), em fonte mono. Antes de montar o comando de descarte com o código dentro, a página confere o formato de 2.2; se não passar, mostra o comando com `'código'`.

### 4.2 `atividade_execucoes(...)`

- `p_agente`: conferido por `_codigo_valido` (não mais pela lista). Código no formato que não existe devolve lista vazia.
- Primeira página (sem cursor): acrescenta `catalogo`, com a mesma forma de 4.1, para o filtro de agente e os nomes do Registro aberto direto. As opções do filtro são o `catalogo` mais os códigos pendentes que aparecerem nas linhas.

### 4.3 `atividade_mensal()`

Sem mudança de forma. Os nomes saem do `catalogo` já carregado; código fora dele aparece como código.

### 4.4 `meus_projetos()`

`atividade_alerta` passa a ser verdadeiro também quando existe algum pendente. O tipo `pendente` em `alertas.limite` já conta pela regra atual. Chama `_limpar()`, que agora também chama `_foto_avancar()` (2.6). Continua valendo só para quem vê a atividade.

### 4.5 Funções de administração

Nenhuma nova na API. Catálogo e descarte de pendente são feitos no SQL Editor (2.3).

### 4.6 De onde sai cada texto novo das telas

| Tela | Texto | Dado |
|---|---|---|
| Monitor | "8 de 15" e "15 no time · 10 na tela" | `hoje` e tamanho de `catalogo` |
| Monitor | "● N rodando fora da tela" | calculado na página (3.8) |
| Monitor | "—" com "Aparece após 10 concluídas" / "Estimativa · após 10 concluídas" | `periodo_30d` com `execucoes > 0` e horas `null` |
| Monitor | "Estimativa · exclui papéis sem fator" | `periodo_30d.sem_fator` |
| Monitor | "…de agente que não está no catálogo" | `outros.execucoes > 0` |
| Gestão | faixa de agente não cadastrado | `pendentes`, `alertas.limite` tipo `pendente`, `S.admin` |
| Gestão | "Não inclui … sem fator" | `estimativa.sem_fator` e `catalogo` |
| Gestão | cartão "⚠ Ainda não cadastrado" | linha de `agentes` com código fora do `catalogo` |
| Gestão | ⚠ na aba Fluxo | `meus_projetos().atividade_alerta` |

## 5. `ta-aviso` (`validar.ts`) (Dev Backend)

- Sai a constante `AGENTES`.
- Entra a conferência de formato de 2.2 no campo `agente`, para os tipos `inicio`, `fim` e `falha`: tamanho de 2 a 40 conferido antes da expressão, e a expressão escrita **com o mesmo texto** da migration `f` (o teste compara). `fim_sessao` continua sem o campo.
- Todo o resto igual: lista fechada de campos por tipo, chave de envio, tamanhos, origem e apelido embaralhados, respostas só com códigos.
- Resposta do banco `recusado`/`limite` por excesso de pendentes sai como as outras recusas por limite (429).
- Erro do banco (inclusive o descarte no meio de um início, 2.5): 500 sem detalhe, como hoje.
- A função continua sem dizer se o código já existe no catálogo: aceito é aceito.

## 6. Quem faz o quê, e a ordem de publicação

### 6.1 Dev Backend (um PR, o do banco)

| Arquivo | O que |
|---|---|
| `supabase/migrations/20261215f_time_agentes_catalogo.sql` (novo) | tudo da seção 2, a `vitrine()` da seção 3, as funções da seção 4, `_alertas_atividade` e `contadores.chave` com `pendente`, `_limpar` chamando `_foto_avancar`, o comentário corrigido da vitrine (7.1) |
| `time_agentes/catalogo_agentes.sql` (novo) | os dez agentes de hoje, com o comentário de orientação no topo |
| `time_agentes/conferir_labdame.sql` | bloco de antes da migration (2.4), última aplicação do catálogo (2.3) e estado da foto (`corte`, `conferido_ate`, `gravada_em`) |
| `supabase/functions/ta-aviso/validar.ts` e os testes da função | seção 5 e seção 8 |
| `supabase/tests/time_agentes/` | seção 8, inclusive `rodar.sh` e `10_portas_fechadas.sql` |
| `time_agentes/LEIAME.md` | formato do código; contrato novo da vitrine e do resumo; a foto e o `pg_cron` opcional; como incluir um agente (com o passo "conferir o pendente antes de aplicar", R1); como descartar um pendente; orientação de 24 e 30 caracteres; orientação geral sobre poucas máquinas (R6) e a decisão do dono de ligar já (7.1); parágrafo "Vitrine" corrigido (7.1) |
| `README.md`, linha 33 | texto corrigido da vitrine (7.1). Vai neste PR porque descreve o que o banco publica |

### 6.2 Dev Frontend (um PR, o das páginas)

| Arquivo | O que |
|---|---|
| `docs/monitor.js`, `docs/monitor.css`, `docs/monitor.html` (só a marcação da faixa) | seção 3.8 e `proposta.md` v4: catálogo da vitrine, 10 posições, faixa "Últimos 30 dias" com todos os estados, "● N rodando fora da tela", total do time, sem número no canto do cartão |
| `docs/app.js`, `docs/app.css` | seção 4: sem `AGENTES`, estimativa pronta, faixa do pendente (mais de um parágrafo, lista e caixa de comando dentro da `faixaFixa`), frase do tipo `pendente`, texto de papel sem fator, cartões de inativo e de pendente |
| `testes-tela/` (`simulador.js` e os `*.spec.js`) | seção 8 |
| `README.md` | itens "Agente que a página ainda não conhece" e "Os fatores ficam em `AGENTES`"; "os dez agentes" onde a regra das 10 posições mudar o sentido |

O Dev Frontend não mexe em `supabase/` nem em `time_agentes/`. O Dev Backend não mexe em `docs/*.js`, `docs/*.css`, `docs/*.html` nem em `testes-tela/`. Os dois mexem no README, em linhas diferentes.

### 6.3 Ordem de publicação e convivência com as páginas antigas

Cada passo funciona com o passo seguinte ainda não feito.

| Passo | O que | Quem | Convive com o que ainda é antigo? |
|---|---|---|---|
| 1 | PR do banco (6.1), com revisão do QA e da Segurança | Dev Backend, QA, Segurança | nada publicado ainda |
| 2 | Rodar o bloco de conferência e aplicar a migration `f` no SQL Editor; em seguida aplicar `time_agentes/catalogo_agentes.sql` | dono | **Páginas antigas:** ignoram as chaves novas; `agora` e `hoje` continuam com os dez; a gestão antiga continua fazendo a conta com `duracao_ok_seg` e os fatores dela, que são os mesmos. **`ta-aviso` antiga:** continua recusando código fora dos dez, como hoje |
| 3 | Publicar a `ta-aviso` (`supabase functions deploy ta-aviso`) | dono ou DevOps | a partir daqui, código novo vira pendente. Monitor antigo: não mostra (a vitrine não devolve). Gestão antiga: mostra o cartão "Agente fora da lista desta página", que já existe |
| 4 | PR das páginas (6.2). O PR só é aprovado com a confirmação, no próprio PR, de que os passos 2 e 3 foram feitos em produção | Dev Frontend, QA, Segurança | o GitHub Pages publica no merge; o banco já responde no formato novo |

Voltar atrás: reverter o PR das páginas basta (o banco novo serve a página antiga). A migration `f` não precisa ser desfeita.

Único efeito visível durante a troca: entre os passos 3 e 4, execuções de agente pendente ou inativo não entram em "Execuções hoje" do monitor antigo (ele não conhece `outros`). Antes do passo 3 essas execuções eram recusadas, então não há piora.

Depois, a cada agente novo: PR que muda só `time_agentes/catalogo_agentes.sql`, e o dono aplica o arquivo. Nada a publicar.

## 7. Segurança e privacidade: o que conferir

- Vitrine: nenhum apelido, projeto de execução, horário, identificador, fator ou código pendente. Por agente, só `agora`, `hoje` (como hoje) e a posição em `ordem_30d`.
- Duração pública só em soma de 30 dias, lida da foto: muda no máximo uma vez por hora e só com 3 ou mais execuções mudando juntas; mínimo de 10 concluídas; arredondada para o minuto. Risco M1 do parecer tratado pela opção (a), escolhida pelo dono (ADR 0003).
- A `vitrine()` não grava nada. Quem avança a foto são chamadas que já gravam hoje (`receber_aviso`, `_limpar`).
- Texto vindo do banco para a página pública (`nome`, `apoio`): limitado na tabela (2.1), escrito só pelo SQL Editor a partir de arquivo revisado em PR, e exibido como texto puro.
- Código pendente: texto de quem tem a chave de envio; preso ao formato de 2.2; só para gestores; nunca como HTML nem em seletor sem conferir o formato.
- Caminho do arquivo e comando de descarte só para o administrador: é escolha de tela, não controle de acesso (4.1).
- CSP e Trusted Types das duas páginas: iguais. O teste que compara as duas políticas continua como está.
- `_catalogo_gravar`, `_pendente_descartar`, `_foto_avancar`, `_codigo_valido` e a função da regra de texto: sem permissão para os papéis da API. As duas primeiras, sem `security definer`.
- Governança: `dono`, `versao` e a situação do ciclo de vida não saem na vitrine. `dono` é área; nome de pessoa no campo é erro de revisão do PR (vira dado pessoal no repositório) e deve ser barrado ali.
- LGPD: o catálogo não tem dado pessoal, desde que `dono` seja área. A estimativa continua por papel, nunca por apelido. A foto guarda só somas e uma ordem de códigos, numa linha substituída a cada avanço.

### 7.1 Correção do texto "sem duração"

Os textos de hoje dizem que a vitrine não tem duração nem horário. Com a faixa nova isso deixa de ser verdade, e o parecer mostrou que já era impreciso (quem lê `agora` várias vezes deduz a duração). Texto novo, com o mesmo sentido nos três lugares:

- **Comentário da seção da vitrine na migration `f`** (substitui "Sem pessoa, sem projeto, sem horário, sem duração"): "Público: catálogo ativo (código, nome, apoio); por agente, só rodando agora, total do dia e a posição na ordem de uso; do time, somas de 30 dias (contagens, duração e estimativa) lidas da foto, que só avança na hora cheia e com 3 ou mais execuções mudando. Sem pessoa, sem projeto, sem horário de execução, sem duração por execução nem por agente, sem fator, sem código pendente. Quem lê 'agora' várias vezes consegue deduzir quanto durou uma execução; por isso a orientação geral é manter a atividade desligada enquanto houver poucas máquinas enviando. Decisão do dono em 18/12/2026: ligada desde esta publicação, com o risco aceito no ADR 0003."
- **README, linha 33** (substitui "Nada de pessoa, horário de execução ou projeto da execução: a vitrine não devolve."): "A vitrine não devolve pessoa, projeto da execução nem horário de execução. De duração, só a soma do time nos últimos 30 dias, que muda no máximo uma vez por hora e só quando pelo menos 3 execuções terminaram desde a última mudança. Como a página mostra em tempo real qual agente está rodando, quem observa a tela consegue estimar quanto durou uma execução." (O trecho do ponteiro do mouse continua.)
- **`time_agentes/LEIAME.md`, linha 244** (parágrafo "Vitrine"): descrever as chaves novas (`catalogo`, `outros`, `periodo_30d`, `ordem_30d`), a foto, e a orientação geral "manter desligada enquanto houver poucas máquinas enviando (B4)", com o motivo (com poucas pessoas, os números públicos ficam fáceis de ligar a quem rodou), seguida de "Decisão do dono em 18/12/2026: ligada desde esta publicação, com o risco aceito no ADR 0003."

**Decisão do dono em 18/12/2026 (ADR 0003):** a atividade da vitrine é **ligada já nesta publicação**, sem esperar haver mais máquinas enviando. O dono aceitou o risco B1 do `parecer-seguranca-codigo.md` (quem tem a chave de envio pode mandar 2 execuções falsas com duração para completar as 3 e isolar a de outra pessoa) e o risco de, com poucas pessoas, os números serem ligados a quem rodou. A orientação de "poucas máquinas" continua nos textos como regra geral, para quem for decidir de novo no futuro; não é condição desta publicação. O liga/desliga continua na Administração.

A migration `e` não é editada; o comentário antigo dela fica como registro do que valia antes.

## 8. Testes que precisam mudar

### Banco (`supabase/tests/time_agentes/`) (Dev Backend)

- `rodar.sh`: aplicar `time_agentes/catalogo_agentes.sql` depois das migrations.
- `10_portas_fechadas.sql`: tabelas `agentes`, `vitrine_foto` e `catalogo_aplicacoes` na lista das tabelas fechadas; `_catalogo_gravar`, `_pendente_descartar`, `_foto_avancar`, `_codigo_valido` e a função da regra de texto sem permissão para `anon`, `authenticated` e `service_role`; `_catalogo_gravar` e `_pendente_descartar` sem `security definer`; `_agentes()` não existe mais; `vitrine()` continua `stable`.
- `95_atividade.sql` e `96_qa_atividade.sql`: os casos "agente fora da lista (inclusive `qa`) é recusado" viram: código fora do **formato** é recusado; código no formato e fora do catálogo é aceito como pendente.
- **Formato do código (O4)**, no banco e na função `ta-aviso`, os mesmos casos. Recusados: maiúscula, espaço, acento, dois-pontos, hífen na ponta, hífen dobrado, 1 caractere, 41 caracteres, começo por número, código só com números, quebra de linha no fim (`arquiteto` seguido de `\n`), letras de largura cheia (`ａｒｑ`), letra com acento separado (letra mais U+0301), nulo e vazio. Aceitos: exatamente 2 e exatamente 40 caracteres, e os dez códigos de hoje.
- Arquivo novo (sugestão: `97_catalogo.sql`):
  - depois da migration `f`, aplicar o arquivo do catálogo não muda nada na tabela `agentes` e aplicar duas vezes também não; cada aplicação deixa uma linha em `catalogo_aplicacoes`, com o mesmo `resumo` para a mesma lista (R3);
  - `_catalogo_gravar` falha sem gravar nos casos de 2.3; pendente incluído na lista vira ativo e mantém as execuções;
  - **texto (O3):** `nome` com um caractere de direção (U+202E) é recusado; `apoio` com um de largura zero (U+200B) é recusado; espaço duplo, espaço na ponta, quebra de linha e caractere acima de U+FFFF são recusados; nome com 40 letras acentuadas passa e com 41 não (prova de que conta caracteres, não bytes); os dez nomes e apoios de hoje passam; a regra da tabela recusa os mesmos casos num `insert` direto;
  - **governança:**
    - `_catalogo_gravar` grava `ciclo` em `situacao`, e `dono` e `versao` como vieram; `dono` e `versao` `null` passam;
    - falha sem gravar com: `ciclo` ausente, `"pendente"`, `"ativo"` ou outro valor; o campo antigo `ativo` no item; `versao` fora do formato (`1.2`, `v1.2.3`, `1.2.3.4`, texto); `dono` com 41 caracteres, com espaço duplo, com U+202E ou com U+200B; item sem a chave `dono` ou sem a chave `versao`;
    - a regra da tabela recusa os mesmos casos num `insert` direto, e recusa `pendente` com `dono` ou `versao` preenchidos;
    - trocas de situação por nova aplicação: `piloto` → `aprovado` → `aposentado` → `piloto`, sempre mantendo as execuções;
    - **piloto aparece como o aprovado:** em `catalogo`, `agora`, `hoje` e `ordem_30d` da vitrine; **aposentado sai** dos quatro e as execuções dele vão para `outros` e continuam em `periodo_30d`; aposentado continua aceito no `receber_aviso`;
    - **dono e versão não vazam:** com um agente aprovado de `dono` "ZZ Dono Teste" e `versao` "9.87.65", e um piloto com outros valores inconfundíveis, `vitrine()::text` não contém nenhum desses textos, nem as palavras `dono`, `versao`, `ciclo`, `piloto`, `aprovado` ou `aposentado`, com a atividade ligada e desligada. Cada item de `catalogo` da vitrine tem **exatamente** as chaves `codigo`, `nome` e `apoio`;
    - depois da migration `f`: os dez agentes estão `aprovado`, com `dono` e `versao` vazios;
    - `atividade_resumo.catalogo` e o `catalogo` de `atividade_execucoes` trazem `ciclo`, `dono`, `versao` e `ativo` coerente com o `ciclo`;
  - `_pendente_descartar` só age em pendente e apaga as execuções; com código ativo ou aposentado, não apaga nada;
  - início de código novo cria pendente; fim e falha não criam; o sexto código é recusado com `limite` e soma em `estouro:pendente`; a regra de `contadores.chave` aceita `estouro:pendente`; agente inativo continua aceito;
  - **prova de que a conta não mudou:** para os mesmos dados, `estimativa.segundos` e os `estimativa_seg` por agente dão o mesmo que duração `ok` × os fatores de hoje;
  - vitrine: `catalogo` só com ativos, na ordem, sem `fator`; presente com a atividade desligada; `agora` e `hoje` sem pendente e sem inativo; `outros` com a soma deles e **só** com as chaves `rodando` e `execucoes`; nenhuma chave além das deste contrato;
  - **o código não vaza (O2):** criar um pendente e um inativo com códigos inconfundíveis (`zz-pendente-teste` e `zz-inativo-teste`), cada um com uma execução rodando, uma de hoje e uma dos 30 dias, e avançar a foto. `vitrine()::text` **não contém** nenhum dos dois textos, com a atividade ligada e desligada. Os mesmos dados aparecem em `outros` e em `periodo_30d`. Repetir depois de desativar um agente que estava ativo na foto, **sem** avançar a foto: o código dele some de `ordem_30d` na leitura seguinte;
  - **foto (O1a):**
    - uma execução isolada que termina na hora não muda nenhum número público, nem `ordem_30d`, na hora seguinte; duas também não; com a terceira, a foto avança na hora cheia seguinte e traz as três;
    - as mudanças se acumulam entre horas: 1 numa hora, 2 na outra, a foto avança depois da segunda;
    - "virou sem sinal" **não** conta como mudança (18/12/2026, R1 do QA): 3 "sem sinal" sozinhas e 1 concluída + 2 "sem sinal" não avançam; elas entram na próxima foto que avança;
    - dentro da mesma hora, chamar `_foto_avancar` de novo não muda nada, mesmo com execuções novas terminando;
    - sem foto anterior, a primeira chamada grava; depois da migration `f` já existe foto;
    - exclusão por apelido, troca de fator e aplicação do catálogo não mudam `periodo_30d` enquanto a foto não avança;
    - `receber_aviso` e `_limpar` avançam a foto; chamar `vitrine()` não avança (a linha de `vitrine_foto` fica igual);
  - `periodo_30d` no momento da foto: execução que começa ou termina depois do corte não entra como terminada; situação no corte (em andamento, `sem_sinal`); **mínimo de 10 pelo `ok`:** com 9 concluídas as duas horas vêm `null` e `sem_fator` falso, com 10 vêm com valor; 12 terminadas com 8 concluídas e 4 "sem sinal" vêm `null`; 9 concluídas mais 5 que falharam (14 com duração) vêm `null`; arredondamento para o minuto; `sem_fator`;
  - `ordem_30d`: permutação dos ativos, empate pela ordem do fluxo, sem pendente e sem inativo; agente ativo criado depois da foto vem no fim;
  - `atividade_resumo`: `catalogo`, `estimativa` (inclusive a ordem de `sem_fator`), `pendentes` com `apareceu_em` e `execucoes`, `estimativa_seg` e `duracao_ok_seg` ainda presente; `alertas.limite` com o tipo `pendente`; resposta igual para gestor e para administrador; `atividade_execucoes`: `catalogo` só na primeira página e `p_agente` por formato; `meus_projetos`: `atividade_alerta` com pendente.

### Função `ta-aviso` (`supabase/functions/ta-aviso/`) (Dev Backend)

- `validar.test.ts`: o teste "lista de agentes igual à do banco" vira "**expressão do código igual à do banco**": lê o texto da expressão em `validar.ts` e em `supabase/migrations/20261215f_time_agentes_catalogo.sql` e compara (O4). Mais os casos de formato da lista acima.
- `index.test.ts`: nos casos de recusa, `general-purpose` e `qa` deixam de ser recusados (estão no formato); `time-de-produto:arquiteto` continua recusado. Trocar por exemplos fora do formato.
- `qa.test.ts`: conferir se algum caso depende da lista.

### Tela (`testes-tela/`) (Dev Frontend)

- `simulador.js`: a resposta padrão da `vitrine` ganha `catalogo`; as de `atividade_resumo` e `atividade_execucoes` ganham `catalogo` (e `estimativa`, `pendentes`).
- `monitor.spec.js`:
  - sai "lista de agentes igual à da página de gestão";
  - "política de conteúdo igual à da gestão" **fica como está** e tem de continuar passando;
  - os testes que esperam a ordem fixa dos dez e "7 de 10 / dos agentes desta tela" passam a montar a tela pelo `catalogo` da resposta (com até 10 no catálogo, os textos continuam os de hoje);
  - "agente fora da lista": passa a usar `outros` e o texto "…de agente que não está no catálogo";
  - a conferência de layout continua exigindo exatamente 10 cartões, agora também com 15 no catálogo, em 1920×1080 e 1366×768, com a faixa nova e com os complementos mais longos de cada estado;
  - novos: resposta sem `catalogo` cai no estado de erro; atividade desligada com `catalogo`; faixa "Últimos 30 dias" em cada estado da proposta (normal, zero, horas `null` com `execucoes > 0`, sem a chave, dado antigo); `sem_fator` verdadeiro e falso; "8 de 15" e "15 no time · 10 na tela"; prioridade e estabilidade das 10 posições (manhã zerada, agente de fora começa a rodar, dois ao mesmo tempo, 11 rodando, sem `ordem_30d`); catálogo que muda entre leituras; nome de agente com sinais de HTML aparece como texto; nome com 40 caracteres e apoio com 60 terminam em "…" sem quebrar o layout, com o nome inteiro no `aria-label`; `prefers-reduced-motion`;
  - **"rodando fora da tela" (R4):** 12 rodando de 15 mostra "● 2 rodando fora da tela"; agente com duas execuções conta 1; `outros.rodando > 0` não muda N; some quando N volta a zero; não aparece com dado antigo, com a atividade desligada nem com 10 agentes no catálogo.
- `atividade.spec.js` e `qa-atividade.spec.js`:
  - os dados simulados passam a trazer `catalogo`, `estimativa` e `estimativa_seg`; a tela não multiplica mais (o teste prova usando um fator que não bate com a conta antiga);
  - "Como calculamos" vem do `catalogo`;
  - os casos `agente-novo` e `qz-desconhecido` viram casos de pendente (cartão no fim, alerta, fora da estimativa);
  - novos: faixa do pendente com 1, com 3 e com 5 códigos, com e sem o tipo `pendente` em `alertas.limite`; quantidade de execuções ao lado de cada código; **administrador vê o caminho do arquivo e o comando, gestor não vê nenhum dos dois e vê "avise um administrador do painel"**; comando com o código quando há 1 pendente e com `'código'` quando há 2 ou mais; tipo `pendente` com menos de 5 pendentes aparece na faixa de volume com a frase própria; papel sem fator com 0, 1, 2 e 3 códigos; agente inativo (aposentado) com e sem execução no período; agente piloto aparece igual ao aprovado; **`dono`, `versao` e `ciclo` do `catalogo` não aparecem em lugar nenhum da página** (texto e atributos), usando valores inconfundíveis nos dados simulados; Registro aberto direto usa o `catalogo` da primeira página; resposta sem `catalogo`; ⚠ na aba Fluxo com pendente.

## 9. Pontos em aberto

1. **Gancho do plugin (NV1, R5):** ele filtra pelo prefixo `time-de-produto:` ou tem lista fixa dos dez? Não foi possível ver daqui (outro repositório). Se tiver lista, agente novo só envia aviso depois de atualizar o plugin. Se mandar outros tipos de agente (como `general-purpose`, que passa no formato), eles ocupam os 5 lugares de pendente e entram nos totais públicos. A confirmar com quem mantém o plugin; não impede o backend de começar.
2. **Diferenças entre o `requisitos.md` versão 2 e este contrato** (para o Product Owner ajustar; os requisitos não foram editados):
   - **CA-10:** diz que entre 14:20 e 14:59 os números são idênticos e que mudam "na primeira leitura depois das 15:00". Pelo contrato, sem agendador a foto avança no primeiro aviso (ou abertura da gestão) **depois** da hora cheia. Então: (a) a mudança pode chegar às 15:07, não às 15:00; (b) entre 14:20 e 14:59 os números podem mudar **uma** vez, se a foto das 14:00 ainda não tinha sido gravada, mas nunca incluem a execução das 14:20. O que o contrato garante: no máximo uma mudança por hora cheia, e nada que terminou depois do início da hora entra.
   - **CA-48:** diz que a ordem de uso fica idêntica depois de aplicar a lista. Pelo contrato (3.6), os números ficam idênticos, mas a ordem é filtrada na leitura: agente aposentado some dela na hora e agente novo entra no fim. A ordem relativa dos demais não muda.
   - **CA-09:** falta a exceção do mínimo: com menos de 10 concluídas a TV mostra "—" e a gestão mostra as horas. E o período da foto termina no início da hora, não em "agora"; o CA já cobre isso com "nada mudou depois da última foto".
   - **CA-51 a CA-53:** já atualizados pelo Product Owner (requisitos versão 4) para a regra por concluídas (3.5), confirmada pelo dono em 18/12/2026.
   - **CA-61:** "sem conexão há mais de 5 minutos"; a página marca dado antigo com 5 minutos **ou mais** (README). Diferença de um instante; vale a regra que a página já tem.
   - **CA-39, CA-60, CA-63, CA-80 e RNF-06:** "desativado" passa a ser `aposentado`; o arquivo usa `ciclo` no lugar de ativo/inativo; `dono` e `versao` entram na lista do que a página pública não recebe; o CA-63 ganha os casos de `ciclo`, `dono` e `versao` inválidos.
   - **CA-46, CA-47, CA-49, CA-50, CA-58, CA-59, CA-60 e CA-62:** batem com o contrato.
3. **Texto da quantidade de execuções na faixa do pendente (R1):** **resolvido.** O UX/UI fez o mockup v2 e o dono aprovou: "· 4 execuções" / "· 1 execução" (4.1).
4. **`pg_cron`:** não sei se está ligado no projeto (o `conferir_labdame.sql`, item 8e, mostra). O desenho não depende dele. A página de preços do Supabase não lista preço próprio para a extensão (consulta em 18/12/2026, supabase.com/pricing); a confirmar antes de ligar.
5. **Governança, valores dos dez agentes de hoje:** qual é a área dona de cada um e a versão de cada um? Entram vazios até o dono do painel informar (um PR no arquivo do catálogo resolve depois). Também a confirmar: todos entram como `aprovado`, ou algum é `piloto`?
6. **O que é "versão do agente":** o contrato assume o formato `1.2.3`, igual ao da versão do plugin. Se o plugin não numera cada agente, o campo guarda a versão do plugin em que o agente foi aprovado ou mudou pela última vez. A confirmar com quem mantém o plugin.
7. **Dono obrigatório?** Hoje é opcional, para a migration não inventar áreas. Para a governança, recomendo tornar obrigatório para `piloto` e `aprovado` depois que os dez estiverem preenchidos (mudança pequena, em migration futura).
8. **Tela do registro de governança** (dono, versão, ciclo na gestão): fora desta entrega; exige mockup e aprovação. Sugestão de item de backlog para o Product Owner.
9. **Faixas `[a-z]` da expressão no Postgres do projeto**, com o agrupamento (collation) em uso: os testes de formato confirmam (parecer, "O que não consegui verificar").
