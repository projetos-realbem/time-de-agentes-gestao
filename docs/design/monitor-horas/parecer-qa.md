# Parecer do QA: catálogo de agentes, pendentes, foto de 30 dias, 10 posições e aviso na gestão

QA, 18/12/2026. Revisão independente da entrega que está no `git status` da branch `claude/agent-monitor-info-ed3cdf`, só em ambiente local (Postgres 16 em Docker e Chrome sem janela com o Supabase simulado). Nada foi rodado contra produção.

Régua: `requisitos.md` v3 (CA-01 a CA-91 e RNF), com o `contrato.md` v2 prevalecendo onde os dois divergem; ADRs 0001 a 0004; mockups aprovados (`mockup.html` Opção A com os estados novos e `mockup-gestao-pendente.html` v2); `parecer-seguranca.md` e, para alinhar, `parecer-seguranca-codigo.md`.

## Veredito

**Aprovado com ressalvas.** Nenhum vazamento de código pendente ou aposentado, dono, versão, ciclo, apelido, projeto ou horário na vitrine. A foto não avança com menos de 3, e as proteções foram sabotadas de propósito para provar que os testes acusam. Antes de publicar o PR das páginas, falta resolver o D1: o rodapé da TV corta as frases do CA-06 e do CA-45 justamente quando há agente fora do catálogo. Também ficam três decisões pequenas para o dono ou o PO (D2, D3 e o risco R1).

## Defeitos, do mais grave ao menos grave

### D1 (Médio). Rodapé da TV corta as frases do CA-06 e do CA-45 quando há execução de agente fora do catálogo

- **O que acontece:** com `outros.execucoes > 0` (pendente ou aposentado que rodou hoje), o rodapé passa a ter quatro trechos numa linha só (`white-space: nowrap`), e **todos** saem cortados com "…", em 1920×1080 e em 1366×768, nos temas escuro e claro. Na tela fica "Squad humana: estimativa, duração × fator de cada ..." e "Os totais incluem 2 execuções de agente que não está no ca...". Sem esse aviso, os três trechos cabem.
- **O que deveria acontecer:** o rodapé traz a frase inteira "Squad humana: estimativa, duração × fator de cada papel." (CA-06) e "Os totais incluem N execuções de agente que não está no catálogo." (CA-45). O RNF-01 aceita "…" para texto que não cabe, mas aqui o corte apaga o aviso no único estado em que ele importa. O mockup aprovado tem o mesmo CSS, mas nunca mostra os quatro trechos juntos.
- **Como reproduzir:** `testes-tela/qa-monitor-horas.spec.js`, os dois testes "rodapé … com execuções de agente fora do catálogo". Estão marcados com `test.fail` (falha esperada): passam enquanto o defeito existir, e o Playwright acusa quando o rodapé passar a caber. Aí a marca deve sair. Capturas da exploração (fora do repositório): `/private/tmp/claude-501/s/639121309121/scratchpad/capturas/real-1920.png` e `real-1366.png`.
- **Quem corrige:** UX/UI decide a forma (por exemplo: rodapé em duas linhas só nesse estado, a frase do CA-45 mais curta ou a frase "Squad humana" no lugar de outra). Depois, o **Dev Frontend** implementa (`docs/monitor.css`, `.rodape`). Era o desvio declarado "rodapé da TV terminando em '…'". Não recomendo aceitar como está.

### D2 (Baixo). Data da faixa de pendente sem a vírgula

- **O que acontece:** "Apareceu em 18/12 09:12 · 4 execuções" e "apareceu em 18/12 09:12". A página usa a função `fDMH` que já existia (`docs/app.js`, linha 1161).
- **O que deveria acontecer:** o CA-72 define `{data}` como "dd/mm, hh:mm", e o mockup v2 aprovado mostra "18/12, 09:12". O contrato (4.1) sugere o mesmo formato.
- **Quem corrige:** o **Dev Frontend**, se o PO mantiver a vírgula. A alternativa é o PO aceitar o padrão das outras faixas do Fluxo, que também não têm vírgula ("a última em 18/12 15:20"). Era o desvio declarado "data sem vírgula". Recomendo seguir o mockup só nesta faixa, ou registrar a exceção no requisito.

