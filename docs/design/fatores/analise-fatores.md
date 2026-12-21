# Análise padronizada dos fatores de horas, por papel (BL-029)

- **Versão:** 2, de 21/12/2026. Autor: Cientista de dados. Substitui a versão 1, do mesmo dia, que recomendava manter os fatores antigos.
- **Situação:** decidido pelo dono do painel em 21/12/2026 (opção A: um fator por família de entrega). Este documento registra a regra e as contas. A troca dos números em `time_agentes/catalogo_agentes.sql`, o registro em `docs/adr/`, o `backlog.md` e o texto da tela são feitos por outros papéis; nenhum desses arquivos foi alterado por esta análise.
- **Origem:** decisão D16 (`docs/design/monitor-horas/requisitos.md`), item BL-029 do `backlog.md`, ADR 0003, ADR 0004 e ADR 0005 (`docs/adr/0005-fator-por-familia-de-entrega.md`, que registra esta decisão).
- **Contas:** `docs/design/fatores/faixas_referencia.py` (Python 3, só biblioteca padrão). Rodar `python3 docs/design/fatores/faixas_referencia.py` refaz todos os números das seções 4, 5, 6 e 8.

## Resposta curta

**Cada papel passa a usar o fator da sua família de entrega: 60 para quem entrega documento, 40 para quem entrega código e 50 para quem entrega as duas coisas.** O Cientista de dados, que não tinha fator, passa a ter 50. Agente novo recebe o fator da sua família ao entrar no catálogo.

Os três números são **premissa**, não medição: saem de ritmos de referência de trabalho humano e de agente, com incerteza de pelo menos "vezes ou dividido por 3". Isso basta para o único uso da estimativa, que é dar a **ordem de grandeza** do uso da ferramenta. Ela não serve para calcular economia de horas nem retorno.

O total da tela vai mudar no dia da troca sem que nada tenha acontecido no trabalho. O tamanho da mudança depende de quais papéis concentram as horas de execução, e isso só o banco sabe: em cenários hipotéticos fica entre 30% para menos e 70% para mais, sempre dentro da mesma ordem de grandeza (seção 6).

Neste documento, cada afirmação importante traz um rótulo: **Fato** (conferido no repositório), **Informado pelo dono** (dito pelo dono do painel em 21/12/2026, sem registro no repositório que eu pudesse conferir), **Decisão** (tomada pelo dono do painel em 21/12/2026), **Premissa** (assumido, sem medição), **Estimativa** (conta mostrada) ou **Pergunta** (só o dono sabe).

## 1. A pergunta, a decisão e o que mudou desde a versão 1

- **Quem decide:** o dono do painel.
- **O que decidiu:** que número vai no campo `fator` de cada papel em `time_agentes/catalogo_agentes.sql`, e que número recebe um papel novo.
- **Para que serve a estimativa (Informado pelo dono):** a "Horas de uma squad humana" serve **só para ordem de grandeza**, para dimensionar o uso da ferramenta. Não é base para economia de horas nem para retorno. Não mede ninguém e nunca é calculada por pessoa (Fato: README e ADR 0003).

A versão 1 recomendava manter os nove fatores antigos até uma calibração com amostra. Três informações do dono mudaram a recomendação:

1. **O uso é só ordem de grandeza.** Para esse uso, a precisão da faixa de referência já basta, e uma amostra de 25 horas de avaliação seria esforço sem decisão que dependa dela.
2. **Os fatores antigos não vinham de medição** (seção 3). O argumento da versão 1, de não trocar números com alguma origem em julgamento sobre execuções reais por números de premissa, deixou de valer: os antigos também eram premissa, e sem método escrito.
3. **O dono avalia que os fatores entre papéis deveriam ficar mais próximos.** A análise concorda: não há nada no repositório que sustente uma diferença de 5 vezes entre dois papéis que entregam documento.

## 2. Definição exata do fator

**Fator do papel = horas humanas equivalentes ÷ horas de execução concluída do agente**, as duas somadas sobre o mesmo conjunto de execuções do papel.

### 2.1 O que conta como duração do agente (Fato, conferido no código)

