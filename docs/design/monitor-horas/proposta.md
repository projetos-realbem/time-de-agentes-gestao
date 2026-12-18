# Monitor: os cinco números da Atividade

Proposta de UX/UI, 18/12/2026, versão 4. Mockups (abrem direto no navegador, dados fictícios):

- `docs/design/monitor-horas/mockup.html`: o monitor, tema escuro, 1920×1080;
- `docs/design/monitor-horas/mockup-gestao-pendente.html`: a aba Fluxo da gestão, com o aviso de agente não cadastrado e o texto de papel sem fator.

Ainda não implementado. **Nenhuma das mudanças da versão 4 vai para o código sem o OK do dono nos dois mockups.**

**Situação:**

- O dono escolheu a **Opção A**, com a faixa "Últimos 30 dias" em cinco blocos separados. O mockup traz um "antes × depois".
- Para os novos agentes, a grade mantém **10 posições fixas**, ocupadas por quem está rodando e pelos mais usados. Os outros ficam escondidos.
- O **total de agentes do time aparece** em "Agentes usados hoje: 8 de 15".
- A grade que cresce e as opções B e C ficam registradas como descartadas.
- **Versão 4 (decisões do dono em 18/12):** "● N rodando fora da tela" com mais de 10 rodando; horas e estimativa com "—" abaixo de 10 execuções concluídas; texto genérico para papel sem fator, na TV e na gestão; aviso de agente não cadastrado só na gestão; conferência dos limites de 40 e 60 caracteres no cartão. Detalhes nas seções "Estados novos da versão 4", "Limites do catálogo no cartão do monitor" e "Gestão: agente não cadastrado e papel sem fator".

## Pedido

O dono quer levar para o Modo monitor (`docs/monitor.html`) cinco números que hoje só aparecem na aba Atividade da gestão (`fileiraAtividade` em `docs/app.js`):

1. Execuções
2. Concluídas, com "95% das que terminaram"
3. Não concluídas, com "Falhou 0 · Interrompidas 1 · Sem sinal 4"
4. Horas de trabalho dos agentes, com a média por execução
5. Horas de uma squad humana (estimativa)

Ficam de fora "Agentes no time", porque a grade já mostra os agentes, e "Rodando agora", porque o cartão do agente já acende. Os cinco números podem ter menos destaque que a grade, mas precisam dar para ler na TV, sem rolagem em 1920×1080 nem em 1366×768.

## Decisões para o dono confirmar (em ordem de importância)

1. ~~Opção A, B ou C~~: **A escolhida** pelo dono em 18/12.
2. **Prioridade das 10 posições:** rodando, depois execuções de hoje, depois 30 dias, depois ordem do fluxo. A ordem é estável: montada na ordem do fluxo às 4h, e quem entra ocupa a vaga de quem saiu. Detalhes na seção "Novos agentes".
3. **Onde fica o total do time:** recomendo "Agentes usados hoje: **8 de 15**", com o complemento "15 no time · 10 na tela".
4. **Tirar o número do canto do cartão.**
5. ~~Opcional: "● N rodando fora da tela"~~: **decidido pelo dono em 18/12**, só quando houver agente do catálogo rodando sem cartão. Ver "Estados novos da versão 4".
6. **Período: últimos 30 dias, o mesmo para os cinco números.** É o mesmo número da aba Atividade, que abre em 30 dias, e não fica em zero de manhã. Somando muitas execuções, também não dá para deduzir quanto durou uma execução específica; com "hoje", daria, e a vitrine evita justamente isso. O grupo "Hoje" continua contando o dia.
7. **Retirar o cartão "Rodando agora" do grupo Hoje.** O motivo é o mesmo que o dono deu: o cartão do agente já acende. O grupo Hoje fica com "Execuções hoje" e "Agentes usados hoje". Na Opção A isso não abre altura, só largura (Hoje passa a ocupar 2/5 da faixa e Backlog 3/5). Se o dono quiser manter o cartão, o layout das três opções continua cabendo.

## As três opções (A escolhida; B e C descartadas)

| | A (escolhida) | B (descartada) | C (descartada) |
|---|---|---|---|
| Onde ficam os cinco números | Faixa nova de lado a lado, entre os totais e o rodapé | Coluna à direita da grade | Por agente, dentro de cada cartão; os totais, numa faixa enxuta embaixo |
| Destaque | Menor que a grade, como o dono pediu | Disputa atenção com a grade | O cartão vira um mini-relatório |
| O que muda no que já foi aprovado | Topo 8u para 6,5u; número do cartão 9u para 7u; números dos totais 10u para 8,5u | Cartões 23% mais estreitos: linha de apoio cortada, nomes quebram, "RODANDO · 2" pode não caber | Saem a linha de apoio e o "hoje" grande; o nome passa de 3,4u para 2,8u |
| O que o servidor publica | 9 totais | 9 totais | 9 números × 10 agentes |
| Revisão de segurança | Necessária (duração passa a ser pública) | Igual à A | Mais pesada (números por agente) |

**Por que a A:** é a que cumpre o pedido com menos destaque e muda menos a tela aprovada em 16/12. Ela preserva o foco do monitor, que é "quem está trabalhando hoje", e publica o mínimo. A C atende ao gosto do dono pelo cartão da gestão, mas transforma o monitor em relatório de 30 dias, deixa textos de 1,5u (cerca de 11,5 px em 1366×768) e expõe números por agente. Se o dono preferir a C, dá para chegar lá depois: o backend da A é um pedaço do da C.

## Opção A: especificação (versão 2)

`u` = 1% da altura útil numa tela 16:9, como no `monitor.css`: 10,8 px em 1920×1080 e 7,68 px em 1366×768. Tudo é medido em `u`, então a conta de altura vale igual nas duas resoluções. A diferença fica nos textos com mínimo em px (ver "Conferência").