### D3 (Baixo, decisão do dono). Texto "após 10 concluídas" publicado sem confirmação registrada

- **O que acontece:** a TV mostra "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas". A regra do banco é `ok < 10` (contrato 3.5) e está certa e testada.
- **O que deveria acontecer:** o contrato 3.5 diz que, enquanto o dono não confirmar, o Dev Frontend não fecha esses dois textos. O requisito v3 (CA-51, D12) ainda diz "terminadas". Não achei a confirmação nos documentos (o `parecer-seguranca-codigo.md` também a dá como pendente).
- **Quem corrige:** o **Product Owner** colhe o OK do dono e atualiza o CA-51 a CA-53. Se o dono preferir "terminadas", o **Dev Frontend** troca duas cadeias de texto. Não muda o banco.

## Risco para decisão (não é defeito da entrega)

### R1 (Médio, Segurança e Arquiteto). "Sem sinal" completa a regra dos 3 e deixa uma execução isolada visível

A regra do contrato (2.6) e do CA-47 conta como mudança a execução que terminou **ou virou "sem sinal"**. Só que "sem sinal" não tem duração nem resultado. Se numa hora 1 execução é concluída e 2 viram "sem sinal" (por exemplo, alguém fechou o computador), a foto avança, e a diferença entre as duas fotos traz o resultado (`ok` +1) e a duração daquela única execução, com erro de um minuto. No teste: 1234 s viraram +1260 s em `duracao_seg` (`98_qa_catalogo.sql`, caso Q2 e o caso "INFO"). Quem olha a TV vê, pelo `agora`, qual agente parou.

É o mesmo raciocínio que levou o contrato 3.5 a contar o mínimo de 10 pelas concluídas, e não pelas terminadas. Acontece sem má-fé, ao contrário do B1 do parecer de código da Segurança (execuções falsas). Sugestão: contar para a regra dos 3 só as que terminaram com duração (`ok`, `falhou`, `interrompido`), ou exigir pelo menos 2 com duração. Cabe ao **Arquiteto**, com a **Segurança** e o OK do dono. Se mudar, o CA-47 muda junto (PO) e o **Dev Backend** troca uma condição em `_foto_avancar`.

## Desvios declarados: recomendação

| Desvio | Recomendação | Evidência |
|---|---|---|
| Data sem vírgula | Corrigir (D2) ou registrar exceção | `app.js` 1161; mockup v2, linhas 175 e 260 |
| "Desativado · {apoio}" no cartão (o ciclo agora é "aposentado") | Aceitar. O CA-39 e o contrato 4.1 falam em "marcado como desativado", e a tela não deve mostrar o ciclo (CA-89). O PO pode unificar o vocabulário depois | `app.js`, `cartaoAgente`; teste "aposentado só com execução no período, marcado como desativado" |
| Rodapé da TV terminando em "…" | Não aceitar como está (D1) | `qa-monitor-horas.spec.js` |
| "Como calculamos" listando os desativados | Aceitar. O contrato 4.1 manda montar com o `catalogo`, que traz os aposentados, e as execuções deles no período entram na estimativa com o fator deles. Ponto para o PO: o mockup v2 (nota da linha 284) diz que os papéis sem fator continuam listados ali, e o pendente não aparece na tabela, porque não está no `catalogo`. Vale o contrato | `app.js`, `janelaComoCalculamos` |
| `fator numeric` com check | Aceitar. Equivale a "número com até 2 casas, maior que 0 e até 1000" (contrato 2.1). Testado na tabela e no arquivo: 0, negativo, 1000,01 e 3 casas recusados; 1000, 0,01 e 1,5 aceitos | `97_catalogo.sql`, partes C |
| `pg_advisory_xact_lock` | Aceitar. O contrato 2.5 permite "trava de transação". Prova com duas sessões ao mesmo tempo e 4 pendentes: a segunda esperou a primeira gravar o 5º e foi recusada com `limite`; ficaram 5 | prova manual, abaixo |
| Contadores de limite somados antes da recusa do pendente | Aceitar e corrigir o texto ("nada gravado" vale para a execução e o pendente). A recusa não grava execução, pendente nem o teto do dia, mas soma 1 no contador por apelido, por origem e global, como as outras recusas por limite. Mesmo achado do B2 do parecer de código da Segurança | `98_qa_catalogo.sql`, Q8 e "INFO" |