Fonte: `supabase/migrations/20261215f_time_agentes_catalogo.sql` (funções `receber_aviso` e a da foto dos 30 dias) e `time_agentes/LEIAME.md`, "Caminho do aviso".

- A duração de uma execução é o tempo de relógio entre o servidor receber o aviso de **início** (evento `SubagentStart` do Claude Code) e o aviso de **fim** (`SubagentStop`), em segundos inteiros, pelo relógio do servidor (`duracao_s`).
- Só entram na estimativa as execuções com resultado **`ok`** (concluídas). As que falharam, foram interrompidas ou ficaram "sem sinal" contam em "Horas de trabalho dos agentes", mas não na estimativa (`sum(duracao_s * fator) filter (where s = 'ok')`).
- Período: execuções **iniciadas** nos últimos 30 dias. Papel sem fator e agente não cadastrado ficam fora da soma.
- Essa duração **inclui** tudo o que acontece dentro da execução: o agente lendo arquivos, escrevendo, rodando testes e comandos, buscando na internet e também o tempo parado esperando alguém autorizar uma ação.
- Ela **não inclui**: o tempo da conversa principal (quem orquestra os agentes), o tempo da pessoa que pede, lê e aprova, e as execuções não concluídas.
- "Concluída" quer dizer que o agente terminou sem erro. **Não** quer dizer que a entrega foi aceita. Um agente chamado de novo para corrigir uma ressalva gera outra execução, que também soma.
- Agente retomado depois do fim vira uma execução nova. Dois agentes rodando ao mesmo tempo somam as duas durações.

### 2.2 O que conta como hora humana equivalente (Premissa; confirmação pendente, seção 10)

O código não define isso. A definição usada nesta análise, igual para todos os papéis:

> O tempo de trabalho focado que **uma pessoa** de nível pleno naquele papel, que já conhece o projeto e trabalha **sem IA**, levaria para produzir a mesma entrega, com a mesma qualidade.

- **Entra:** ler o que for preciso para a tarefa, produzir (texto, código, configuração), conferir o próprio trabalho (rodar testes, reler).
- **Não entra:** reuniões, espera por aprovação, interrupções, o tempo de quem pede e revisa, e a revisão feita por outro papel. O trabalho do QA e da Segurança já aparece nas execuções deles; contar de novo seria somar duas vezes.
- **Unidade:** pessoa-hora. "Squad humana" é o nome do bloco na tela; a soma é de pessoas-hora dos vários papéis, e não o prazo de calendário de uma equipe.
- **Bruto, não líquido:** a estimativa diz quanto trabalho humano a entrega representa. Não desconta o tempo que as pessoas gastam pedindo, lendo e corrigindo o que o agente fez. Por isso ela **não é economia de horas**, o que combina com o uso definido pelo dono.

### 2.3 Duas consequências da definição

1. **O fator depende da velocidade do agente.** Se o modelo fica mais rápido, a mesma entrega dura menos, e o fator certo sobe. Se o agente passa a esperar mais por autorizações, a duração cresce e o fator certo cai. O fator vale para uma configuração (modelo, versão do plugin, modo de permissão), não para sempre.
2. **A conta do painel é soma de durações × fator.** O fator coerente com essa conta é a **razão das somas** (total de horas humanas ÷ total de horas de execução), e não a mediana nem a média das razões execução a execução. Isso só importa se um dia houver calibração com amostra (seção 8).

## 3. De onde vinham os fatores antigos

- **Informado pelo dono:** os nove fatores antigos (22, 115, 63, 80, 36, 52, 31, 60, 75) foram uma **estimativa inicial feita pelo Claude numa conversa anterior, sem medição**. Não houve calibração com estimativas manuais do painel antigo.
- **Fato:** o texto "Como calculamos" da tela (`TEXTO_ESTIMATIVA` em `docs/app.js`) e o Contexto do ADR 0004 dizem que os fatores foram calibrados pela mediana das estimativas manuais do painel antigo. Pelo que o dono informou, **esse texto está errado**. O ADR 0004 já traz uma nota de 21/12/2026 com a correção. A correção da tela é do UX/UI e do Dev Frontend (seção 11).
- **Consequência:** os fatores antigos eram premissa, como os novos. A diferença é que os novos têm método escrito, entradas declaradas e script que refaz a conta, e os antigos não. As diferenças entre papéis nos valores antigos (por exemplo, Product Owner 22 e Go-to-market 115, os dois de documento) não têm base que se possa conferir.