### Estrutura (de cima para baixo)

| Faixa | v2 | v1 | Hoje em produção |
|---|---|---|---|
| Topo | 6,5u | 7u | 8u |
| Grade 5×2 | o resto (52,3u) | 52,6u | 58,2u |
| Totais (Hoje e Backlog) | 21u | 21u | 24u |
| **Últimos 30 dias (nova)** | **9,8u** | 8,2u | não existia |
| Rodapé | 3u | 3u | 3u |
| Espaço entre faixas | 1,2u | 1,2u | 1,4u |
| Margem da tela | 1,6u em cima, 1u embaixo, 2,4u dos lados | igual | igual |

**De onde veio o 1,6u a mais para a faixa (v1 para v2):**

- **Topo, de 7u para 6,5u (0,5u).** O topo tinha folga: a data e a situação somam 5,8u, e o título e o botão, 4,8u.
- **Número "hoje" dos cartões, de 7,5u para 7u (1,0u, 0,5u em cada fileira).** É o corte que menos se nota: continua sendo o maior número da tela, junto com os totais.
- **Folga que os cartões já tinham (0,1u).**

O que não foi mexido: o nome e a linha de apoio dos cartões, os totais de Hoje e Backlog (sem folga: 20,5u em 21u) e o rodapé.

Nos cartões, a área da situação fica em 0,6u + 3,6u (era 0,8u + 4u). Nos totais, o título fica em 2u e o número em 8,5u.

### Faixa "Últimos 30 dias" (cinco blocos)

- Sem a linha de borda em cima: o espaço entre as faixas e os próprios blocos já separam.
- À esquerda, numa coluna de 7u, o rótulo "ÚLTIMOS / 30 DIAS" em duas linhas, centralizado na altura (1,7u, peso 700, maiúsculas, `--m-texto-3`).
- Depois, **cinco blocos separados por 1,6u**, com larguras `.8fr .95fr 1.4fr 1.2fr 1.25fr`. Cada um é um mini-cartão: fundo `--m-cartao`, borda de 0,15u `--m-borda`, cantos de 1u e espaço interno de 0,9u em cima, 1,6u dos lados e 0,8u embaixo, o mesmo estilo dos cartões da grade.
- Dentro de cada bloco, de cima para baixo:
  - rótulo: 1,7u, peso 600, `--m-texto-2`;
  - 0,3u de espaço;
  - valor: 3,2u, peso 700, `--m-texto`;
  - complemento: 1,6u, `--m-texto-3`, em uma linha, com reticências se não couber.
- Altura do bloco: 0,9 + 2,04 + 0,3 + 3,36 + 1,92 + 0,8 + 0,3 (bordas) = **9,62u**, dentro dos 9,8u da faixa.
- **Destaque:** o valor tem 3,2u, contra 7u do número de cada agente e 8,5u dos totais do dia. Continua sendo o terceiro nível da tela.

### Conferência: cabe sem rolagem?

Altura (vale nas duas resoluções, porque é tudo em `u`):

| | Conta | Resultado |
|---|---|---|
| Altura fixa | 1,6 + 1 (margens) + 6,5 + 21 + 9,8 + 3 + 4 × 1,2 (espaços) | 46,7u |
| Grade | 100 − 46,7, menos 1,2u do espaço da linha de aviso vazia acima da grade (existe no produto) | 51,1u |
| Cartão (2 fileiras) | (51,1 − 1,6) ÷ 2 | **24,75u disponíveis** |
| Conteúdo do cartão | espaço interno 2,6 + borda 0,3 + nome 7,48 + apoio 2,96 + situação 4,2 + número 7 | **24,54u: cabe, com 0,2u de folga** |
| Com o aviso acima da grade aberto | a linha de apoio já some nesse caso (regra atual, `.com-faixa`) | cabe |
| Totais | 1,35 + 2,8 + 3,12 + 8,67 + 2,28 + 2,32 | 20,5u de 21u: cabe |
| Faixa | 9,62u de 9,8u | cabe |

Largura (onde as duas resoluções diferem, por causa do mínimo de 13 px):

| Bloco | Largura (1920) | Texto mais longo | 1920×1080 (1,6u = 17,3 px) | 1366×768 (1,6u = 12,3 px, sobe para 13 px) |
|---|---|---|---|---|
| Não concluídas | 39,5u | "Falhou 0 · Interrompidas 1 · Sem sinal 4" | cerca de 36u: cabe | cerca de 38u: cabe, justo |
| Squad humana | 35,3u | "Estimativa · exclui papéis sem fator" (36 caracteres; o antigo "Estimativa · sem o Cientista de dados" tinha 37) | cerca de 32u: cabe | cerca de 34u: cabe, justo |
| Horas dos agentes | 33,8u | "Horas de trabalho dos agentes" (1,7u) | cerca de 31u: cabe | cerca de 31u: cabe (1,7u = 13 px, não sobe) |

As larguras são estimadas pela largura média dos caracteres de `system-ui`. Se, na tela real, algum complemento passar, ele termina em "…", sem quebrar o layout. **O Dev Frontend deve conferir as duas resoluções** com os textos mais longos de cada estado e com o aviso acima da grade aberto.

### Textos

| Rótulo | Número | Complemento |
|---|---|---|
| Execuções | 102 | iniciadas no período |
| Concluídas | 95 | 95% das que terminaram (com menos de 10 terminadas: "Das 6 que terminaram") |
| Não concluídas | 5 | Falhou 0 · Interrompidas 1 · Sem sinal 4 (com zero: "Nenhuma") |
| Horas de trabalho dos agentes | 13 h 38 min | Média de 8 min por execução (menos de 10 concluídas: valor "—" e complemento "Aparece após 10 concluídas") |
| Horas de uma squad humana | 523 h | Estimativa · exclui papéis sem fator (menos de 10 concluídas: valor "—" e complemento "Estimativa · após 10 concluídas") |