## Critérios de aceite

Legenda: **A** atendido; **A\*** atendido pela regra do contrato v2, que diverge do requisito v3; **P** parcial; **NV** não verificável aqui. "97" é `supabase/tests/time_agentes/97_catalogo.sql`, "98" é `98_qa_catalogo.sql`, "mon" é `testes-tela/monitor.spec.js`, "ges" é `testes-tela/catalogo-gestao.spec.js` e "qa-mon" é `testes-tela/qa-monitor-horas.spec.js`.

### MON-01, MON-02, MON-03 e MON-04 (faixa de 30 dias, foto e estimativa)

| CA | Situação | Evidência |
|---|---|---|
| 01 | A | mon "faixa 'Últimos 30 dias', normal" (ordem dos cinco blocos) |
| 02 | A | "de todos os agentes" (mon, mesmo teste) |
| 03 | A | mon "menos de 10 terminadas sem percentual"; captura "95% das que terminaram" |
| 04 | A | mon (complemento e "Nenhuma") |
| 05 | A | formato "13 h 38 min" e "523 h"; média (mon e captura) |
| 06 | P | a frase está no rodapé, mas sai cortada quando há `outros` (D1) |
| 07 | A | capturas em 1920 e 1366: os valores da faixa são bem menores que o "hoje" do cartão (76 px em 1920) e que os totais |
| 08 | A | 97 "periodo_30d (da foto) soma todos: piloto, aposentado, pendente" |
| 09 | A\* / NV | a gestão calcula até agora e a foto vai até a hora cheia; com menos de 10 concluídas a TV mostra "—" e a gestão mostra as horas (contrato 9, item 2). A comparação TV × gestão com os mesmos dados reais não foi feita |
| 10 | A\* | sem agendador, a foto avança no primeiro aviso ou abertura da gestão depois da hora cheia (contrato 9). 97, partes G: mesma hora não muda; avança na hora seguinte com 3 |
| 11 | A | `agora` e `hoje` lidos na hora (`_vitrine_atividade`); mon "ciclo" |
| 46 | A | 97 "uma isolada… duas também não"; 98 Q1 "1 terminada e 4 que só começaram: não avança" |
| 47 | A | 97 acúmulo e "sem sinal conta"; 98 Q2 (ver R1) |
| 48 | A\* | números idênticos; a ordem é filtrada na leitura (contrato 3.6). 97 "exclusão por apelido, troca de fator e catálogo não mudam"; 98 Q3 (descarte) e Q4 (ligar e desligar) |
| 49 | A | gestão: o fator vem da tabela na hora; TV: 97 "(a mudança existe: a conta refeita agora daria outro número)" |
| 50 | A | 98 Q5: atividade e catálogo sem data, sem hora e sem `corte`, `conferido_ate` ou `gravada_em` |
| 12 | A | mon "zero no período (mesmo com as horas null)" |
| 13 | A | mon "sem a chave e com tipo errado" |
| 14 | A | mon "atividade desligada com catálogo"; 97 "atividade não vem" |
| 15 | A | mon "faixa com dado antigo… '30 dias / até HH:MM'" |
| 16 | A | mon "15 no catálogo, manhã zerada" |
| 51 | A\* | por concluídas, com o texto "após 10 concluídas" (D3); mon "horas null… em 1920 e 1366" |
| 52 | A\* | 97 "9 concluídas: nulas" e "10 concluídas: com valor" |
| 53 | A | 97: duração e estimativa vêm `null` no JSON público |
| 17 | A | 97 `sem_fator`; mon "Estimativa · exclui papéis sem fator", sem nome |
| 18 | A | mon "sem papel sem fator, só 'Estimativa'" |
| 19 | A | 97 parte E (sem fator padrão; `estimativa_seg` nulo) |
| 54 | A | ges "papel sem fator: nada com 0; 1; 2; a partir de 3" |
| 55 | A | ges "estimativa vem pronta do banco"; 97 "prova de que a conta não mudou" |