## 4. A regra de família

### 4.1 A regra (Decisão)

| Família de entrega | Fator | Papéis |
|---|---|---|
| Documento | **60** | Product Owner, Go-to-market, Arquiteto, UX/UI, Segurança/LGPD |
| Código | **40** | Dev Backend/DBA, Dev Frontend, DevOps |
| Misto | **50** | QA, Cientista de dados |

Todo papel da mesma família tem o mesmo fator. A regra **não distingue papéis da mesma família**, de propósito: não existe dado que sustente a distinção.

### 4.2 Como os três números são calculados

1. **Dois ritmos na mesma unidade** (palavras de documento pronto, ou linhas de código pronto e testado), cada um com mínimo e máximo: o ritmo humano por hora de trabalho focado e o ritmo do agente por hora de execução concluída. Os dois já incluem ler, produzir e conferir.
2. **Faixa:** mínimo = ritmo mínimo do agente ÷ ritmo máximo humano; máximo = ritmo máximo do agente ÷ ritmo mínimo humano.
3. **Centro:** a média geométrica dos dois extremos (a raiz do produto), porque a incerteza aqui é de "vezes", não de "mais ou menos". Na família mista, o centro é a média geométrica dos centros das outras duas, e a faixa vai do menor mínimo ao maior máximo.
4. **Arredondar** o centro para 1 algarismo significativo (63 vira 60). Mais do que isso seria fingir precisão.

**Entradas (todas são Premissa):**

| Entrada | Mínimo | Máximo | Base |
|---|---|---|---|
| Humano, documento pronto | 150 palavras/h | 500 palavras/h | Regra prática de redação técnica (algumas horas por página nova, contando pesquisa e revisão) até o ritmo de quem domina o assunto. |
| Humano, código pronto e testado | 15 linhas/h | 50 linhas/h | Números de produtividade da literatura de engenharia de software para a etapa de codificação com teste. |
| Agente, documento pronto | 10.000 palavras/h | 30.000 palavras/h | Experiência geral com agentes deste tipo (um documento de 2 a 4 mil palavras em 8 a 15 minutos). **Não medido neste time.** |
| Agente, código pronto e testado | 600 linhas/h | 2.500 linhas/h | Experiência geral (150 a 600 linhas com testes em 10 a 20 minutos). **Não medido neste time.** |

As referências humanas foram citadas de memória, sem consulta às fontes; antes de qualquer uso fora do time, precisam ser conferidas. Os ritmos do agente são a parte mais fraca.

**Resultado (Estimativa; saída do script):**

| Família | Mínimo | Centro | Máximo | Fator (centro arredondado) |
|---|---|---|---|---|
| Documento | 20 | 63,2 | 200 | 60 |
| Código | 12 | 44,7 | 167 | 40 |
| Misto | 12 | 53,2 | 200 | 50 |

Conta, na família documento: 10.000 ÷ 500 = 20; 30.000 ÷ 150 = 200; centro = raiz de (20 × 200) = 63,2.

A faixa cobre uma diferença de 10 a 17 vezes entre o mínimo e o máximo. **Essa é a incerteza de cada fator**: o valor certo de um papel pode ser cerca de 3 vezes maior ou 3 vezes menor que o adotado. A diferença entre as famílias (40, 50, 60) é bem menor que essa incerteza: ela registra a direção indicada pelas premissas, e não uma diferença medida.

### 4.3 Como classificar um papel novo

Quem classifica: o Cientista de dados, como parte do cadastro do papel no catálogo (Decisão). A classificação usa a descrição do agente no plugin (o que ele entrega e que ferramentas usa), e responde a duas perguntas:

- **Pergunta 1. O que o papel entrega, na maior parte das vezes?**
  - (a) Texto para pessoas lerem e decidirem: requisito, decisão, especificação, desenho de tela, parecer, plano, relatório.
  - (b) Arquivo que a máquina executa: código, migração de banco, configuração, esteira de publicação, teste automatizado.