- As horas usam o mesmo formato de `fDur` da gestão: "52 min", "13 h 38 min" e, a partir de 100 h, "523 h".
- "· exclui papéis sem fator" só aparece quando a vitrine manda `sem_fator` verdadeiro (algum papel sem fator, inclusive agente não cadastrado, teve execução concluída com duração no período). Quando não, o complemento é só "Estimativa". O texto não cita o papel, porque a vitrine não diz qual é (ADR 0004).
- No lugar do link "Como calculamos", que precisa de clique, entra uma frase fixa no rodapé, depois da frase que já existe: **"Squad humana: estimativa, duração × fator de cada papel."**

### Estados

| Situação | O que a faixa mostra |
|---|---|
| Normal | os cinco números, como acima |
| Zero no período | "0", "0" e "0"; as horas como "0 min"; números em `--m-texto-3`; complementos "Nenhuma no período", "—", "Nenhuma", "—", "Estimativa". Vale quando `execucoes` = 0, mesmo que as horas venham `null` |
| Menos de 10 concluídas (`execucoes` > 0 e horas `null`) | contagens normais; as duas horas com "—" em `--m-texto-3`, complementos "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas" |
| Carregando, falha na leitura ou servidor ainda sem esses números | a faixa fica no lugar, com "—" e "sem dados"; a tela não muda de forma |
| Atividade da vitrine desligada | igual a "sem dados". O motivo já aparece no aviso acima da grade ("A atividade dos agentes não está publicada agora."). O grupo Hoje continua sumindo como hoje |
| Sem conexão há mais de 5 min | os últimos números continuam, em `--m-texto-3`; o rótulo vira "30 DIAS / ATÉ 14:30" |
| Virada da meia-noite sem leitura nova | igual ao anterior; os números de 30 dias continuam válidos como "até HH:MM" |

### Celular e tela em pé (abaixo de 900 px)

A faixa vira um bloco depois dos totais, com o título "Últimos 30 dias" em cima (como os outros grupos) e os itens em duas colunas. O texto quebra linha em vez de ser cortado, com rótulo de 15 px, número de 24 px e complemento de 13 px.

### Acessibilidade (WCAG 2.1 AA, como o resto do monitor)

- Contraste com os tokens atuais: `--m-texto-3` sobre `--m-fundo` dá cerca de 6:1 no escuro e 5,4:1 no claro; `--m-texto-2` passa com folga. Nenhuma cor nova.
- `<section aria-label="Últimos 30 dias">` com `<dl>`. As horas levam um rótulo por extenso para o leitor de tela não ler "h" como letra (por exemplo, "13 horas e 38 minutos, média de 8 minutos por execução").
- A atualização a cada 30 s não é anunciada, como nos outros totais.
- Nada depende só de cor: zero e dado antigo também mudam de texto.
- Tamanho mínimo: os complementos de 1,6u ficam com cerca de 12,3 px em 1366×768. Usar `max(13px, …)` como no `.copia` e no rodapé; a coluna larga de "Não concluídas" (1.45fr) foi dimensionada para isso.

## Novos agentes: 10 posições fixas (proposta do dono)

Novos agentes vão ser criados. A grade continua **5×2, com o cartão completo**, e o que muda é quem ocupa cada posição. Quem não está entre os 10 **fica escondido**: sem lista e sem cartão "Mais N". O agente aparece quando entra nas condições. **Os totais (Hoje e Últimos 30 dias) continuam somando todos os agentes**, inclusive os escondidos, e **o total de agentes do time aparece na tela** (item 5). **Onde o catálogo vai morar** (hoje é uma lista repetida em `app.js` e `monitor.js`) **é decisão do Arquiteto.** Com até 10 agentes no catálogo, a regra não entra em ação.

### 1. Quem entra: prioridade

Os agentes são comparados nesta ordem; cada critério só desempata o anterior:

1. **Rodando agora**: quem está rodando sempre entra.
2. **Execuções de hoje**: mais é melhor.
3. **Execuções dos últimos 30 dias**: mais é melhor.
4. **Ordem do fluxo** (a ordem do catálogo): quem vem antes ganha.

**Por que hoje antes de 30 dias:** o monitor é sobre o dia. Quem trabalhou hoje deve estar visível, com o seu número "hoje".

**Por que 30 dias como desempate, e não só a ordem do fluxo:** de manhã, quando ninguém rodou, hoje está zerado para todos. Com 30 dias, a tela mostra o time habitual do último mês, e um agente novo muito usado já tem lugar. Só com a ordem do fluxo, os agentes do 11º em diante ficariam escondidos todas as manhãs, por mais que fossem usados.

**Todos com zero** (um time novo, por exemplo): vale a ordem do fluxo, ou seja, os 10 primeiros do catálogo.

### 2. Ordem dos cartões: regra estável

- **Montagem** (ao abrir a página e na recarga diária das 4h): os 10 com maior prioridade, **dispostos na ordem do fluxo**. Às 4h, normalmente ninguém está rodando e as execuções de hoje estão zeradas. A tela da manhã fica sendo "os 10 mais usados em 30 dias, na ordem do fluxo".
- **Durante o dia, a cada leitura:**
  - Quem está na tela **não muda de lugar** enquanto continuar entre os 10.
  - Um agente de fora só entra se tiver **prioridade estritamente maior** que a do cartão de menor prioridade na tela. Em caso de empate, quem já está fica. Isso evita troca-troca.
  - Quem entra **ocupa a vaga de quem saiu**. Se houver mais de uma troca na mesma leitura, a primeira vaga livre (da esquerda para a direita, de cima para baixo) vai para quem tem mais prioridade.
  - Um agente que parou de rodar fica na tela: ele tem pelo menos 1 execução hoje, o que normalmente o mantém à frente de quem tem zero.