### GRD-01, GRD-02 e GRD-03 (grade de 10 posições)

| CA | Situação | Evidência |
|---|---|---|
| 20 | A | mon (10 cartões, 5×2, sem "Mais N") |
| 21, 22 | A | mon "manhã zerada" e "sem ordem_30d" |
| 23 | A | mon "agente escondido começa a rodar… os outros 9 não se mexem" |
| 24 | A | mon "empate com o pior da tela" |
| 25 | A | mon (parou, fica) |
| 26 | A | mon "dois escondidos ganham vaga na mesma leitura" |
| 27 | A | mon "12 rodando de 15" |
| 28 | A | mon "troca de ocupante… 0,3 s… instantânea com menos movimento" |
| 29, 30, 31 | A | mon |
| 32 | A | qa-mon "ordem de uso nova (avanço da foto)…": entram só os que passaram à frente, e as vagas 6 a 10 ficam iguais |
| 56 | A | mon "catálogo que muda entre leituras" |
| 33, 34, 35, 36, 57 | A | mon ("0 de 15", "15 no time · 10 na tela", "10 de 10 · dos agentes desta tela"); 97 (catálogo só com ativos) |
| 58, 59, 60, 62 | A | mon "12 rodando de 15" (agente com 2 conta 1; `outros.rodando` fora; negrito; texto do leitor de tela) |
| 61 | A\* | some com 5 min ou mais (contrato 9); mon "não aparece com dado antigo nem com 10 agentes" |

### CAT-01 a CAT-04 (catálogo, pendentes, aviso e governança)

| CA | Situação | Evidência |
|---|---|---|
| 37 | A | a vitrine lê a tabela na hora; mon "catálogo que muda entre leituras"; 98 Q7 |
| 38 | A | mon e ges "resposta sem catalogo: erro, sem lista de reserva" |
| 39 | A | 97 "desativado depois da foto…"; ges "aposentado só com execução no período, marcado como desativado"; aposentado continua aceito (97) |
| 63, 64, 65 | A | 97 parte C (mais de 50 casos de falha, sem gravar nada); reaplicar não muda nada |
| 66 | A | mon "nome de 40 e apoio de 60 terminam em '…'…"; capturas |
| 67 | A | topo de `time_agentes/catalogo_agentes.sql` (texto em duas linhas de comentário) |
| 40, 41, 42 | A | 97 parte F e "O2"; 98 Q6 (pendente cadastrado direto como aposentado nunca sai) |
| 43 | A | ges "1 pendente, administrador" e "gestor" |
| 44 | A | 97 (no banco); 98 Q7 (na vitrine: sai de `outros` e entra em `agora` e `hoje` com o código) |
| 45 | P | soma e frase certas (mon "agente fora do catálogo"), mas a frase sai cortada no rodapé (D1) |
| 68 | A | 97 "o sexto código é recusado"; 98 Q8 (nenhuma execução, pendente nem teto do dia; os contadores de volume somam, ver os desvios) |
| 69, 70 | A | 97 descarte e guarda; prova manual da corrida, abaixo |
| 71 | A | ges "ordem das faixas do Fluxo"; "Fluxo, com alerta" |
| 72 | P | textos certos; data sem a vírgula (D2) |
| 73, 74, 75, 76 | A | ges com 1, 3 e 5 pendentes, com e sem recusa, administrador e gestor |
| 77 | A | ges "CA-77: … somem na atualização seguinte, sem anúncio" (acrescentado pelo QA) |
| 78 | A | ges (cartão no fim, código em fonte mono, "⚠ Ainda não cadastrado", "sem estimativa") |
| 79 | A | ges (`user-select: all`; celular de 375 px sem rolagem lateral) |
| 85 | A | ges "'Copiar': '✓ Copiado' por 3 s, foco, anúncio" (acionado com a tecla Enter); plano B quando a cópia falha |
| 86 | A | ges "· 4 execuções", "· 1 execução" |
| 87, 91 | A | 97 parte C (ciclo, dono e versão inválidos falham) |
| 88 | A | 97 "governança: dono, versão e ciclo não aparecem… ligada e desligada (nem as palavras)"; 98 Q6 |
| 89 | A | ges "dono, versão e ciclo… não aparecem em lugar nenhum (texto e atributos)" |
| 90 | A | 97 "migration f + arquivo: os dez agentes aprovados…" |