- **Pergunta 2. Para produzir essa entrega, o papel precisa escrever e rodar código ou testes como parte normal do trabalho?** Ler código não conta; rodar um comando de consulta ocasional também não.

| Pergunta 1 | Pergunta 2 | Família | Fator |
|---|---|---|---|
| (a) texto | não | documento | 60 |
| (b) arquivo executável | sim | código | 40 |
| (a) texto | sim | misto | 50 |
| as duas coisas em partes parecidas | qualquer | misto | 50 |

Exemplos com os papéis de hoje: o Arquiteto entrega decisão escrita e não precisa rodar nada, logo documento. O Dev Backend entrega migração e código com teste, logo código. O QA entrega um parecer, mas para escrevê-lo roda os testes, logo misto. O Cientista de dados entrega um relatório, mas para escrevê-lo escreve e roda scripts, logo misto.

**Se ficar em dúvida:**

1. Classificar como **misto (50)**. É o valor do meio: se a família certa for outra, a diferença é de 10 pontos (20% a 25% do fator), muito menor que a incerteza de qualquer fator.
2. Anotar a dúvida e o motivo na seção 9 deste documento.
3. Enquanto a dúvida durar, o papel entra com 50, e não sem fator: o ADR 0005 (item 8) admite fator vazio só como exceção curta.
4. Rever depois das 10 primeiras execuções concluídas do papel, olhando o que ele de fato entregou nos PRs (pelo Git, sem consultar pessoa nem duração): se 7 ou mais das 10 entregas forem de um tipo só, o papel vai para essa família; senão, fica em misto.

A classificação dos dez papéis atuais foi decidida pelo dono (seção 4.1). A do UX/UI e a da Segurança/LGPD são as menos óbvias (o primeiro pode entregar protótipo em código; a segunda pode rodar verificações): ficam em documento pela decisão, e a diferença para misto seria de 60 para 50.

## 5. Tabela final: fator anterior e fator novo, por papel

Fator anterior: **Fato** (`time_agentes/catalogo_agentes.sql`, lido em 21/12/2026, antes da troca). Família e fator novo: **Decisão**. Faixa: **Estimativa** (seção 4.2).

| Papel | Família | Fator anterior | Fator novo | Novo ÷ anterior | Faixa de incerteza do novo |
|---|---|---|---|---|---|
| Product Owner | documento | 22 | **60** | 2,73 | 20 a 200 |
| Cientista de dados | misto | sem fator | **50** | passa a entrar na soma | 12 a 200 |
| Go-to-market | documento | 115 | **60** | 0,52 | 20 a 200 |
| Arquiteto | documento | 63 | **60** | 0,95 | 20 a 200 |
| UX/UI | documento | 80 | **60** | 0,75 | 20 a 200 |
| Dev Backend/DBA | código | 36 | **40** | 1,11 | 12 a 170 |
| Dev Frontend | código | 52 | **40** | 0,77 | 12 a 170 |
| QA | misto | 31 | **50** | 1,61 | 12 a 200 |
| Segurança/LGPD | documento | 60 | **60** | 1,00 | 20 a 200 |
| DevOps | código | 75 | **40** | 0,53 | 12 a 170 |

- A distância entre o maior e o menor fator cai de 5,2 vezes (115 ÷ 22) para 1,5 vez (60 ÷ 40).
- Todos os nove fatores anteriores estavam dentro da faixa da sua família. A troca não corrige um erro demonstrado: ela substitui números sem método por números com método, e remove diferenças entre papéis que não tinham base.
- Quatro papéis mudam mais de 40%: Product Owner (sobe 2,7 vezes), QA (sobe 1,6 vez), Go-to-market e DevOps (caem quase pela metade).

## 6. Efeito esperado no total da tela

**Não dá para calcular o valor exato sem dados do banco.** O total é a soma, papel a papel, de horas de execução concluída × fator. O efeito da troca depende de como essas horas se dividem entre os papéis, e essa divisão não está no repositório. Esta análise não teve acesso ao banco.

O que dá para afirmar (Estimativa; saída do script):