- **Transição:** o conteúdo do cartão some e o novo aparece no lugar, em 0,6 s no total (0,3 s para sair e 0,3 s para entrar). Não desliza, não pisca e não ganha selo de "novo". Quem entra rodando já vem aceso, e isso basta. Com `prefers-reduced-motion`, a troca é instantânea. As outras posições não se mexem.

### 3. Desempate

É a própria escala da prioridade: rodando, depois hoje, depois 30 dias, depois ordem do fluxo. Entre dois agentes rodando, vale o mesmo critério (hoje, 30 dias, fluxo). Na tela, empate favorece quem já está.

### 4. Mais de 10 rodando ao mesmo tempo

Os 10 cartões mostram 10 dos que estão rodando, escolhidos pela mesma prioridade e pela regra estável. Quando um para, a vaga vai para um que continua rodando e estava escondido. As execuções dos que ficaram de fora entram nos totais. **Decidido pelo dono em 18/12:** só nessa situação, o complemento de "Agentes usados hoje" vira "● 3 rodando fora da tela". Especificação em "Estados novos da versão 4".

### 5. Total de agentes do time (decidido: tem que aparecer)

**Recomendação: em "Agentes usados hoje".** O valor vira "**8 de 15**" (usados hoje de todo o time), e o complemento passa a ser "**15 no time · 10 na tela**".

- **Por que aí:** é o formato que a tela aprovada já usa ("6 de 10"), então não cria nenhum elemento novo. Fica num número grande, legível a distância e perto da grade. Também explica, na mesma frase, por que só 10 aparecem.
- **Com até 10 agentes no catálogo:** fica como hoje, "6 de 10" e "dos agentes desta tela".
- **Posições consideradas:**
  - Topo, ao lado do título ("15 agentes no time"): dá destaque demais e disputa espaço com o selo "Sem conexão desde…".
  - Rodapé ("15 agentes no time · Atualiza a cada 30 s"): discreto demais, porque a letra é a menor da tela e quase ninguém lê o rodapé.
- Continua sem lista e sem cartão dos agentes escondidos: é só o número.
- Os complementos deixam claro que os totais somam todos:
  - "Execuções hoje": "desde 0h, de todos os agentes";
  - bloco de 30 dias: "Execuções · de todos os agentes".
- O aviso que já existe no rodapé ("Os totais incluem N execuções de agente que não está nesta tela.") vale **só para agentes fora do catálogo**. O texto muda para "…de agente que não está no catálogo", para não confundir com os escondidos.

### 6. O número no canto do cartão

**Recomendo tirar.** Com a posição variando, a ordem do fluxo daria sequências com buracos ("1, 2, 4, 5, 7…"), o que parece erro, e uma posição de 1 a 10 não diz nada sobre o agente. O nome basta. Para a tela ser sempre igual, o número sai também quando há até 10 agentes. **Decisão do dono.** A alternativa é manter o número do catálogo (1 a 15) como identidade fixa do agente.

### No mockup

A Opção A aparece com 15 agentes no catálogo, em dois momentos:

- **9h10:** o Product Owner rodou 1 vez; a tela mostra os 10 mais usados em 30 dias, na ordem do fluxo, e "1 de 15".
- **15h40:** Suporte e Jurídico, que estavam escondidos, entraram rodando nas vagas do Cientista de dados e do DevOps, e a tela mostra "8 de 15". Os outros 8 cartões não se mexeram.

Embaixo de cada tela, uma lista "fora da tela agora" que existe **só no mockup**. Redator técnico, Suporte, Analista de conformidade fiscal, Jurídico e Treinamento são **exemplos fictícios**.

### O que o backend precisa entregar

- **Já existe na vitrine pública:** por agente, `rodando` (agora) e `execucoes` (hoje). Com isso, os critérios 1, 2 e 4 funcionam.
- **É dado novo por agente:** o uso em 30 dias (critério 3). **Recomendo que o servidor devolva só a ordem, sem números**, por exemplo `atividade.ordem_30d: ["dev-frontend", "product-owner", …]`, com empate resolvido pela ordem do fluxo. O monitor só precisa comparar posições, e uma lista sem contagens expõe menos. Ainda assim, é informação nova por agente na vitrine pública e **vai para a revisão de segurança**.
- **Se a segurança recusar:** a regra funciona sem o critério 3. De manhã, a tela mostra os 10 primeiros do catálogo, e os outros só aparecem quando rodam ou têm execução no dia.
- **Total do time:** sai do tamanho do catálogo que o monitor já conhece; não é dado novo do servidor. O catálogo completo (nome, linha de apoio e ordem) precisa estar disponível para o monitor, e a origem é decisão do Arquiteto.

## Estados novos da versão 4 (monitor)

No mockup: seção "Opção A: estados novos", antes das descartadas.

### "● N rodando fora da tela"

- **Onde:** no lugar do complemento de "Agentes usados hoje" ("15 no time · 10 na tela"). O total do time continua no valor ("12 de 15"). Não há elemento novo na tela.
- **Tamanho e cor:** o mesmo dos complementos, 1,9u (cerca de 20 px em 1920×1080 e 14,6 px em 1366×768), em `--m-run` e peso 700, como o selo RODANDO. O "●" fica com `aria-hidden`. São 24 caracteres numa coluna de cerca de 33u: cabe com folga nas duas resoluções. Não aumenta, porque os totais estão no limite de altura (20,5u de 21u).
- **Contraste:** `--m-run` sobre `--m-fundo` dá cerca de 11:1 no escuro e 5,8:1 no claro. A informação está no texto, não só na cor.
- **N:** agentes do catálogo que estão rodando e não têm cartão. Um agente com duas execuções conta 1. Pendentes e inativos (`atividade.outros`) não entram: nunca têm cartão.
- **Quando aparece:** só com N maior que zero, com dado em dia. Não aparece com dado antigo (sem conexão há mais de 5 min), com a atividade desligada nem com até 10 agentes no catálogo. Quando N volta a zero, o complemento volta a ser "15 no time · 10 na tela".
- **Texto:** "● 1 rodando fora da tela", "● 2 rodando fora da tela". Leitor de tela: "1 agente rodando fora da tela" / "2 agentes rodando fora da tela". Não é anunciado a cada 30 s.