### SEG-01 e RNF

| Item | Situação | Evidência |
|---|---|---|
| CA-80, CA-81 | A | 97 "O2" e "outros: só rodando e execucoes"; testado com sabotagem (abaixo) |
| CA-82 | A | 97 (U+202E, U+2066, U+200B, U+FEFF, U+00AD, U+2028, controle, acima de U+FFFF; 40 letras acentuadas passam) |
| CA-83 | A | 97 parte B e `validar.test.ts` (compara o texto da expressão com o da migration) |
| CA-84 | A | `README.md` linha 33, `LEIAME.md` linha 270, comentário da seção 7 da migration |
| RNF-01, RNF-02 | P | sem rolagem em todos os estados, também com valores extremos; nenhum texto menor que 13 px; o rodapé corta (D1) |
| RNF-03 | P | ver "O que não foi possível verificar" |
| RNF-04 | A | faixa com `aria-label`; horas por extenso; aviso sem anúncio (mon) |
| RNF-05 | A | mon "tela estreita ou em pé" |
| RNF-06 | A | 97 "chaves exatas"; 98 Q5 e Q6 |
| RNF-07 | A | parecer de desenho e parecer de código da Segurança (aprovado com ressalvas) e este parecer |
| RNF-08, RNF-10 | A | `afterEach` dos specs (nada gravado no navegador, só a vitrine chamada, CSP sem violação); nome com `<b>` aparece como texto |

## Convivência durante a publicação

Conferida lendo o código de `HEAD` contra o banco novo:

- **Página antiga com banco novo:** o monitor antigo exige só `projetos` e ignora as chaves novas. Como `agora` e `hoje` vêm só com agentes ativos, ele continua com os dez. A gestão antiga continua fazendo a conta com `duracao_ok_seg` e os mesmos fatores, e mostra o pendente como "Agente fora da lista desta página". Sem quebra.
- **Página nova com banco antigo:** sem `catalogo`, o monitor e a gestão caem no estado de erro, como manda o contrato 3.8 e 4.1. Os testes "resposta sem catalogo" (mon e ges) cobrem isso. Por isso o PR das páginas só pode ir para produção depois da migration `f` e do arquivo do catálogo aplicados (contrato 6.3, passo 4). Se a ordem se inverter, a TV fica em erro até a migration entrar.
- **`ta-aviso` nova com banco antigo:** o banco antigo recusa o código fora da lista (`formato`). Sem gravação indevida.

## O que eu rodei e o resultado