- **Limites.** Sem contar o Cientista de dados, o novo total fica entre 0,52 e 2,73 vezes o anterior. Esses extremos só aconteceriam se todas as horas fossem de um único papel (Go-to-market ou Product Owner).
- **Direção.** Não é possível dizer de antemão se sobe ou desce. Puxam para cima: Product Owner, QA e o Cientista de dados (que antes contava zero). Puxam para baixo: Go-to-market, DevOps, Dev Frontend e UX/UI. Arquiteto, Segurança/LGPD e Dev Backend quase não mudam.
- **Ordem de grandeza em cenários hipotéticos.** As distribuições abaixo são inventadas para mostrar a sensibilidade; nenhuma é a distribuição real.

| Cenário hipotético de horas de execução | Novo total ÷ anterior |
|---|---|
| Horas iguais nos 9 papéis que já tinham fator, zero no Cientista de dados | 0,88 (12% menor) |
| Horas iguais nos 10 papéis | 0,97 (3% menor) |
| Go-to-market com metade das horas, o resto igual entre os outros | 0,69 (31% menor) |
| DevOps com metade das horas | 0,74 (26% menor) |
| Dev Backend com metade das horas | 1,02 (2% maior) |
| QA com metade das horas | 1,18 (18% maior) |
| Product Owner com metade das horas | 1,41 (41% maior) |
| Cientista de dados com metade das horas | 1,72 (72% maior) |

**Leitura:** em qualquer divisão de horas que não seja dominada por um único papel, o total muda algumas dezenas de por cento, para um lado ou para o outro, e continua na mesma ordem de grandeza. Como o uso é ordem de grandeza, a leitura do número não muda.

**O que vai aparecer na tela.** Trocar um fator recalcula os 30 dias inteiros (D13). No dia da troca, o total dá um salto, para cima ou para baixo, sem que o volume de trabalho tenha mudado. Convém avisar quem acompanha o painel.

**Para saber o valor exato (opcional).** O dono do painel pode rodar a consulta abaixo no SQL Editor, antes da troca: só lê, e só devolve totais por papel, sem pessoa, apelido ou projeto. Multiplicando `horas_execucao` de cada papel pelo fator anterior e pelo novo, sai o efeito exato. Esta consulta não foi executada por mim: não tenho, nem devo ter, acesso ao banco de produção.

```sql
-- Só leitura. Totais por papel, execuções concluídas dos últimos 30 dias
-- (a mesma janela da estimativa da tela).
select e.agente,
       count(*)                            as concluidas,
       round(sum(e.duracao_s) / 3600.0, 1) as horas_execucao
  from time_agentes.execucoes e
 where e.situacao = 'ok'
   and e.inicio >= now() - interval '30 days'
 group by e.agente
 order by horas_execucao desc;
```

## 7. Quando revisar

Como o uso é ordem de grandeza, a regra não pede recalibração periódica. Proposta do Cientista de dados (confirmação pendente, seção 10):

- **Papel novo no catálogo:** classificar pela seção 4.3 antes de entrar; registrar na seção 9.
- **Papel que mudou de tipo de entrega** (por exemplo, um papel de documento que passa a entregar código): reclassificar.
- **Troca do modelo dos agentes ou versão principal nova do plugin:** rever os ritmos do agente da seção 4.2. Só trocar os fatores se o centro arredondado de alguma família mudar, isto é, se o ritmo mudar cerca de 20% ou mais de forma sustentada. Mudança menor não altera o número arredondado.
- **Mudança no modo de permissão** que aumente ou reduza muito o tempo parado dentro das execuções: mesma conferência.
- **Mudança no uso da estimativa.** Se o número passar a sustentar conta de economia de horas, retorno, preço, meta ou comparação entre projetos, a regra de família **deixa de bastar** e a calibração com amostra da seção 8 passa a ser necessária **antes** desse uso.
- Sem nenhum desses eventos, uma conferência rápida por ano (reler as premissas da seção 4.2 e rodar o script).

## 8. Conferência opcional com amostra (antiga Fase B)

**Decisão:** a amostra às cegas **não é necessária para o uso atual**. Fica descrita aqui para o caso de a estimativa passar a ter outro uso (seção 7).