### Horas com "—" abaixo de 10 execuções concluídas

**Mudou em 18/12:** o mínimo passou a contar as concluídas, e não mais as terminadas. O critério de corte do servidor segue o `contrato.md` atualizado pelo Arquiteto.

- Quando a vitrine manda `duracao_seg` e `estimativa_seg` como `null` (menos de 10 concluídas) e `execucoes` > 0:
  - "Horas de trabalho dos agentes": valor "—" em `--m-texto-3`, complemento **"Aparece após 10 concluídas"**;
  - "Horas de uma squad humana": valor "—", complemento **"Estimativa · após 10 concluídas"**.
- As três contagens continuam. "Concluídas" é o rótulo do bloco ao lado, então quem lê vê na mesma faixa quantas faltam.
- Com `execucoes` = 0, vale o estado "zero no período" ("0 min"), e não este.
- Leitor de tela: "Horas de trabalho dos agentes: aparecem após 10 execuções concluídas".

### Papel sem fator na TV

- Complemento: **"Estimativa · exclui papéis sem fator"**, quando `sem_fator` é verdadeiro. Não cita o papel.
- 36 caracteres, um a menos que o texto antigo, que já cabia justo em 1366×768. O mockup mostra a faixa na largura real de 1366 px, com o mínimo de 13 px.
- O rodapé continua com "Squad humana: estimativa, duração × fator de cada papel."

## Limites do catálogo no cartão do monitor

Conta feita no cartão da Opção A (24,75u de altura, cerca de 29,4u de largura útil, a mesma no cartão aceso). Tudo é medido em `u` e nenhum texto do cartão bate no mínimo de 13 px, então o corte acontece no mesmo ponto em 1920×1080 e em 1366×768.

| Texto | Limite do banco | Cabe no cartão | O que acontece acima disso |
|---|---|---|---|
| Nome (3,4u, peso 600, até 2 linhas) | 40 | cerca de 16 caracteres por linha, 26 a 30 em duas linhas, conforme os espaços | a segunda linha termina em "…" (`line-clamp: 2`, que já existe) |
| Linha de apoio (1,9u, uma linha) | 60 | cerca de 30 caracteres | termina em "…" (`text-overflow`, que já existe) |

**Proposta de corte:**

- **Manter 40 e 60 no banco**, porque a gestão mostra o texto inteiro e a TV corta sozinha, sem quebrar o layout.
- **O corte é só visual (CSS)**, nunca no texto. O nome completo continua no `aria-label` do cartão.
- **Orientação no topo de `time_agentes/catalogo_agentes.sql`**, para quem escreve o PR: "Nome: até 24 caracteres, sem palavra com mais de 14. Linha de apoio: até 30 caracteres. Mais que isso aparece cortado com '…' na TV."
- **Não usar duas linhas na linha de apoio:** o cartão tem 0,2u de folga. Com o aviso acima da grade aberto, a linha de apoio já some.
- Hoje, a linha de apoio mais longa é "Esteira: verifica o PR e publica" (32), no limite. Os nomes atuais cabem.
- Uma palavra única maior que a linha (por exemplo, um nome com hífens) quebra no meio por `overflow-wrap`. A orientação de 14 caracteres por palavra evita isso.

## Gestão: agente não cadastrado e papel sem fator

No mockup `mockup-gestao-pendente.html`. Atende CA-43 e responde às perguntas 3 e 5 do `requisitos.md`.

### Onde e quem vê

- **Onde:** faixa de atenção (`faixaFixa`, tipo `atencao`, ícone ⚠) no alto da aba Fluxo, junto das faixas de alerta de envio, depois do aviso de autoria. Ordem entre as faixas: limite geral, teto diário, **agente não cadastrado**, limite por apelido ou origem, dias sem aviso.
- **A aba Fluxo ganha ⚠** ("Fluxo, com alerta" para o leitor de tela), porque `atividade_alerta` passa a ser verdadeiro com pendente (contrato 4.4).
- **Quem vê:** todos que veem a aba Fluxo, ou seja, administradores do painel e gestores da ferramenta. O cartão do pendente já aparece para eles, então o código não é novidade.
- **Só o administrador do painel** vê o caminho do arquivo e o comando. O gestor vê "Para cadastrar ou descartar, avise um administrador do painel.", no mesmo padrão de "Avalie trocar a chave de envio".
- **Some sozinha** quando `pendentes` vem vazia.
- **Sem `role`**, como as outras faixas do Fluxo, para não ser anunciada a cada 30 s.

### Textos