| O quê | Resultado |
|---|---|
| `bash supabase/tests/time_agentes/rodar.sh` (container `postgres:16` local, criado e removido por mim) | antes dos meus testes: 13 arquivos e 505 casos, todos passaram; depois: 14 arquivos e **516 casos, todos passaram** (o `98_qa_catalogo.sql` tem 11) |
| `node --test supabase/functions/ta-aviso/` (Node 26) | **35 de 35** passaram |
| `npx playwright test` (Chrome, `testes-tela/`) | antes: **203 passaram**; depois dos meus testes: **207 passaram**, entre eles os 2 do D1 marcados como falha esperada |
| Sabotagem 1 (local): `_vitrine_ordem` sem filtro | 97 acusou 4 casos (O2 e `ordem_30d`) e 98 acusou 1 (Q6) |
| Sabotagem 2 (local): regra dos 3 trocada por 1 | 97 acusou 2 casos e 98 acusou 1 (Q1) |
| Sabotagem 3 (local): o monitor aceitando código fora do catálogo em `agora` e `hoje` | 2 testes de mon falharam. Arquivo restaurado e conferido byte a byte |
| Prova manual da trava do limite de 5, com duas sessões ao mesmo tempo | a segunda esperou cerca de 2 s e foi recusada com `limite`; ficaram 5 pendentes |
| Prova manual da corrida "descarte durante um início" (B5 do parecer de código) | o início esperou o descarte e falhou com a chave estrangeira; 0 execuções e 0 linhas do código; o aviso inteiro foi desfeito |
| Capturas de pior caso em 1366×768 e 1920×1080, escuro e claro | sem rolagem; nome de 40 caracteres em 2 linhas com "…"; o rodapé corta (D1) |

As sabotagens rodaram só no banco descartável dos testes, que o `rodar.sh` apaga e recria, e no arquivo local restaurado. A última rodada foi limpa.

## Testes e roteiros que acrescentei

- `supabase/tests/time_agentes/98_qa_catalogo.sql` (novo, entra sozinho no `rodar.sh`): Q1 a Q9, descritos no topo do arquivo, e dois casos "INFO" que registram os números do R1 e do desvio dos contadores.
- `testes-tela/qa-monitor-horas.spec.js` (novo): estabilidade da grade quando só a ordem de uso muda (CA-32), e o rodapé em 1920 e 1366 (D1, com `test.fail`).
- `testes-tela/catalogo-gestao.spec.js`: um teste no fim, para o CA-77.

## O que não foi possível verificar

- **Supabase de verdade:** o agrupamento (collation) do projeto, o `pg_cron` e o comportamento sob a API real (PostgREST). Os testes usam um Postgres 16 com um esboço do Supabase. A expressão do código usa `collate "C"`, o que reduz o risco do agrupamento.
- **TV real e leitor de tela de verdade:** medi tamanhos e o texto do leitor de tela no navegador sem janela. Não houve leitura com NVDA ou VoiceOver nem teste num televisor.
- **Contraste numérico (RNF-03):** os testes conferem as cores do tema, não calculam a razão de 4,5 para 1. Pelas capturas, o texto do rodapé e os complementos em `--m-texto-3` parecem suficientes, mas isso não foi medido.
- **CA-09 com dados reais:** a comparação TV × gestão depende de a foto estar em dia. Coberto só pela regra, nos testes de banco.
- **Gancho do plugin (NV1):** está em outro repositório. Se ele mandar agentes que não são do time (como `general-purpose`), eles ocupam os 5 lugares de pendente.

## Ambiguidades para o Product Owner