1. **Amostra.** Por papel, 30 execuções concluídas, sorteadas, dos últimos 30 a 90 dias (ou todas, se houver menos de 30). Sortear dentro de três faixas de duração (curtas, médias, longas), porque as longas pesam mais na soma.
2. **Avaliação às cegas.** Para cada execução, o avaliador vê **só a entrega** (o documento, o diff, o parecer) e o pedido. **Não vê a duração nem o fator em uso.** Responde, pela definição da seção 2.2: horas mais prováveis, mínimo e máximo. Dois avaliadores por papel quando possível; pelo menos um deles exerce ou já exerceu o papel.
3. **Âncora.** Por família, de 3 a 5 tarefas feitas de verdade por uma pessoa, com o tempo cronometrado. Serve para corrigir o viés conhecido de quem estima o próprio tempo (em geral, para menos).
4. **Combinar.** Fator = soma das horas humanas mais prováveis ÷ soma das durações (razão das somas, com o peso de cada faixa de duração).
5. **Faixa de incerteza.** Intervalo de 90% por reamostragem (bootstrap: sortear de novo as execuções da amostra, com reposição, 10.000 vezes, com semente fixa, e ver onde ficam 90% dos resultados). Informar sempre o número de execuções.
6. **Quando trocar.** Só trocar o fator em uso se a faixa de 90% da amostra não contiver o valor em uso e a diferença passar de 20%.

**Estimativa de precisão** (saída do script; **Premissa:** a razão horas ÷ duração varia entre execuções com coeficiente de variação 1,0, isto é, desvio-padrão do tamanho da média):

| Execuções por papel | Faixa de 90% aproximada |
|---|---|
| 15 | ±43% |
| 30 | ±30% |
| 50 | ±23% |
| 100 | ±16% |

**Custo e cuidados.** Cerca de 5 minutos por execução avaliada; com 30 por papel e 10 papéis, cerca de 25 horas por avaliador. O banco guarda a duração, mas não guarda o pedido nem a entrega (de propósito, por privacidade), então a amostra teria de ser montada daqui para a frente. Juntar a entrega com a duração aproxima a execução de quem a rodou, e o painel proíbe usar esses números para avaliar pessoas: **antes de qualquer coleta, passar pela revisão de Segurança e LGPD.**

## 9. Registro das classificações

| Data | Papel | Família | Fator | Papel de quem classificou | Observação |
|---|---|---|---|---|---|
| 21/12/2026 | Product Owner | documento | 60 | Dono do painel (opção A) | |
| 21/12/2026 | Go-to-market | documento | 60 | Dono do painel (opção A) | |
| 21/12/2026 | Arquiteto | documento | 60 | Dono do painel (opção A) | |
| 21/12/2026 | UX/UI | documento | 60 | Dono do painel (opção A) | Pode entregar protótipo em código; ver seção 4.3. |
| 21/12/2026 | Segurança/LGPD | documento | 60 | Dono do painel (opção A) | Pode rodar verificações; ver seção 4.3. |
| 21/12/2026 | Dev Backend/DBA | código | 40 | Dono do painel (opção A) | |
| 21/12/2026 | Dev Frontend | código | 40 | Dono do painel (opção A) | |
| 21/12/2026 | DevOps | código | 40 | Dono do painel (opção A) | |
| 21/12/2026 | QA | misto | 50 | Dono do painel (opção A) | |
| 21/12/2026 | Cientista de dados | misto | 50 | Dono do painel (opção A) | Primeiro fator do papel. |

Papel novo: acrescentar uma linha, com as respostas às duas perguntas da seção 4.3 na observação.

**Quem classificou é registrado sempre pelo papel** (por exemplo, "Cientista de dados" ou "Dono do painel"), **nunca pelo nome de uma pessoa**: este arquivo fica no histórico do Git. A mesma regra vale para a observação.

A família de cada agente também é um campo do catálogo (`familia`, em `time_agentes/catalogo_agentes.sql`, criado pela migration `20261215g_time_agentes_familia.sql`). Esta tabela guarda o motivo da classificação; o valor em uso é o do catálogo, e os dois precisam coincidir.

## 10. Limitações