| Situação | Texto |
|---|---|
| Título, 1 pendente | **Agente ainda não cadastrado: `{código}`.** Apareceu em {dd/mm, hh:mm} · {N} execuções. (singular: "· 1 execução") |
| Título, 2 a 4 | **{N} agentes ainda não cadastrados.** Depois vem a lista, uma linha por código: "`{código}` apareceu em {dd/mm, hh:mm} · {N} execuções" ("· 1 execução"), do mais novo para o mais antigo. A lista de 5 pendentes segue o mesmo formato |
| Título, 5 (limite) | **5 agentes ainda não cadastrados: o limite foi atingido.** |
| Limite, com recusas (`alertas.limite` tipo `pendente`) | Enquanto houver 5, as execuções de qualquer outro agente novo são recusadas e se perdem. Isso já aconteceu {V} vez(es) nos últimos 7 dias, a última em {dd/mm, hh:mm}. |
| Limite, sem recusa ainda | Enquanto houver 5, as execuções de qualquer outro agente novo serão recusadas e não ficam guardadas. |
| O que acontece (1 / 2 ou mais) | As execuções dele estão guardadas e entram nos números, mas ele não aparece no Modo monitor e fica fora da estimativa de horas. / As execuções deles estão guardadas e entram nos números, mas eles não aparecem no Modo monitor e ficam fora da estimativa de horas. |
| Chamada, 5 pendentes | Cadastre ou descarte pelo menos um para abrir lugar. |
| Cadastrar (administrador) | **Para cadastrar:** inclua o código (os códigos) no arquivo `time_agentes/catalogo_agentes.sql`, com nome, linha de apoio e fator, num PR. Depois do merge, aplique o arquivo no SQL Editor do Supabase. As execuções guardadas passam para o nome dele (de cada um). |
| Descartar, 1 pendente (administrador) | **Se o código for um engano,** descarte no SQL Editor. Isso apaga as execuções guardadas dele. Comando, numa caixa própria: `select time_agentes._pendente_descartar('suporte');` |
| Descartar, 2 ou mais (administrador) | **Se algum código for um engano,** descarte no SQL Editor: "Copiar comando", na linha dele, já copia o comando com o código. Isso apaga as execuções guardadas dele. O formato é este, trocando `código` por um da lista: `select time_agentes._pendente_descartar('código');` |
| Botão (administrador) | 1 pendente: **"Copiar"**, à direita da caixa do comando (no celular, embaixo dela). 2 ou mais: **"Copiar comando"**, no fim de cada linha da lista, copiando o comando já com o código daquela linha. Leitor de tela: "Copiar o comando que descarta {código}". Altura de 44 px (36 px na lista) |
| Depois de copiar | O botão mostra **"✓ Copiado"** em `--ok` por 3 segundos e volta ao texto anterior; o foco fica no botão. Anúncio por `role="status"`, fora da tela: **"Comando copiado."** |
| A cópia falhou | O comando fica selecionado na caixa, com contorno de foco (com 2 ou mais, a caixa passa a mostrar o comando do código da linha). Embaixo, anunciado: **"Não deu para copiar. O comando está selecionado: use Ctrl+C (no Mac, Cmd+C)."** Some no próximo redesenho ou clique fora |
| Gestor | (no lugar de cadastrar e descartar) Para cadastrar ou descartar, avise um administrador do painel. |
| Recusas antigas com menos de 5 pendentes | Frase na faixa "Avisos recusados por excesso de volume", que já existe: "O limite de 5 agentes não cadastrados foi atingido {V} vez(es) nos últimos 7 dias, a última em {dd/mm, hh:mm}." O texto genérico atual ("O limite por pendente…") não serve. |

Regras de desenho:

- **Cadastrar vem antes de descartar**, porque é o caminho normal. O descarte apaga dados, e a frase diz isso antes do comando.
- **O comando com 1 pendente já vem com o código.** Com 2 ou mais, a caixa mostra o formato com `'código'` (se alguém colar sem trocar, o banco não acha pendente com esse nome e nada é apagado), e cada linha da lista tem o seu "Copiar comando". A caixa tem `user-select: all`, para selecionar com um clique sem levar o ponto final.
- **Quantidade de execuções** em cada pendente (pedido do dono em 18/12): conta tudo o que está guardado do código, que é o que o descarte apaga.
- **O redesenho a cada 30 s** não pode apagar o "✓ Copiado" antes dos 3 segundos nem tirar o foco do botão (usar `data-foco`, como nos outros botões do Fluxo).
- **O gestor não tem botão**, porque não vê o comando.
- **O código recusado no limite não é guardado**, então a faixa diz só quantas vezes e quando.
- Código sempre em fonte mono, como texto puro (`textContent`).
- No celular, o caminho e o comando quebram em qualquer ponto (`overflow-wrap: anywhere`, regra da página), sem rolagem lateral.
- Contraste: `--warn` sobre `--warn-bg` dá cerca de 7:1 no claro e 9,5:1 no escuro; a caixa do código usa `--text` sobre `--bg`.

### Cartão do pendente na lista de agentes

No fim da lista (contrato 4.1). Nome: o código, em fonte mono. Linha de apoio: "⚠ Ainda não cadastrado", em `--warn`, peso 600 (substitui "Agente fora da lista desta página"). Estimativa: "Estimativa de squad humana: sem estimativa". O resto é igual aos outros cartões, inclusive "Ver as execuções".

### Papel sem fator no cartão "Horas de uma squad humana (estimativa)"

Substitui "Sem o Cientista de dados, que não tem fator." Montado com `estimativa.sem_fator`; os nomes vêm do catálogo, na ordem do fluxo, e os pendentes vêm depois, como código.

| Papéis sem fator com execução concluída | Texto |
|---|---|
| nenhum | (nada; fica só "Como calculamos") |
| 1 | Não inclui {Nome}, sem fator. |
| 2 | Não inclui {Nome 1} e {Nome 2}, sem fator. |
| 3 ou mais | Não inclui {N} papéis sem fator. |

A partir de 3, só a contagem, para o cartão não crescer; os nomes continuam na tabela de "Como calculamos". Na gestão dá para citar o papel porque ela recebe a lista; na TV, não (ver "Papel sem fator na TV").

## Alternativa descartada: grade que cresce