1. **CA-51 a CA-53 e D12:** "terminadas" × "concluídas" (D3). Falta o OK do dono no texto da tela.
2. **CA-06 e CA-45 × RNF-01:** o RNF aceita "…" no texto que não cabe; os CAs pedem a frase no rodapé. Decidir qual vale quando os dois batem (D1).
3. **CA-72:** a data "dd/mm, hh:mm" difere do padrão das outras faixas do Fluxo ("dd/mm hh:mm"). Escolher um (D2).
4. **CA-47:** contar "sem sinal" para a regra dos 3 abre o caso do R1. Confirmar com a Segurança e o Arquiteto se o critério continua assim.
5. **Vocabulário:** o requisito fala em "desativado", e o arquivo e o banco falam em "aposentado". A tela mostra "Desativado". Vale unificar numa próxima versão do requisito.
6. **"Como calculamos":** o mockup v2 sugere que os papéis sem fator, inclusive pendentes, aparecem na tabela; o contrato monta a tabela só com o `catalogo` (inclui aposentados e exclui pendentes). Implementado pelo contrato.
7. **Grade com mais de 10 rodando:** pela regra de prioridade, um agente escondido que roda e passa à frente em "execuções de hoje" tira da tela outro que também está rodando. Com dois agentes alternando novas execuções, os cartões podem trocar várias vezes no dia. Está de acordo com a D2 e o CA-27, mas vale o dono saber.

## Reconferência (18/12/2026)

Rodada independente depois das correções de D1, D2, R1, B2 e B5, só em ambiente local (container `postgres:16` criado e removido por mim; Chrome sem janela com o Supabase simulado). O `requisitos.md` não foi lido como versão final, porque o PO está atualizando o arquivo. Usei a v3 e o contrato v2, como antes.

### Veredito final

**Aprovado com ressalvas, sem bloqueio para publicar.** D1 e R1 estão resolvidos, com testes que falham quando a correção é retirada. O D2 foi resolvido nas frases da faixa do pendente, mas falta uma frase (D2-resíduo). O D3 continua com o PO. Achei um defeito novo de baixa gravidade (D4). Não encontrei regressão causada pelas correções.

### Situação dos achados

| Achado | Situação | Evidência |
|---|---|---|
| D1, rodapé da TV | **Resolvido** | `monitor.css`, `.rodape` com `flex-wrap:wrap`. A altura extra sai só da grade (linha `1fr`). Em 1920×1080 e 1366×768, com o aviso do CA-45, o aviso de energia e "Backlog: nenhum projeto…", o rodapé passa para 2 linhas. Nenhuma frase cortada, sem rolagem. Sem o aviso, o rodapé continua numa linha, com a altura do mockup (3u). Os testes do `qa-monitor-horas.spec.js` estão sem `test.fail` |
| D1, efeito nos cartões, na faixa e nos totais | **Sem corte** | Teste novo "reconferência D1" (abaixo), com 6 cartões RODANDO e números de 4 dígitos. Comparei o mesmo estado com rodapé de 1 linha e de 2 linhas: os totais e a faixa de 30 dias ficam com a mesma altura (1920: totais 227 px, faixa 106 px; 1366: 162 px e 75 px); só o cartão perde 5 px (1920: de 268 para 263 px; 1366: de 190 para 185 px). Nenhum nome, selo, número, "hoje", rótulo, valor ou complemento passa a ter "…" ou a sair da própria caixa. Conferido também nas capturas dos temas escuro e claro, fora do repositório: `/private/tmp/claude-501/s/639121309121/scratchpad/reconf/` |
| D2, vírgula na data | **Resolvido em parte** | `app.js`: `fDMHv` em "Apareceu em…", "apareceu em…" e "a última em…" (5 pendentes). Ver o D2-resíduo |
| R1, regra da foto | **Resolvido** | `_foto_avancar` conta só `ok`, `falhou` e `interrompido` com `fim` no intervalo. A regra da tabela `execucoes` obriga duração nessas três situações, então cada avanço soma pelo menos 3 durações. Contrato 2.6, ADR 0003 e comentário da migration estão alinhados. Sabotagem local (a regra antiga, com "sem sinal" contando pelo prazo de 3 h): o 97 acusou 1 caso e o 98 acusou 3 (Q2: avança com 1 concluída e 2 "sem sinal"; diferença de 1260 s no lugar de 2760 s) |
| B2/B5, textos | Conferido | Contrato 2.5, itens 6 e 7 |
| D3, "após 10 concluídas" | Aberto (PO) | Sem mudança, como esperado |