- **Sem dados medidos.** Os três fatores vêm de premissas. São uma referência de ordem de grandeza, e não uma medida.
- **Incerteza de cada fator:** cerca de 3 vezes para mais ou para menos (seção 4.2). Se todos estiverem errados na mesma direção, o total erra na mesma proporção.
- **A regra apaga diferenças reais entre papéis da mesma família**, se existirem. Exemplo: o Go-to-market pesquisa na internet, o que para uma pessoa é lento; o fator certo dele pode ser maior que o do Product Owner. Sem amostra, não dá para saber.
- **A família é uma simplificação.** O QA e o Cientista de dados rodam testes e scripts, e o tempo de máquina é igual para o agente e para a pessoa, o que puxa o fator certo para baixo. A regra não capta isso.
- **Fator fixo supõe proporcionalidade.** A conta assume que uma execução duas vezes mais longa vale duas vezes mais horas humanas. Um agente que demora porque ficou esperando autorização, ou porque errou e refez, não entregou o dobro.
- **"Concluída" não é "aceita".** Execuções de retrabalho somam horas humanas como as demais.
- **Estimativa bruta.** Não desconta o tempo humano de pedir, revisar e corrigir. Não deve ser lida como horas economizadas.
- **Efeito no total não calculado.** Os cenários da seção 6 são hipotéticos.

**O que mudaria a conclusão:** um uso novo para a estimativa (seção 7), ou os totais por papel mostrarem que um único papel concentra quase todas as horas. Nesse segundo caso, o total passa a depender de um fator só, e vale conferir esse papel com mais cuidado.

## 11. Decisões

### Tomadas pelo dono do painel em 21/12/2026

1. **Uso da estimativa:** só ordem de grandeza, para dimensionar o uso. Não serve para economia de horas nem para retorno.
2. **Fator por família de entrega (opção A):** documento 60, código 40, misto 50, com a classificação da seção 4.1. Substitui os nove fatores antigos.
3. **Cientista de dados:** passa a ter fator 50.
4. **Agente novo:** recebe o fator da sua família ao entrar no catálogo; a classificação é feita pelo Cientista de dados como parte do cadastro. Isso muda a regra do ADR 0004 (que deixava o agente novo sem fator); a mudança está no ADR 0005.
5. **Amostra às cegas (antiga Fase B):** não é necessária para o uso atual; fica como conferência opcional.
6. **Origem dos fatores antigos:** estimativa inicial do Claude, sem medição. O texto "Como calculamos" da tela está errado nesse ponto e será corrigido. Com isso, a pergunta da versão 1 sobre onde estariam as estimativas manuais do painel antigo deixa de existir.

### Pendentes

1. **Definição de hora humana equivalente** (seção 2.2): o dono confirma? Em especial: uma pessoa de nível pleno, que conhece o projeto, sem IA, sem contar reunião, espera nem a revisão feita por outro papel. Não muda os fatores; muda o que o texto da tela pode afirmar.
2. **Quando revisar** (seção 7): o dono confirma a lista de eventos e a conferência anual?
3. **Totais por papel** (consulta da seção 6): o dono quer rodar antes da troca, para saber o tamanho exato do salto no total? É opcional.

## 12. Encaminhamentos

- **Dev Backend:** trocar os dez valores de `fator` em `time_agentes/catalogo_agentes.sql` pelos da seção 5; o dono aplica.
- **Arquiteto:** a regra está no ADR 0005. Dois pontos a alinhar com este documento: o Contexto do ADR diz que as estimativas do painel antigo "não foram guardadas" (pelo que o dono informou, não houve calibração com elas); e o item 11 dá a calibração com amostra como não decidida (o dono decidiu que é opcional para o uso atual).
- **Product Owner:** atualizar o BL-029 no `backlog.md` com o resultado; decidir se quem acompanha o painel é avisado do salto no total (seção 6).
- **UX/UI e Dev Frontend:** corrigir o texto "Como calculamos" (`TEXTO_ESTIMATIVA` em `docs/app.js`). Sugestão de conteúdo, a redação é deles: os fatores são uma referência por tipo de entrega (documento, código ou misto), sem medição neste time; a estimativa indica ordem de grandeza e não é economia de horas.
- **Segurança e LGPD:** nada agora. Só entra se a conferência opcional da seção 8 for feita um dia.
- **Dados pessoais usados nesta análise:** nenhum. Não houve leitura de banco, de extração nem de registro de sessão.