O dono preferiu as 10 posições fixas; esta alternativa fica registrada para comparação. **Sempre 5 colunas, na ordem do catálogo, lidas por fileira; o número de fileiras acompanha a quantidade de agentes.** Cinco colunas mantêm a largura do cartão (cerca de 33u) e, com ela, o nome legível. Quem cede é a altura, e ela é tirada do que menos importa a distância. O topo, os totais, a faixa "Últimos 30 dias" e o rodapé não mudam.

| Agentes | Grade | Altura do cartão (1 = sem aviso; 2 = com aviso acima da grade) | O que o cartão mostra | O que sai |
|---|---|---|---|---|
| 1 a 10 | 5×2 | 24,75u / cerca de 21u | número de ordem e nome (3,4u, até 2 linhas); linha de apoio; situação; número "hoje" (7u) | nada (com aviso, a linha de apoio some, como já acontece hoje) |
| 11 a 15 | 5×3 | 16u / cerca de 14u | número de ordem e nome (2,6u, até 2 linhas); **situação e "hoje" na mesma linha** (selo de 2,5u, "Parado" 2,3u, número 5u) | linha de apoio |
| 16 a 20 | 5×4 | 11,6u / cerca de 10,2u | número de ordem e nome (2,4u, **1 linha**, com "…"); situação e "hoje" na mesma linha (selo 2,2u, número 4,2u) | linha de apoio; segunda linha do nome |

Conta do cartão compacto (11 a 15): espaço interno 1,8 + borda 0,3 + nome 5,72 + linha de situação 5 = **12,8u**, que cabe nos 14u do pior caso. Conta do cartão mínimo (16 a 20): 1,4 + 0,3 + 2,64 + 0,4 + 4,2 = **8,9u**, que cabe nos 10,2u. Como é tudo em `u`, vale igual em 1920×1080 e 1366×768.

Regras que valem em todas as faixas:

- O **cartão aceso** continua com a mesma borda de 0,5u, o mesmo fundo `--m-run-bg` e o selo "RODANDO". Só o tamanho da letra do selo acompanha o cartão.
- **Última fileira incompleta** (por exemplo, 12 agentes): os cartões ficam alinhados à esquerda, do mesmo tamanho dos outros, sem esticar.
- **Nome comprido:** "…" no fim. O nome completo continua no `aria-label` do cartão, que já existe.
- **"Agentes usados hoje"** passa a mostrar "9 de 15". O rodapé "agente que não está nesta tela" continua para quem estiver fora do catálogo.
- A troca de faixa acontece só quando o catálogo muda, não com os dados. O cartão não muda de tamanho durante o dia.
- Celular e tela em pé (abaixo de 900 px) não mudam: a grade já é uma lista de 2 colunas com rolagem.

### Até quantos agentes cabe com leitura a distância

**Até 20.** No cartão mínimo, o nome fica com 2,4u: cerca de 26 px em 1920×1080 e 18 px em 1366×768. Esse é o menor tamanho que eu manteria para ler o nome a 2 ou 3 metros. Com 25 (5×5), o cartão teria cerca de 8u e o nome cerca de 2u (16 px em 1080, 15 px em 768), o que não dá para ler da mesa. Seis colunas deixariam o nome curto demais ("Dev Backend/DBA" já não cabe).

Esse limite de 20, junto com a perda da linha de apoio a partir do 11º agente, foi um dos motivos para preferir as 10 posições fixas. O mockup mantém a tela de 15 agentes em 5×3 no fim, como descartada.

## Opção B: resumo (descartada)

É uma coluna de 36u à direita da grade, num cartão com o título "Últimos 30 dias" e os cinco itens empilhados (rótulo 1,9u, número 4,2u, complemento 1,7u, que pode quebrar em duas linhas). As alturas não mudam. Os textos e estados são os mesmos da A.

## Opção C: resumo (descartada)

- **Cartão** (de cima para baixo): número e nome (2,8u, até duas linhas); a situação ("RODANDO" ou "Parado", igual a hoje); três colunas com os últimos 30 dias do agente, Execuções / Concluídas / Não concluídas (rótulo 1,5u, número 3,6u); a barra de proporção (execuções do agente ÷ maior número de execuções entre os agentes, como na gestão); "Tempo: 2 h 06 min · média 7 min"; "Squad humana: 96 h 00 min" ("Squad humana: sem estimativa" no Cientista de dados); e, no pé, "Hoje: 3 execuções".
- **Cartão aceso:** sem mudança. Selo, borda de 0,5u e fundo `--m-run-bg`; a barra fica em `--m-run` e os textos em `--m-run-nome`.
- **Agente sem execução no período:** zeros em cinza, sem barra, "Nenhuma execução no período" no lugar de Tempo e da estimativa.
- **Cortado para caber:** a linha de apoio; o número grande "hoje" (vira a linha "Hoje: N execuções"); "Última: ontem, 17:01" (publicaria o horário de uso por agente, que a vitrine não mostra de propósito, e não cabe); o link "Ver as execuções" (na TV não há clique); "Estimativa de squad humana" vira "Squad humana" para caber na largura do cartão.
- **No topo**, ao lado do título: "Cartões: últimos 30 dias" (2,2u, `--m-texto-3`), para que ninguém confunda com "hoje".
- **Faixa de totais enxuta**, com 6u: o rótulo "TOTAL / 30 DIAS"; o rótulo e o número na mesma linha (1,7u e 2,6u); o complemento embaixo (1,5u). "Horas de trabalho dos agentes" vira "Horas dos agentes" e "Horas de uma squad humana" vira "Squad humana".
- **Medidas:** topo 7u, totais 21u, faixa 6u, rodapé 3u; cartão com cerca de 27u. Cabe nas duas resoluções, com uma folga de cerca de 0,5u por cartão. A linha vazia do aviso acima da grade (`#faixa-agentes`) não pode deixar um espaço de 1,2u quando estiver vazia.