### Defeitos que restam

- **D2-resíduo (Baixo, Dev Frontend ou PO).** Com menos de 5 pendentes e recusas antigas, a frase "O limite de 5 agentes não cadastrados foi atingido N vezes nos últimos 7 dias, a última em 18/12 15:20." continua sem vírgula (`app.js`, faixa "Avisos recusados por excesso de volume", `fDMH`). O teste `catalogo-gestao.spec.js` "recusas antigas com menos de 5 pendentes…" fixa esse formato sem vírgula. O CA-74 manda usar `{data}` no formato "dd/mm, hh:mm" e o mockup v2 mostra "18/12, 15:20" (linhas 283 e 347). Só que a frase divide o parágrafo com "O limite por origem… a última em dd/mm hh:mm", e a vírgula numa frase só deixaria o mesmo parágrafo com dois formatos. **Cabe ao PO decidir**; se ficar a vírgula, o Dev Frontend ajusta a frase e o teste.
- **D4 (Baixo, Dev Frontend, novo).** O rodapé do CA-45 mostra o número sem separador de milhar: "Os totais incluem 2345 execuções…", enquanto o total da mesma tela mostra "10.680" e os cartões mostram "1.000". O `monitor.js` (`execucoes`, linha 313) não usa o `fN` (`Intl.NumberFormat('pt-BR')`), que já existe no arquivo. Para reproduzir: `outros.execucoes = 2345`. Raro na prática (acima de 999 execuções de agentes fora do catálogo num dia). Não é regressão das correções.

### Regressões procuradas

- Rodapé de uma linha (estado normal): mesma altura do mockup; teste "sem agente fora do catálogo: continua numa linha só".
- Tela estreita, em pé e temas: a suíte inteira passou (213).
- Datas das outras faixas do Fluxo (teto diário, limite geral, limite por apelido ou origem) e do Registro: continuam com `fDMH`, sem vírgula, como antes.
- Foto: a primeira foto (sem `corte`) continua sendo gravada; `conferido_ate` avança mesmo sem foto nova; "sem sinal" entra na foto seguinte que avançar (97 G, 98 Q2).
- Duas consultas na tabela de terminadas (`count(*)` na foto e `count(duracao_s)` no resumo) dão o mesmo número, por causa da regra da tabela.

### O que rodei e o resultado

| O quê | Resultado |
|---|---|
| `rodar.sh` (container `qa-reconf-pg`, removido no fim) | 14 arquivos, **518 casos, todos passaram** (97: 73; 98: 12) |
| Sabotagem do R1 (`TA_SABOTAGEM`, só no banco descartável) | 97 com 1 falha e 98 com 3 falhas, como esperado |
| `node --test supabase/functions/ta-aviso/*.test.ts` (Node 26) | **35 de 35** passaram |
| `npx playwright test` (em `testes-tela/`) | antes do meu teste novo: **211 passaram**; depois: **213 passaram**, 0 falhas, nenhum `test.fail` |
| Sabotagem do CSS (sem `flex-wrap` no rodapé e complemento da faixa maior): arquivo restaurado e conferido com `cmp` | os 4 testes de rodapé do D1 e os 2 testes novos falharam |

### Teste acrescentado

- `testes-tela/qa-monitor-horas.spec.js`: "reconferência D1 1920×1080" e "… 1366×768". O teste compara o mesmo estado com e sem rodapé em várias linhas e verifica: nenhum texto cortado nos cartões, na faixa ou nos totais; nada sai da própria caixa; os totais e a faixa ficam com a mesma altura; só o cartão encolhe.

### Não verificado

- TV real e leitor de tela de verdade (como antes).
- O `requisitos.md` novo do PO (D3, CA-47, CA-10, D14), que estava em edição.