## O que muda no backend (vale para as três opções)

Hoje `time_agentes_api.vitrine()` só devolve, em `atividade`, a contagem de execuções rodando agora e do dia por agente. A seção 7 da migração `supabase/migrations/20261215e_time_agentes_atividade.sql` diz: "sem pessoa, sem projeto, sem horário, sem duração". **Tudo o que segue é dado novo**, depende do Arquiteto e do Dev Backend e passa obrigatoriamente pela revisão de Segurança/LGPD antes de virar tela.

- **A e B:** uma chave nova dentro de `atividade`, por exemplo `periodo_30d`, com somas do período e nada por agente, pessoa ou projeto: `execucoes`, `ok`, `falhou`, `interrompido`, `sem_sinal`, `duracao_seg`, `com_duracao`, `estimativa_seg` e `sem_fator` (verdadeiro quando algum papel sem fator tem execução concluída com duração no período). O formato final está em `contrato.md`, seção 3.5. A janela de 30 dias precisa ser a mesma da aba Atividade, para os números baterem.
- **C:** além disso, por agente: `execucoes`, `ok`, `nao_concluidas` (ou as três situações), `duracao_seg`, `com_duracao` e `estimativa_seg` (ou nulo quando não há fator). **Isso expõe na vitrine pública números por agente (contagens por situação, duração e estimativa por papel), ainda sem pessoa e sem projeto.** Com poucas execuções de um agente no período, a duração dele permite estimar quanto durou cada execução. Esse ponto vai para a revisão de segurança. "Última" (horário) fica de fora de propósito.
- **Fatores de horas:** hoje o fator de cada papel existe só em `docs/app.js` (`AGENTES`), e o `monitor.js` tem uma cópia do catálogo sem o fator. Para entregar `estimativa_seg` pronta, o fator teria que existir no banco, ou o monitor teria que copiar a tabela de fatores e receber `duracao_ok_seg` por agente, o que expõe mais. A escolha é do Arquiteto; do ponto de vista do desenho, prefiro o valor pronto.
- **Precisão:** sugiro que o servidor arredonde as durações para o minuto.
- Desligada a atividade (`vitrine_ligada = false`), a chave nova também não vem, como acontece hoje.

## Sugestões para o Product Owner

- Registrar como história os cinco números no monitor e o período de 30 dias, com critérios de aceite para os estados acima.
- Registrar a retirada de "Rodando agora" dos totais do monitor, se o dono confirmar.
- Registrar a história "novo agente aparece no monitor", com a regra das 10 posições fixas (prioridade, estabilidade, total do time em "Agentes usados hoje") e critérios de aceite para manhã, entrada de agente rodando e mais de 10 rodando.
- Pedir ao Arquiteto a decisão sobre onde mora o catálogo de agentes (nome, linha de apoio, ordem e fator), para que um agente novo apareça na gestão e no monitor sem precisar mexer no código das duas telas. (Feito: ADR 0001.)
- Versão 4: registrar como critérios de aceite os textos de "Estados novos da versão 4" e de "Gestão: agente não cadastrado e papel sem fator", e responder às perguntas 1, 2, 3 e 5 do `requisitos.md` com eles. A pergunta 4 também fica respondida: o pendente não conta em "Agentes usados hoje" nem em "● N rodando fora da tela".
- ~~Sugestão: um botão "Copiar" ao lado do comando de descarte~~: aprovado pelo dono em 18/12 e especificado em "Gestão: agente não cadastrado e papel sem fator".
- Sugestão: a orientação de tamanho (nome até 24, apoio até 30) no `LEIAME.md` do `time_agentes`, além do topo do arquivo do catálogo.

## Pontos de atenção para o Dev Frontend

- Reaproveitar o mesmo `fDur` e as mesmas regras de complemento da gestão (MIN_TERMINADAS_PCT = 10, `semFator`), para os textos não divergirem entre as duas telas.
- Testar 1920×1080 e 1366×768, com e sem a faixa de aviso, e com "Sem conexão desde…" no topo. A folga do cartão de 10 agentes é de 0,2u.
- As 10 posições guardam o estado em memória (quem está em cada vaga). A escolha de quem entra é feita a cada leitura, com prioridade estrita e empate a favor de quem já está, e a montagem do zero só acontece ao abrir a página e às 4h. Atualizar o cartão no lugar, sem recriar a grade. A troca de ocupante dura 0,3 s para sair e 0,3 s para entrar; com `prefers-reduced-motion`, é instantânea. Testar: manhã toda zerada, um agente de fora começando a rodar, dois ao mesmo tempo, e 11 ou mais rodando.
- A linha vazia do aviso acima da grade (`#faixa-agentes`) ocupa 1,2u de espaço mesmo vazia; as contas acima já descontam isso.
- Tema claro: todos os elementos novos usam só os tokens `--m-*` que já existem, então nada novo precisa ser criado.
- O contorno rosa tracejado do mockup é só marcação e não vai para o produto.
- Versão 4, monitor: "● N rodando fora da tela" troca o texto do complemento, sem elemento novo (classe com `--m-run` e peso 700). As horas `null` com `execucoes` > 0 são um estado próprio, diferente de "sem dados" e de "zero". Testar os complementos longos em 1366×768 de verdade.
- Versão 4, gestão: a faixa do pendente precisa de mais de um parágrafo, de uma lista curta e de uma caixa de comando dentro da `faixaFixa` (hoje ela aceita um parágrafo só); as classes do mockup (`.corpo`, `.pend`, `.cmd`) servem de referência. A frase do tipo `pendente` em `alertas.limite` precisa de texto próprio. Sai a regra fixa do `cientista-de-dados` em `fileiraAtividade`.
