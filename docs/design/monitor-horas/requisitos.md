# Modo monitor: números de 30 dias, 10 posições fixas e agentes novos

Requisitos do Product Owner, 18/12/2026, versão 4. Acompanha:

- a proposta de tela, versão 4 (`docs/design/monitor-horas/proposta.md`);
- os mockups aprovados (`docs/design/monitor-horas/mockup.html`, seção "Opção A: estados novos", e `docs/design/monitor-horas/mockup-gestao-pendente.html`);
- o contrato técnico do Arquiteto (`docs/design/monitor-horas/contrato.md`) e as decisões registradas em `docs/adr/0001` a `0004`;
- o parecer de desenho da Segurança e LGPD (`docs/design/monitor-horas/parecer-seguranca.md`);
- os pareceres sobre o que foi construído: o do QA (`docs/design/monitor-horas/parecer-qa.md`) e o da Segurança e LGPD (`docs/design/monitor-horas/parecer-seguranca-codigo.md`).

A entrega foi construída e revisada em 18/12/2026 (QA e Segurança: aprovado com ressalvas) e ainda não foi publicada. As pendências estão no `backlog.md` da raiz, itens BL-018 a BL-033.

**O que mudou na versão 4:** os critérios foram alinhados ao contrato técnico e aos dois pareceres sobre o que foi construído. Entraram as decisões D22 a D24 (seção 3) e a exceção da vírgula no CA-74. Mudaram de texto, com o mesmo número e a marca "(v4)": CA-05, CA-09, CA-10, CA-39, CA-46 a CA-48, CA-51 a CA-53, CA-57, CA-60, CA-61, CA-63, CA-68, CA-80, CA-81, CA-85 a CA-87 e CA-90, além do RNF-01, do RNF-06 e do RNF-07. O que era "desativado" passa a ser "aposentado" (seção 2). Foram fechadas cinco perguntas (seção 9), e entraram os conflitos 11 a 15 (seção 7).

**O que mudou na versão 3:** entraram as decisões D16 a D21 (seção 3) e os critérios CA-85 a CA-91: botão "Copiar" e quantidade de execuções no aviso da gestão (CAT-03) e campos de governança na lista de agentes (história nova CAT-04). Foram fechadas mais quatro perguntas (seção 9).

**O que mudou na versão 2:** entraram as decisões D10 a D15 (seção 3); os critérios CA-02, CA-05, CA-09, CA-10, CA-17, CA-27, CA-37 a CA-40, CA-43 e CA-45 foram reescritos, com o mesmo número; entraram os critérios CA-46 a CA-84; nove das onze perguntas em aberto foram fechadas (seção 9).

## 1. Objetivo

O Modo monitor é a página pública, sem login, que fica aberta na TV da equipe (`docs/monitor.html`). Hoje ela mostra dez agentes e os números do dia. Esta entrega faz três coisas:

1. Leva para a TV cinco números dos últimos 30 dias que hoje só aparecem na aba Atividade da página de gestão.
2. Prepara a tela para um time com mais de dez agentes, sem diminuir os cartões: a grade continua com 10 posições, e entra nelas quem está trabalhando ou é mais usado.
3. Define como um agente novo passa a existir para o painel, e o que acontece com as execuções de um agente que ainda não foi cadastrado.

## 2. Termos

- **Execução:** uma rodada de um agente.
- **Execução terminada:** a que acabou como concluída, falhou ou foi interrompida, ou a que ficou "sem sinal" (começou há mais de 3 horas e nunca avisou o fim).
- **Execução concluída:** a que terminou com sucesso. É o número do bloco "Concluídas".
- **Execução terminada com duração:** a que acabou como concluída, falhou ou foi interrompida. A "sem sinal" não tem duração, porque nunca avisou o fim.
- **Monitor:** a página pública para a TV da equipe.
- **Gestão:** a página com login, onde ficam as abas Fluxo e Atividade.
- **Vitrine:** o conjunto de dados que o painel publica sem login. É a única coisa que o monitor lê, a cada 30 segundos.
- **Atividade na vitrine:** chave que o administrador liga ou desliga na gestão. Desligada, o monitor não recebe nenhum número de atividade.
- **Lista de agentes (ou catálogo):** a relação dos agentes do time, com código, nome, linha de apoio, ordem e fator.
- **Código do agente:** o identificador curto do agente (por exemplo, `dev-backend`), em letras minúsculas sem acento, números e hífen.
- **Ordem do fluxo:** a ordem em que os agentes estão na lista.
- **Fator:** o número que transforma a duração do trabalho de um agente em horas estimadas de uma squad (equipe) humana.
- **Agente escondido:** está na lista, mas não está entre os 10 cartões da tela naquele momento.
- **Agente não cadastrado (ou pendente):** mandou execução, mas ainda não está na lista.
- **Agente ativo:** o que está na lista em "piloto" ou "aprovado". Os dois aparecem do mesmo jeito nas telas, e a página pública não sabe qual é piloto.
- **Agente aposentado:** continua na lista, com a situação "aposentado" no ciclo de vida. Não tem cartão no monitor, e o histórico dele continua nos totais. Até a versão 3 este documento dizia "desativado"; é a mesma coisa. Na gestão, o cartão dele ainda traz a palavra "Desativado" (conflito 13).
- **Hora cheia:** 13:00, 14:00, 15:00 e assim por diante.
- **Foto:** a cópia guardada dos números públicos de 30 dias e da ordem de uso. O monitor mostra sempre a última foto, e não a conta feita na hora.
- **SQL Editor:** a tela do Supabase (o serviço de banco de dados que o painel já usa) onde o dono aplica, à mão, os arquivos de mudança do banco.
- **PR:** pedido de mudança no repositório, que alguém revisa antes de valer.
- **Campos de governança:** três informações sobre cada agente, para a gestão do time: o dono (a área responsável por ele, nunca o nome de uma pessoa), a versão, e a situação no ciclo de vida (piloto, aprovado ou aposentado). No arquivo da lista, a situação fica no campo "ciclo".

## 3. Decisões do dono em 18/12/2026

D1 a D5 foram conferidas na proposta de tela. D6 a D9 foram tomadas na conversa de 18/12/2026, em resposta a perguntas diretas. D10 a D21 vieram depois, no mesmo dia, também em resposta a perguntas diretas, e foram repassadas ao Product Owner pela conversa principal. A D20 é diferente: foi incluída pela conversa principal, e o dono foi avisado e não se opôs. A D22 e a D23 chegaram ao Product Owner pela conversa principal, depois dos pareceres sobre o que foi construído; o Product Owner não viu a conversa com o dono.

| # | Decisão |
|---|---|
| D1 | Opção A: uma faixa "Últimos 30 dias" com cinco blocos, com menos destaque que a grade. |
| D2 | Grade com 10 posições fixas. Prioridade: rodando agora, depois execuções de hoje, depois ordem de uso em 30 dias, depois ordem do fluxo. Os demais ficam escondidos e entram quando passam a cumprir a condição. |
| D3 | Cartões estáveis: a grade é montada ao abrir a página e às 4h; durante o dia, quem entra ocupa a vaga de quem saiu. Sai o número do canto do cartão. |
| D4 | O total do time aparece em "Agentes usados hoje": "8 de 15", com "15 no time · 10 na tela". Sai o cartão "Rodando agora" do grupo Hoje. |
| D5 | Os totais somam todos os agentes, inclusive os escondidos. |
| D6 | A lista de agentes fica em arquivo no repositório e é atualizada por PR. Detalhada pela D10. |
| D7 | Execução de agente não cadastrado: é guardada, entra nos totais, nunca aparece no monitor, e a gestão avisa para cadastrar. |
| D8 | Os números públicos de 30 dias e a ordem de uso são atualizados a cada hora cheia. Completada pela D14. |
| D9 | Agente sem fator fica sem estimativa até alguém definir. O texto da tela é genérico e não cita o Cientista de dados. |
| D10 | O arquivo da lista é `time_agentes/catalogo_agentes.sql`. A cada agente novo, o dono faz o PR e aplica o arquivo no SQL Editor. As telas leem a lista do banco, e não de uma cópia própria. |
| D11 | Com agentes rodando sem cartão, o complemento de "Agentes usados hoje" passa a ser "● N rodando fora da tela". Agente não cadastrado não entra nessa conta. |
| D12 | Com menos de 10 execuções concluídas no período, as horas e a estimativa aparecem como "—", com "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas". Texto e contagem ajustados pela D22; até a versão 3 a decisão falava em "terminadas". |
| D13 | Trocar o fator de um papel recalcula a estimativa dos 30 dias inteiros com o fator novo. |
| D14 | Proteção dos números públicos (parecer de Segurança, mudança O1, opção a): a foto dos números de 30 dias e da ordem de uso só avança na hora cheia se pelo menos 3 execuções tiverem terminado com duração (concluída, com falha ou interrompida) desde a foto anterior. Até a versão 3 o texto dizia "terminado ou virado 'sem sinal'"; o sentido mais estreito está na D23. |
| D15 | Aprovados os mockups da versão 4 e os textos da proposta versão 4: aviso de agente não cadastrado na aba Fluxo da gestão; gestores veem o aviso e o código, e só o administrador vê o arquivo e o comando; textos de papel sem fator ("exclui papéis sem fator" na TV; na gestão, até 2 nomes e, a partir de 3, a contagem); orientação de 24 caracteres no nome e 30 na linha de apoio para a TV, com o limite do banco em 40 e 60. |
| D16 | O fator de um agente novo é definido pelo Cientista de dados, a partir de uma análise padronizada, igual para todos os papéis. A mesma análise revê os fatores atuais, que vieram do painel antigo. Até haver fator, o agente fica sem estimativa (D9). A análise é o item BL-029 e não faz parte desta entrega. |
| D17 | A TV não ganha frase avisando que os números de 30 dias não são atualizados na hora. |
| D18 | Entra nesta entrega o botão "Copiar" ao lado do comando de descarte, no aviso da gestão. Só o administrador o vê. |
| D19 | A controladora dos dados do painel é a Realbem. |
| D20 | Entra nesta entrega a quantidade de execuções de cada agente não cadastrado no aviso da gestão (recomendação R1 do parecer), por exemplo "· 4 execuções". |
| D21 | A lista de agentes ganha campos de governança: dono, versão e situação do ciclo de vida (piloto, aprovado, aposentado). Nunca aparecem na página pública, e nesta entrega não há tela para eles. O Arquiteto detalha no contrato. |
| D22 | O mínimo de 10 para mostrar as horas e a estimativa conta as execuções concluídas, e não as terminadas. Os textos da TV passam a ser "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas". Confirmado pelo dono no chat em 18/12/2026. Fecha o defeito D3 do parecer do QA. |
| D23 | Para o mínimo de 3 da D14 contam só as execuções terminadas com duração (concluída, com falha ou interrompida). A execução "sem sinal" nunca faz a foto avançar, nem sozinha nem em grupo; ela entra nas contagens na próxima foto que avançar. A decisão do dono ("3 execuções", D14) continua valendo, com esse sentido mais estreito. Motivo: risco R1 do parecer do QA, em que uma concluída e duas "sem sinal" na mesma hora deixavam à mostra a duração e o resultado de uma execução só. Correção feita pelo Dev Backend e reconferida pelo QA em 18/12/2026 (`parecer-qa.md`, "Reconferência"); a nota está no ADR 0003. A confirmar: o Product Owner não viu o registro do OK do dono, que o parecer do QA pede. |
| D24 | O dono aceita o risco que sobra nos números públicos (achado B1 do parecer de código da Segurança) e quer a atividade ligada na vitrine já nesta publicação. Decidido no chat em 18/12/2026 e repassado pela conversa principal; registrado no ADR 0003 (decisão 6 e "Consequências"), conferido pelo Product Owner. O passo de ligar está no roteiro de publicação do DevOps. |

## 4. Histórias de usuário e critérios de aceite

Os critérios são numerados de CA-01 a CA-91, em sequência única, para o QA citar cada um. Os números de CA-01 a CA-45 são os da versão 1; os que mudaram de texto estão marcados com "(v2)" ou, nesta versão, com "(v4)". Os critérios novos (CA-46 em diante) aparecem dentro da história a que pertencem, e por isso a ordem dos números não é contínua de uma história para a outra.

### MON-01: Cinco números dos últimos 30 dias na TV (Essencial)

Como pessoa da equipe que olha a TV, quero ver os cinco números dos últimos 30 dias, para ter noção do volume e do resultado do trabalho dos agentes sem entrar na gestão.

- **CA-01:** Dado que a atividade está ligada na vitrine e houve execuções no período, quando o monitor é aberto, então aparece a faixa "Últimos 30 dias" com cinco blocos, nesta ordem: Execuções; Concluídas; Não concluídas; Horas de trabalho dos agentes; Horas de uma squad humana.
- **CA-02 (v2):** Dado o bloco Execuções, quando ele é exibido, então o complemento é "de todos os agentes", como no mockup aprovado (seção "Opção A: estados novos"). A tabela de textos da proposta ainda traz "iniciadas no período"; vale o mockup (ver conflito 6).
- **CA-03:** Dado o bloco Concluídas, quando há 10 ou mais execuções terminadas no período, então o complemento é "N% das que terminaram"; quando há menos de 10, é "Das N que terminaram".
- **CA-04:** Dado o bloco Não concluídas, quando ele é exibido, então o complemento é "Falhou X · Interrompidas Y · Sem sinal Z", e X + Y + Z é igual ao número do bloco; quando o número é zero, o complemento é "Nenhuma".
- **CA-05 (v4):** Dado o bloco Horas de trabalho dos agentes, quando há 10 ou mais execuções concluídas no período, então o valor segue o formato da gestão ("52 min", "13 h 38 min" e, a partir de 100 horas, "523 h") e o complemento é "Média de N min por execução". Com menos de 10, vale o CA-51.
- **CA-06:** Dado o bloco Horas de uma squad humana, quando ele é exibido, então o complemento começa com "Estimativa", e o rodapé da página traz a frase "Squad humana: estimativa, duração × fator de cada papel."
- **CA-07:** Dada a tela completa, quando se comparam os tamanhos de letra, então os valores da faixa são menores que o número "hoje" de cada cartão e que os números do grupo Hoje.
- **CA-08:** Dado um time com agentes escondidos, aposentados e não cadastrados, quando a faixa é exibida, então os cinco números somam as execuções de todos eles.
- **CA-09 (v4):** Dado um conjunto de execuções de teste em que nada mudou depois da última foto (nenhuma execução começou, terminou, virou "sem sinal" ou saiu do período de 30 dias), quando se compara a faixa do monitor com a aba Atividade da gestão em "30 dias", então os três números de contagem são iguais nas duas telas; e, havendo 10 ou mais execuções concluídas no período, as duas horas são iguais depois de arredondadas para o minuto. Com menos de 10 concluídas, a TV mostra "—" (CA-51) e a gestão mostra as horas, porque a gestão não tem esse mínimo. Fora dessa situação, a gestão pode estar à frente da TV: ela conta até o momento da consulta, e a foto vai só até o início da hora cheia (ver CA-10 e CA-46).

### MON-02: Números públicos de 30 dias protegidos: hora cheia e mínimo de 3 (Essencial)

Como dono do painel, quero que os números públicos de 30 dias e a ordem de uso só mudem na hora cheia, e só quando pelo menos 3 execuções tiverem terminado desde a última mudança, para que ninguém consiga descobrir, olhando a TV, quanto durou ou como terminou uma execução específica.

Nos critérios desta história, "contam para o mínimo de 3" só as execuções terminadas com duração: concluída, com falha ou interrompida (D23). Execução que apenas começou e execução que virou "sem sinal" não contam, nem sozinhas nem em grupo.

- **CA-10 (v4):** Dado que uma execução termina às 14:20, quando o monitor faz leituras entre 14:20 e 14:59, então nenhuma delas inclui essa execução nos cinco números nem na ordem de uso em 30 dias, e os números mudam no máximo uma vez nesse intervalo (quando a foto das 14:00 ainda não tinha sido tirada). A foto das 15:00 é tirada no primeiro aviso de execução que o painel recebe, ou na primeira vez que alguém abre a gestão, depois das 15:00, e não necessariamente às 15:00 em ponto; sem aviso e sem ninguém na gestão, os números podem ficar horas iguais. Ela passa a incluir a execução das 14:20 somente se, desde a foto anterior, pelo menos 3 execuções contarem para o mínimo; com menos de 3, os números continuam idênticos aos da foto anterior. Em qualquer caso, a foto de uma hora cheia nunca inclui o que terminou depois dela.
- **CA-11:** Dado o mesmo cenário, quando o monitor lê a cada 30 segundos, então os cartões (aceso ou parado, e o número "hoje") e o grupo Hoje continuam mudando a cada leitura, como já acontece.
- **CA-46 (v4, execução isolada):** Dado que só 1 ou 2 execuções terminaram com duração desde a foto anterior, quando passam uma ou mais horas cheias, então nenhum dos cinco números nem a ordem de uso muda, mesmo que no mesmo intervalo outras execuções tenham começado ou virado "sem sinal", em qualquer quantidade. Dois casos precisam de teste próprio: (a) 1 execução concluída e 2 que viraram "sem sinal" na mesma hora não fazem a foto avançar; (b) 3 ou mais que viraram "sem sinal", sem nenhuma terminada com duração, também não.
- **CA-47 (v4, acúmulo):** Dado o cenário do CA-46, quando a terceira execução termina com duração, então, na hora cheia seguinte, a foto avança e passa a incluir de uma vez tudo o que aconteceu desde a foto anterior, inclusive as execuções que começaram e as que viraram "sem sinal" nesse intervalo. As três não precisam terminar na mesma hora: a contagem acumula de uma hora cheia para a outra até a foto avançar.
- **CA-48 (v4, outras mudanças entre duas fotos):** Dado que, depois de uma foto, alguém troca o fator de um papel, apaga as execuções de um apelido, descarta um agente não cadastrado ou aplica a lista de agentes, quando o monitor lê antes do avanço seguinte da foto, então os cinco números continuam idênticos aos da foto. A ordem de uso é conferida com a lista de agentes a cada leitura: agente que deixou de ser ativo (aposentado ou descartado) sai dela na hora, agente que acabou de entrar na lista vai para o fim, e a ordem dos demais entre si não muda. Decorre do parecer de Segurança (mudança O1, opção a).
- **CA-49 (troca de fator):** Dado que o fator de um papel foi trocado, quando a gestão é aberta, então a estimativa de todo o período já aparece recalculada com o fator novo; no monitor, a estimativa recalculada dos 30 dias inteiros aparece a partir do avanço seguinte da foto.
- **CA-50:** Dada a resposta pública que a página recebe, quando ela é examinada, então não traz a data nem a hora em que a foto foi tirada.

### MON-03: Estados da faixa (Essencial)

Como pessoa da equipe, quero que a faixa diga claramente quando não há número para mostrar, para não confundir falta de dado com zero.

- **CA-12 (zero no período):** Dado que não houve nenhuma execução nos últimos 30 dias, quando a faixa é exibida, então mostra "0", "0", "0", "0 min" e "0 min", em tom mais apagado, com os complementos "Nenhuma no período", "—", "Nenhuma", "—" e "Estimativa". Este estado vale sempre que o número de execuções é zero, e tem preferência sobre o CA-51.
- **CA-13 (sem dados):** Dado que a página está carregando, a leitura falhou ou o servidor ainda não envia esses números, quando a faixa é exibida, então os cinco blocos ficam no lugar com "—" e "sem dados", e o resto da tela não muda de tamanho nem de posição.
- **CA-14 (atividade desligada na vitrine):** Dado que a atividade está desligada na vitrine, quando o monitor é aberto, então: a faixa fica igual ao estado "sem dados"; o aviso acima da grade mostra "A atividade dos agentes não está publicada agora."; os cartões mostram "—"; o grupo Hoje some, como já acontece; e a resposta que a página recebe não traz nenhum número de 30 dias nem a ordem de uso.
- **CA-15 (sem conexão):** Dado que o monitor está sem conseguir ler há mais de 5 minutos, quando a faixa é exibida, então os últimos números lidos continuam na tela em tom mais apagado e o rótulo da faixa passa a ser "30 DIAS / ATÉ HH:MM", com a hora da última leitura boa. O mesmo vale na virada da meia-noite sem leitura nova.
- **CA-16 (manhã zerada):** Dado que ninguém rodou hoje e houve execuções nos 30 dias anteriores, quando o monitor é aberto de manhã, então o grupo Hoje mostra "0" em "Execuções hoje" e "0 de N" em "Agentes usados hoje", todos os cartões estão parados com "hoje" em zero, e a faixa "Últimos 30 dias" mostra os números do período, não zeros.
- **CA-51 (v4, menos de 10 concluídas):** Dado que houve execuções no período e menos de 10 foram concluídas (o número do bloco Concluídas é menor que 10), quando a faixa é exibida, então os blocos Execuções, Concluídas e Não concluídas mostram as contagens normais; "Horas de trabalho dos agentes" mostra "—", em tom mais apagado, com o complemento "Aparece após 10 concluídas"; e "Horas de uma squad humana" mostra "—", com o complemento "Estimativa · após 10 concluídas". Nesse estado o texto "exclui papéis sem fator" nunca aparece. Leitor de tela: "Horas de trabalho dos agentes: aparecem após 10 execuções concluídas". Textos e contagem confirmados pelo dono (D22). O complemento do bloco Concluídas (CA-03) não muda e continua falando das que terminaram: com 12 terminadas, das quais 8 concluídas e 4 "sem sinal", a TV mostra "67% das que terminaram" em Concluídas e "—" nas duas horas.
- **CA-52 (v4, limite do mínimo):** Dado um período com exatamente 9 execuções concluídas, quando a faixa é exibida, então vale o CA-51, qualquer que seja o número de execuções que falharam, foram interrompidas ou ficaram "sem sinal"; com exatamente 10 concluídas, as duas horas aparecem com valor.
- **CA-53 (v4):** Dada a resposta pública que a página recebe com menos de 10 concluídas, quando ela é examinada, então não traz a soma das durações nem a estimativa (os dois campos vêm vazios): não é só a tela que as esconde.

### MON-04: Agente sem fator fica fora da estimativa (Essencial)

Como dono do painel, quero que um agente sem fator definido fique fora da estimativa de squad humana, para não publicar uma estimativa sem base.

- **CA-17 (v2):** Dado que um papel sem fator (cadastrado sem fator ou não cadastrado) tem execução concluída com duração no período, quando a faixa do monitor é exibida, então o valor de "Horas de uma squad humana" soma só os agentes com fator, e o complemento é "Estimativa · exclui papéis sem fator", sem citar o nome de nenhum agente.
- **CA-18:** Dado que nenhum agente sem fator tem execução concluída com duração no período, quando a faixa é exibida, então o complemento é só "Estimativa".
- **CA-19:** Dado um agente novo incluído na lista sem fator, quando ele roda, então aparece normalmente nos cartões, nas contagens e nas horas de trabalho dos agentes, fica fora da estimativa, e nenhum fator padrão é aplicado a ele.
- **CA-54 (texto na gestão):** Dado o cartão "Horas de uma squad humana (estimativa)" da aba Atividade, quando há papéis sem fator com execução concluída no período, então o texto é: com 1 papel, "Não inclui {Nome}, sem fator."; com 2, "Não inclui {Nome 1} e {Nome 2}, sem fator."; com 3 ou mais, "Não inclui {N} papéis sem fator."; com nenhum, não há texto além de "Como calculamos". Os nomes vêm na ordem do fluxo, e o agente não cadastrado aparece depois, pelo código. A frase antiga "Sem o Cientista de dados, que não tem fator." deixa de existir.
- **CA-55:** Dada a gestão, quando a estimativa é exibida, então o valor vem pronto do servidor e é o mesmo que a conta de hoje (duração das concluídas × fator de cada papel) daria para os mesmos dados; a tabela "Como calculamos" mostra os nomes e os fatores da lista de agentes.

### GRD-01: Dez posições fixas, com quem está trabalhando ou é mais usado (Essencial)

Como pessoa da equipe, quero ver na TV os agentes que estão rodando e os mais usados, em cartões que não ficam trocando de lugar, para acompanhar o trabalho mesmo quando o time tiver mais de dez agentes.

Ordem de prioridade, em que cada critério só desempata o anterior: (1) rodando agora; (2) mais execuções hoje; (3) melhor posição na ordem de uso dos últimos 30 dias; (4) ordem do fluxo.

- **CA-20:** Dada uma lista com mais de 10 agentes, quando o monitor é exibido, então a grade tem exatamente 10 cartões, em 5 colunas e 2 fileiras, no formato completo de hoje (nome, linha de apoio, situação e número "hoje"), e não há lista, contador "Mais N" nem outro sinal de quais são os escondidos.
- **CA-21 (montagem):** Dado que a página é aberta ou chega a recarga diária das 4h, quando a grade é montada, então entram os 10 agentes de maior prioridade, dispostos na ordem do fluxo.
- **CA-22 (manhã zerada):** Dado que ninguém está rodando e ninguém rodou hoje, quando a grade é montada, então entram os 10 mais usados nos últimos 30 dias, na ordem do fluxo; se ninguém rodou em 30 dias, entram os 10 primeiros da lista.
- **CA-23 (entrada de um escondido):** Dado um agente escondido que começa a rodar, quando chega a leitura seguinte (até 30 segundos), então ele aparece já aceso, na vaga do cartão de menor prioridade, e os outros 9 cartões não mudam de lugar.
- **CA-24 (empate):** Dado um agente escondido com prioridade igual à do cartão de menor prioridade na tela, quando chega uma leitura, então nada muda: fica quem já está.
- **CA-25:** Dado um agente que estava rodando e parou, quando chega a leitura seguinte, então ele continua no mesmo lugar, como parado, enquanto estiver entre os 10 de maior prioridade.
- **CA-26 (duas trocas juntas):** Dados dois agentes escondidos que ganham vaga na mesma leitura, quando a tela é atualizada, então a primeira vaga livre, contando da esquerda para a direita e de cima para baixo, vai para o de maior prioridade.
- **CA-27 (v2, mais de 10 rodando):** Dados 11 ou mais agentes rodando ao mesmo tempo, quando o monitor é exibido, então os 10 cartões estão acesos; quando um deles para, a vaga vai para um agente que continua rodando e estava escondido; "Execuções hoje" e "Agentes usados hoje" contam todos, inclusive os que rodam fora da tela; e o complemento de "Agentes usados hoje" segue a história GRD-03.
- **CA-28 (troca de ocupante):** Dada uma troca de ocupante, quando ela acontece, então o conteúdo do cartão sai e o novo entra no mesmo lugar em até 0,6 segundo, sem deslizar, sem piscar e sem selo de "novo"; se o computador estiver configurado para reduzir animações, a troca é instantânea.
- **CA-29:** Dado qualquer tamanho de time, quando um cartão é exibido, então ele não tem número no canto.
- **CA-30 (até 10 agentes):** Dada uma lista com 10 agentes ou menos, quando o monitor é exibido, então todos aparecem, na ordem do fluxo, e não há troca de ocupante.
- **CA-31 (sem a ordem de uso):** Dado que a resposta não traz a ordem de uso em 30 dias, quando a grade é montada ou atualizada, então a regra funciona com os critérios 1, 2 e 4, sem erro na tela.
- **CA-32:** Dado que a ordem de uso em 30 dias só muda com o avanço da foto (CA-10 e CA-46), quando o uso de um agente escondido cresce entre duas fotos, então ele não troca de lugar com ninguém por esse motivo antes do avanço; rodar ou ter execução hoje continua valendo na hora.
- **CA-56 (lista que muda):** Dado que a lista de agentes mudou entre duas leituras (agente novo, nome trocado ou agente aposentado), quando chega a leitura seguinte, então o monitor monta as 10 posições de novo, como faz ao abrir a página.

### GRD-02: Total de agentes do time na tela (Essencial)

Como pessoa da equipe, quero saber quantos agentes o time tem, para entender que a tela mostra só uma parte deles.

- **CA-33:** Dada uma lista com 15 agentes, dos quais 8 tiveram execução hoje, quando o grupo Hoje é exibido e nenhum agente roda fora da tela, então "Agentes usados hoje" mostra "8 de 15", com o complemento "15 no time · 10 na tela".
- **CA-34:** Dado um agente escondido que teve execução hoje, quando o grupo Hoje é exibido, então ele conta no primeiro número de "Agentes usados hoje".
- **CA-35:** Dada uma lista com 10 agentes ou menos, quando o grupo Hoje é exibido, então "Agentes usados hoje" fica como é hoje ("6 de 10", com "dos agentes desta tela").
- **CA-36:** Dado o grupo Hoje, quando ele é exibido, então tem só dois cartões: "Execuções hoje", com o complemento "desde 0h, de todos os agentes", e "Agentes usados hoje". O cartão "Rodando agora" não existe mais.
- **CA-57 (v4):** Dado o total do time, quando ele é exibido, então é a quantidade de agentes ativos da lista (em piloto ou aprovados): agentes aposentados e não cadastrados não entram nele.

### GRD-03: Aviso de agentes rodando fora da tela (Essencial)

Como pessoa da equipe, quero saber quando há agentes rodando que não cabem nos 10 cartões, para não achar que só os 10 acesos estão trabalhando.

- **CA-58:** Dada uma lista com 15 agentes, dos quais 12 estão rodando, quando o grupo Hoje é exibido, então o complemento de "Agentes usados hoje" é "● 2 rodando fora da tela", no lugar de "15 no time · 10 na tela"; o valor continua no formato "12 de 15"; e nenhum elemento novo aparece na tela.
- **CA-59 (como se conta):** Dado um único agente da lista rodando sem cartão, com duas execuções ao mesmo tempo, quando o grupo Hoje é exibido, então o texto é "● 1 rodando fora da tela": conta-se o agente, não a execução.
- **CA-60 (v4, quem não conta):** Dado um agente não cadastrado ou aposentado que está rodando, quando o grupo Hoje é exibido, então ele não entra no número de "rodando fora da tela".
- **CA-61 (v4, quando some):** Dado que o número de agentes rodando sem cartão volta a zero, quando chega a leitura seguinte, então o complemento volta a ser "15 no time · 10 na tela". O aviso também não aparece com dado antigo (sem leitura boa há 5 minutos ou mais, que é a regra que a página já usa para marcar dado antigo), com a atividade desligada na vitrine, nem com 10 agentes ou menos na lista.
- **CA-62 (forma):** Dado o aviso, quando ele é exibido, então tem o mesmo tamanho de letra dos outros complementos, a cor do selo RODANDO e peso de negrito; o leitor de tela lê "1 agente rodando fora da tela" ou "N agentes rodando fora da tela", sem ler o "●"; e a mudança não é anunciada em voz a cada leitura.

### CAT-01: Agente novo entra pela lista em arquivo (Essencial)

Como dono do painel, quero incluir um agente novo mudando o arquivo da lista por PR e aplicando-o no SQL Editor, para que ele passe a aparecer no monitor e na gestão sem publicar as páginas de novo.

- **CA-37 (v2):** Dado um agente incluído em `time_agentes/catalogo_agentes.sql` por um PR aprovado, quando o dono aplica o arquivo no SQL Editor, então, na leitura seguinte, o agente aparece na gestão e no monitor com nome, linha de apoio e posição na ordem do fluxo (no monitor, sujeito à regra das 10 posições), e o total do time em "Agentes usados hoje" sobe em 1, sem nenhuma publicação de página.
- **CA-38 (v2):** Dada a lista aplicada, quando se abrem a gestão e o monitor, então as duas telas mostram os mesmos agentes, com os mesmos nomes e na mesma ordem, porque nenhuma delas guarda lista própria. Se a resposta do servidor vier sem a lista, a tela mostra o estado de erro que já existe, e não uma lista antiga. Na versão 1 este critério pedia uma conferência automática entre as cópias da lista; com a D10 sobra uma lista só.
- **CA-39 (v4):** Dado um agente com o ciclo "aposentado" no arquivo, quando o arquivo é aplicado e o monitor é exibido, então ele não tem cartão, não conta no total do time, e as execuções antigas dele continuam nos totais. Na gestão, ele aparece marcado como "Desativado" se teve execução no período, e não aparece se não teve. As execuções que ele mandar depois de aposentado são aceitas e entram nos totais, sem aviso próprio: na TV, contam na soma dos agentes fora do catálogo (CA-45 e CA-81). Aposentar é tirar das telas, e não bloquear.
- **CA-63 (v4, arquivo com erro):** Dado um arquivo com a lista vazia; com código repetido ou fora do formato; com agente sem nome ou sem linha de apoio; com fator zero, negativo, acima de 1000 ou com mais de duas casas decimais; com ciclo ausente ou diferente de "piloto", "aprovado" e "aposentado" (o arquivo não aceita "pendente"); com dono fora das regras de texto (CA-91) ou com mais de 40 caracteres; com versão fora do formato 1.2.3; com campo faltando ou campo desconhecido (inclusive o antigo campo de ativo ou inativo, que deixou de existir); ou sem um agente que já está na lista (para tirar um agente das telas, o ciclo dele passa a "aposentado"), quando o dono o aplica, então a aplicação falha inteira e nada muda no painel. Fator, dono e versão podem vir vazios.
- **CA-64:** Dado um arquivo já aplicado, quando ele é aplicado de novo sem mudança, então nada muda.
- **CA-65 (limites de texto):** Dado um nome com mais de 40 caracteres ou uma linha de apoio com mais de 60, quando o arquivo é aplicado, então a aplicação falha (CA-63). Nome com até 40 e linha de apoio com até 60 são aceitos.
- **CA-66 (texto longo na TV):** Dado um agente com nome de 40 caracteres e linha de apoio de 60, quando o cartão dele é exibido em 1920×1080 e em 1366×768, então o nome ocupa no máximo duas linhas e a linha de apoio uma, o que não cabe termina em "…", o cartão não muda de tamanho, o nome completo continua disponível para o leitor de tela, e a gestão mostra os dois textos inteiros.
- **CA-67 (orientação no arquivo):** Dado o arquivo `time_agentes/catalogo_agentes.sql`, quando alguém o abre para incluir um agente, então encontra no topo a orientação: "Nome: até 24 caracteres, sem palavra com mais de 14. Linha de apoio: até 30 caracteres. Mais que isso aparece cortado com '…' na TV."

### CAT-02: Execução de agente não cadastrado é guardada (Essencial)

Como dono do painel, quero que a execução de um agente ainda não cadastrado seja guardada, para não perder números enquanto o cadastro não é feito.

Situação de hoje, conferida no código em 18/12/2026: a execução de um agente fora da lista é recusada nos dois pontos de entrada (no recebimento do aviso e no banco) e se perde.

- **CA-40 (v2):** Dado um agente que não está na lista e cujo código está no formato válido, quando o plugin manda o aviso de início de uma execução dele, então a execução é guardada, e não recusada, e o agente passa a constar como não cadastrado. Aviso de fim ou de falha de um código desconhecido, sem um início antes, não cria agente não cadastrado.
- **CA-41:** Dada uma execução guardada de agente não cadastrado, quando o monitor é exibido, então ela conta em "Execuções hoje" e nos cinco números de 30 dias.
- **CA-42:** Dado um agente não cadastrado, com execução rodando ou não, quando o monitor é exibido, então ele não tem cartão, e nem o nome nem o código dele aparecem na tela ou na resposta pública que a página recebe (ver também CA-80).
- **CA-43 (v2):** Dado que existe agente não cadastrado, quando quem tem acesso à aba Fluxo abre a gestão, então vê o aviso descrito na história CAT-03; o aviso some quando o agente entra na lista ou é descartado.
- **CA-44:** Dado um agente não cadastrado que depois entra na lista, quando a gestão e o monitor são exibidos, então as execuções já guardadas aparecem no nome dele.
- **CA-45 (v2):** Dado um agente não cadastrado com execução hoje, quando o grupo Hoje é exibido, então ele não conta em "Agentes usados hoje", e o rodapé mostra "Os totais incluem N execuções de agente que não está no catálogo." (confirmado pela D11 e pelos textos aprovados na D15).
- **CA-68 (v4, limite de 5):** Dado que já existem 5 agentes não cadastrados, quando chega o aviso de início de um sexto código desconhecido, então ele é recusado: a execução não é guardada, o código não passa a constar como não cadastrado, e a tentativa não conta no teto diário de execuções. A tentativa conta nos limites de volume que já existem (por apelido, por origem e geral), como qualquer outro aviso recusado por limite, e a recusa é contada para o aviso da gestão (CA-74). Com dois avisos de códigos novos chegando ao mesmo tempo quando há 4 não cadastrados, só um entra: nunca ficam 6.
- **CA-69 (descarte):** Dado um agente não cadastrado que foi um engano, quando o administrador roda no SQL Editor o comando de descarte com o código dele, então as execuções guardadas dele são apagadas, ele deixa de constar como não cadastrado, e o lugar entre os 5 fica livre. O comando não age em agente que já está na lista, nem em código que não existe.
- **CA-70:** Dado um agente não cadastrado que ficou sem nenhuma execução guardada, quando a rotina diária de limpeza roda, então ele deixa de constar como não cadastrado.

### CAT-03: Aviso de agente não cadastrado na gestão (Essencial)

Como administrador ou gestor do painel, quero ser avisado na gestão de que há agente a cadastrar, para cadastrá-lo, descartá-lo ou pedir isso a quem pode.

Textos e posição conforme o mockup aprovado `mockup-gestao-pendente.html` e a proposta versão 4, seção "Gestão: agente não cadastrado e papel sem fator". Nos textos abaixo, `{código}` é o código do agente, e `{data}` vem no formato dd/mm, hh:mm (com uma exceção, no CA-74).

- **CA-71 (onde):** Dado que existe agente não cadastrado, quando alguém abre a aba Fluxo, então há uma faixa de atenção, com o ícone ⚠, no alto da aba, depois do aviso de autoria e nesta ordem entre as faixas de alerta: limite geral, teto diário, agente não cadastrado, limite por apelido ou origem, dias sem aviso. A aba Fluxo ganha o sinal ⚠, lido como "Fluxo, com alerta" pelo leitor de tela.
- **CA-72 (título):** Dada a faixa, quando ela é exibida, então o título é: com 1, "Agente ainda não cadastrado: `{código}`." seguido de "Apareceu em {data}."; com 2 a 4, "{N} agentes ainda não cadastrados.", seguido de uma linha por código ("`{código}` apareceu em {data}"), do mais novo para o mais antigo; com 5, "5 agentes ainda não cadastrados: o limite foi atingido."
- **CA-73 (o que acontece):** Dada a faixa, quando ela é exibida, então traz: com 1, "As execuções dele estão guardadas e entram nos números, mas ele não aparece no Modo monitor e fica fora da estimativa de horas."; com 2 ou mais, a mesma frase no plural ("As execuções deles estão guardadas e entram nos números, mas eles não aparecem no Modo monitor e ficam fora da estimativa de horas.").
- **CA-74 (limite atingido):** Dados 5 agentes não cadastrados, quando a faixa é exibida, então traz "Cadastre ou descarte pelo menos um para abrir lugar." e: se já houve recusa, "Enquanto houver 5, as execuções de qualquer outro agente novo são recusadas e se perdem. Isso já aconteceu {V} vez(es) nos últimos 7 dias, a última em {data}."; se ainda não houve, "Enquanto houver 5, as execuções de qualquer outro agente novo serão recusadas e não ficam guardadas." Com menos de 5 e recusas nos últimos 7 dias, a faixa "Avisos recusados por excesso de volume", que já existe, traz "O limite de 5 agentes não cadastrados foi atingido {V} vez(es) nos últimos 7 dias, a última em {data}." Exceção (v4): só nesta última frase, a da faixa "Avisos recusados por excesso de volume", a data vem sem a vírgula ("18/12 15:20"), para ficar igual às outras frases do mesmo parágrafo, que já usam esse formato. Decisão da conversa principal em 18/12/2026, depois do ponto "D2-resíduo" da reconferência do QA; o mockup versão 2 mostra essa frase com vírgula, e aqui vale a exceção. Nas frases da faixa do agente não cadastrado, a data continua com a vírgula.
- **CA-75 (administrador):** Dado um administrador do painel, quando ele vê a faixa, então ela traz, nesta ordem: "Para cadastrar: inclua o código no arquivo `time_agentes/catalogo_agentes.sql`, com nome, linha de apoio e fator, num PR. Depois do merge, aplique o arquivo no SQL Editor do Supabase. As execuções guardadas passam para o nome dele."; e depois "Se o código for um engano, descarte no SQL Editor. Isso apaga as execuções guardadas dele.", com o comando de descarte numa caixa própria. Com 1 agente, o comando já vem com o código dele; com 2 ou mais, vem com a palavra `código` no lugar, e o texto manda trocar por um da lista.
- **CA-76 (gestor):** Dado um gestor da ferramenta que não é administrador, quando ele vê a faixa, então vê o título, o código, a data e o que acontece (CA-72 a CA-74), e, no lugar das instruções, "Para cadastrar ou descartar, avise um administrador do painel." Ele não vê o caminho do arquivo nem o comando.
- **CA-77 (quando some e como é lida):** Dado que não há mais agente não cadastrado, quando a aba é atualizada, então a faixa some sozinha, e o sinal ⚠ da aba também, se não houver outro alerta. A faixa não é anunciada em voz a cada atualização.
- **CA-78 (cartão na lista de agentes):** Dado um agente não cadastrado com execução no período, quando a lista de agentes da gestão é exibida, então o cartão dele vem no fim da lista, com o código no lugar do nome, em letra de largura fixa; a linha de apoio "⚠ Ainda não cadastrado"; "Estimativa de squad humana: sem estimativa"; e o link "Ver as execuções", como nos outros cartões. O texto antigo "Agente fora da lista desta página" deixa de existir.
- **CA-79 (forma):** Dada a faixa, quando ela é exibida no computador e no celular, então o código aparece sempre como texto puro, em letra de largura fixa; o comando pode ser selecionado inteiro com um clique; e o caminho do arquivo e o comando quebram de linha no celular, sem rolagem lateral.
- **CA-85 (v4, botão "Copiar", D18):** Dado um administrador do painel vendo a faixa, quando ele aciona o botão "Copiar" ao lado do comando de descarte, então o comando inteiro, e só ele, vai para a área de transferência, e a tela confirma que copiou, em texto e de forma que o leitor de tela anuncie. O botão funciona com teclado. O gestor que não é administrador não vê o botão, porque não vê o comando (CA-76). Conforme o mockup atualizado (`mockup-gestao-pendente.html`, versão 2): a confirmação é "✓ Copiado", por 3 segundos; se a cópia não funcionar, o comando fica selecionado na tela para copiar à mão. O botão só aparece quando o comando traz um código no formato válido.
- **CA-86 (v4, quantidade de execuções, D20):** Dada a faixa, quando ela é exibida, então cada agente não cadastrado traz, depois da data, a quantidade de execuções guardadas dele, no formato "· 4 execuções" (com uma, "· 1 execução"), para administradores e gestores. A quantidade é só o número: sem apelido, sem projeto e sem horário de cada execução. O singular e a posição seguem o mockup atualizado (versão 2).

### CAT-04: Campos de governança na lista de agentes (Importante)

Como dono do painel, quero registrar na lista de agentes quem é o dono de cada agente, a versão e a situação no ciclo de vida, para começar a organizar a governança dos agentes sem depender de uma tela nova.

Critérios de alto nível; o formato dos campos é do Arquiteto, no contrato técnico.

- **CA-87 (v4):** Dado o arquivo da lista de agentes, quando um agente é incluído ou alterado por PR, então é possível registrar para ele o dono, a versão e a situação do ciclo de vida. O ciclo é obrigatório e só aceita "piloto", "aprovado" ou "aposentado"; a troca entre os três é livre, em qualquer sentido. O dono é a área responsável (por exemplo, "Produto"), com até 40 caracteres, e nunca o nome de uma pessoa; pode ficar vazio. A versão segue o formato 1.2.3 e pode ficar vazia. Valor fora dessas regras faz a aplicação falhar inteira (CA-63). O arquivo traz no topo a orientação de que o dono é área, e não pessoa; o painel não consegue distinguir uma coisa da outra, e quem confere é a revisão do PR (BL-032).
- **CA-88:** Dados agentes com os três campos preenchidos com valores inconfundíveis de teste, quando se lê como texto a resposta pública inteira, com a atividade ligada e desligada, então nenhum desses valores aparece nela.
- **CA-89:** Dada esta entrega, quando se abrem o monitor e a gestão, então nenhuma tela mostra nem permite editar esses campos; eles são lidos e alterados só pelo arquivo.
- **CA-90 (v4):** Dados os dez agentes atuais, quando a entrega é aplicada, então eles continuam aparecendo e contando como antes, na mesma ordem e com os mesmos fatores, todos com o ciclo "aprovado" e com dono e versão vazios. Os valores de dono e de versão entram depois, por PR no arquivo, quando o dono do painel informar (pergunta 2).
- **CA-91:** Dados o nome, a linha de apoio e o campo de dono, quando o arquivo é aplicado, então o dono segue as mesmas regras de texto do CA-82 (sem caractere invisível, de direção ou de controle).

### SEG-01: Mudanças obrigatórias do parecer de Segurança (Essencial)

Como dono do painel, quero que as mudanças obrigatórias do parecer de Segurança e LGPD sejam cumpridas e provadas por teste, para que a página pública não publique o que não deve e a lista de agentes não aceite texto enganoso.

A mudança O1 está na história MON-02 (CA-10 e CA-46 a CA-50). Os critérios abaixo cobrem O2, O3, O4 e a correção de texto pedida na O1. O detalhe técnico de cada um está no parecer, seção "O que muda no contrato antes do backend começar".

- **CA-80 (v4, O2, código que não pode sair):** Dados um agente não cadastrado e um agente aposentado, com códigos inconfundíveis de teste, cada um com uma execução rodando, uma de hoje e uma dos últimos 30 dias, quando se lê como texto a resposta pública inteira, com a atividade ligada e com a atividade desligada, então nenhum dos dois códigos aparece em lugar nenhum dela; e, com a atividade ligada, as execuções deles estão contadas nas somas. O mesmo vale para um agente que foi aposentado ou descartado depois da última foto: o código dele some da resposta na leitura seguinte, sem esperar a foto avançar.
- **CA-81 (v4, O2, soma sem código):** Dada a parte da resposta pública que soma as execuções de agentes não cadastrados e aposentados, quando ela é examinada, então traz só dois números (quantos rodam agora e quantas execuções hoje), sem código e sem nome.
- **CA-82 (O3, texto do nome e da linha de apoio):** Dado um arquivo em que o nome ou a linha de apoio de um agente tem caractere invisível (de largura zero), caractere que inverte a direção do texto, caractere de controle, quebra de linha, espaço no começo ou no fim, ou dois espaços seguidos, quando o dono o aplica, então a aplicação falha inteira (CA-63). O teste usa pelo menos um caractere de direção e um de largura zero. Os limites de 40 e 60 são contados em caracteres: um nome com 40 letras acentuadas é aceito.
- **CA-83 (O4, uma regra só para o código):** Dado um código de agente, quando ele é conferido em qualquer um dos pontos (recebimento do aviso, gravação da execução, lista de agentes, filtro por agente na gestão e arquivo da lista), então o resultado é o mesmo em todos: aceito só com 2 a 40 caracteres, em letras minúsculas sem acento, números e hífen, começando por letra, sem hífen no começo, no fim ou dobrado. São recusados em todos os pontos: código com quebra de linha no fim, com letras de largura cheia, com letra acentuada (inclusive com o acento como caractere separado), só com números, com 1 e com 41 caracteres; são aceitos os de exatamente 2 e de exatamente 40. Uma conferência automática do repositório falha se a regra do recebimento de avisos e a do banco deixarem de ser iguais.
- **CA-84 (O1, texto correto sobre o que é público):** Dados o README e a descrição da vitrine no código, quando a entrega é publicada, então eles deixam de dizer que a página pública não tem duração e passam a dizer o que de fato é publicado: duração só em soma de 30 dias do time, sem pessoa, sem projeto e sem horário de execução.

## 5. Requisitos não funcionais

- **RNF-01 (TV em 1920×1080):** a tela inteira cabe sem rolagem, vertical ou horizontal, e sem texto cortado no meio, em todos os estados: normal, aviso acima da grade aberto, "Sem conexão desde…" no topo, zero no período, menos de 10 concluídas, sem dados, atividade desligada, mais de 10 rodando com "● N rodando fora da tela", execuções de agente fora do catálogo no dia (rodapé do CA-45), e com os textos mais longos de cada bloco e de cada cartão (nome de 40 e linha de apoio de 60 caracteres). Texto que não couber termina em "…", com uma exceção (v4): as duas frases do rodapé pedidas pelo CA-06 e pelo CA-45 aparecem sempre inteiras, inclusive quando as duas estão na tela ao mesmo tempo; nesse estado o rodapé pode ocupar duas linhas. Era o defeito D1 do parecer do QA, corrigido e reconferido em 18/12/2026 (BL-033). Os números do rodapé usam o ponto de milhar, como os outros números da tela ("2.345 execuções"); esse ajuste, o defeito D4 da reconferência, também foi corrigido, com teste.
- **RNF-02 (TV em 1366×768):** o mesmo que o RNF-01, e nenhum texto fica menor que 13 px. Os dois complementos mais longos ("Falhou 0 · Interrompidas 1 · Sem sinal 4" e "Estimativa · exclui papéis sem fator") são conferidos nessa resolução na tela real.
- **RNF-03 (tema claro):** com `?tema=claro`, a faixa, os blocos, o novo "Agentes usados hoje", o aviso "rodando fora da tela" e a troca de ocupante aparecem corretamente, sem cor nova, e todo texto tem contraste de pelo menos 4,5 para 1 com o fundo, no claro e no escuro. O mesmo contraste vale para a faixa de atenção da gestão.
- **RNF-04 (acessibilidade, WCAG 2.1 nível AA):** a faixa é anunciada como "Últimos 30 dias"; as horas são lidas por extenso por leitor de tela ("13 horas e 38 minutos"); nada depende só de cor (zero, dado antigo e "rodando fora da tela" também mudam de texto); a atualização periódica não é anunciada em voz, no monitor e na gestão.
- **RNF-05 (celular e tela em pé, abaixo de 900 px de largura):** a faixa vira um bloco depois dos totais, com o título "Últimos 30 dias" e os itens em duas colunas; o texto quebra linha em vez de ser cortado.
- **RNF-06 (v4, privacidade e LGPD):** a página pública recebe: a lista dos agentes ativos, isto é, em piloto ou aprovados, sem dizer qual é qual (código, nome e linha de apoio, sem fator); por agente ativo, só o que já recebe hoje (se está rodando e quantas execuções teve hoje) e a posição na ordem de uso, sem contagem; uma soma, sem código, do que agentes não cadastrados e aposentados rodam agora e rodaram hoje; e as somas do time para os 30 dias, pela foto (D14 e D23), sem a soma das durações e sem a estimativa quando há menos de 10 concluídas (D22). Não recebe pessoa, apelido, projeto, horário de execução, hora da foto, duração por agente, fator, dono, versão, ciclo de vida (nem a palavra "piloto", "aprovado" ou "aposentado"), nem código de agente não cadastrado, aposentado ou descartado. Dono, versão e ciclo chegam só à gestão, para quem tem login, e nenhuma tela os mostra (CA-89). A controladora dos dados é a Realbem (D19). Risco que fica, aceito pelo dono em 18/12/2026 (D24): ver conflito 11.
- **RNF-07 (v4, revisão antes de produção):** a revisão de desenho da Segurança e LGPD foi feita em 18/12/2026: aprovado com ressalvas, sem achado crítico ou alto. O que foi construído passou, no mesmo dia, pela revisão de código da Segurança e LGPD (aprovado com ressalvas, sem achado crítico, alto ou médio) e pelo QA (aprovado com ressalvas). A reconferência do QA, também em 18/12/2026, deu "aprovado com ressalvas, sem bloqueio para publicar": rodapé da TV e regra da D23 resolvidos e testados. O dono aceitou o risco B1 (D24). Antes de publicar faltam: os testes passando no PR; e a ordem de publicação do contrato, seção 6.3, em que as páginas só são publicadas depois de a mudança do banco e o arquivo da lista estarem aplicados (com a ordem invertida, a TV fica em erro). A ordem de uso foi aprovada pelo parecer; o CA-31 continua valendo como proteção.
- **RNF-08 (o que não muda):** a página continua sem login, lendo a cada 30 segundos, sem gravar nada no navegador, com o tema escuro como padrão e a recarga diária às 4h. As regras do que cada página pode carregar não mudam.
- **RNF-09 (identidade visual):** os elementos novos usam o estilo dos cartões e das faixas atuais e seguem as medidas dos mockups aprovados.
- **RNF-10 (texto vindo do banco):** nome, linha de apoio e código de agente aparecem sempre como texto puro nas duas páginas; um nome com sinais de marcação (por exemplo, `<b>`) aparece escrito como está, sem virar formatação.

## 6. Fora de escopo

- **Tela de cadastro de agentes** na gestão (incluir, editar, reordenar, desativar, descartar pendente). O cadastro é por arquivo e PR (D6 e D10), e o descarte é por comando no SQL Editor. Fica como item BL-024.
- **Agentes criados por outras pessoas** (fora do plugin do time) no painel. Pedido do dono em 18/12/2026, para depois desta entrega. Fica como item BL-028.
- Opções B e C da proposta e a grade que cresce (descartadas).
- Números de 30 dias por agente no monitor.
- Lista, contador ou cartão dos agentes escondidos. O aviso "● N rodando fora da tela" mostra só a quantidade.
- Nome de papel sem fator na TV (a TV usa só o texto genérico).
- Guardar o fator usado em cada execução (histórico de fatores).
- Mudanças na aba Atividade da gestão além do texto de papel sem fator (CA-54), da estimativa vinda do servidor (CA-55) e do cartão do agente não cadastrado (CA-78).
- Recomendações R2 a R6 do parecer de Segurança (não obrigatórias). Ficam no item BL-026, para decisão. A R1 entrou (D20).
- Tela para ver ou editar os campos de governança (D21). Nesta entrega eles ficam só no arquivo.
- Aviso próprio na gestão para "agente aposentado ainda em uso" e bloqueio de fato de um agente. Sugestões do contrato técnico (seção 2.5), anotadas no item BL-024.
- Registro, no banco, de cada descarte de agente não cadastrado. Fica como item BL-031.
- A análise padronizada dos fatores e a revisão dos fatores atuais (D16). Fica como item BL-029; nesta entrega os fatores continuam os de hoje.
- Frase na TV sobre o atraso dos números de 30 dias (D17).
- Hora e dia do servidor na resposta da vitrine (BL-002, segue separado).

## 7. Conflitos e riscos que notei

1. **Resolvido na versão 4: a regra dos "10 terminadas" tinha duas contagens.** O mínimo passou a contar as concluídas, com o texto "após 10 concluídas", confirmado pelo dono (D22, CA-51 a CA-53). O complemento do bloco Concluídas continua falando das que terminaram, e os dois textos ficam lado a lado sem se contradizer, porque o número que decide é o do próprio bloco Concluídas.
2. **A TV pode ficar bem atrás da gestão.** Com a D14, em horas paradas (noite, fim de semana) a foto pode ficar muitas horas sem avançar. É o preço da proteção, e o parecer avisa disso. A resposta pública não pode trazer a hora da foto (CA-50), então a TV não tem como dizer "até 14:00". O dono decidiu não avisar na tela (D17); fica o risco de alguém comparar a TV com a gestão e estranhar a diferença.
3. **Total do time some com a atividade desligada.** O total fica em "Agentes usados hoje", e o grupo Hoje some quando a atividade está desligada na vitrine (CA-14). Nessa situação, a tela não diz quantos agentes o time tem (pergunta 3).
4. **Gancho do plugin.** Ninguém conferiu ainda, no repositório do plugin, se a parte que manda os avisos tem uma lista fixa de dez agentes ou aceita qualquer agente do plugin. Se tiver lista fixa, um agente novo não manda aviso nenhum, e a D7 não resolve. No sentido contrário, o parecer alerta: se o gancho mandar avisos de agentes que não são do time, eles ocupariam os 5 lugares de não cadastrado e entrariam nos totais públicos (BL-023).
5. **Resolvido na versão 4: o contrato técnico não trazia a D14.** O contrato versão 2 traz a foto, o mínimo de 3 e a origem do número de "rodando fora da tela". Fica um ponto a conferir: quando o Product Owner leu o contrato (seção 2.6), ele ainda contava o "sem sinal" para o mínimo de 3; a D23 muda isso, e o contrato e o ADR 0003 estavam sendo ajustados pelo Dev Backend.
6. **Texto do bloco Execuções.** O mockup aprovado usa "de todos os agentes"; a tabela "Textos" da proposta versão 4 ainda traz "iniciadas no período". Adotei o mockup (CA-02). O UX/UI precisa acertar a tabela.
7. **Cadastro em dois passos manuais.** Incluir um agente pede o PR e a aplicação do arquivo pelo dono. Entre o merge e a aplicação, o agente continua como não cadastrado. A D7 reduz o dano, porque as execuções ficam guardadas.
8. **Resolvido na versão 4: o mockup da gestão não tinha a quantidade de execuções nem o botão "Copiar".** O mockup foi atualizado (versão 2), e o parecer do QA o usa como mockup aprovado. A confirmar: o Product Owner não viu o registro do OK do dono na versão 2. A D20 não foi uma aprovação expressa: o dono foi avisado e não se opôs.
9. **O campo "dono" pode virar dado pessoal num repositório público.** A regra ficou definida no contrato: o dono é uma área, nunca uma pessoa (CA-87). Só que o painel não distingue área de nome, e o repositório não tem lista de revisão para o PR. Se um nome entrar por engano, não basta corrigir o arquivo: ele fica no histórico do repositório. Hoje os dez agentes estão com o dono vazio, então o risco é futuro (BL-032).
10. **Resolvido na versão 4: dois campos de situação no mesmo agente.** Ficou um campo só, o ciclo de vida: piloto e aprovado são os ativos, e aposentado substitui o antigo desativado (CA-39, CA-63 e CA-87).
11. **Risco que fica nos números públicos (achado B1 do parecer de código da Segurança, gravidade baixa).** Mesmo com a foto e o mínimo de 3, quem tem a chave de envio do plugin, com intenção e na hora certa, ainda poderia isolar o resultado de uma execução de outra pessoa. O parecer não recomenda mudar o código, e pede a decisão escrita do dono, com data, no ADR 0003, como condição para produção: aceitar o risco, ou manter a atividade desligada na vitrine enquanto houver poucas máquinas enviando. Decidido em 18/12/2026: o dono aceita o risco e liga a atividade já nesta publicação (D24, BL-030). A recomendação do parecer era manter desligada enquanto houvesse poucas máquinas; a escolha do dono foi outra, e fica registrada assim.
12. **Resolvido em 18/12/2026: rodapé da TV cortava as duas frases quando apareciam juntas (defeito D1 do parecer do QA, médio).** Corrigido e reconferido pelo QA, assim como a vírgula da data (D2), com a exceção registrada no CA-74. O ponto de milhar no número do rodapé (D4) também foi corrigido. O texto original do conflito segue abaixo. Com execução de agente fora do catálogo no dia, o rodapé corta com "…" justamente a frase do CA-45 e a do CA-06, nas duas resoluções. O RNF-01 aceitava "…", e os dois critérios pedem a frase; nesta versão o RNF-01 passou a dizer que essas duas frases aparecem inteiras. A forma é do UX/UI (BL-033). O mesmo item traz o defeito D2: a data do aviso da gestão saiu sem a vírgula que o CA-72 e o mockup pedem.
13. **"Desativado" na tela e "aposentado" no arquivo.** O cartão da gestão mostra "Desativado" para o agente aposentado. O QA recomenda aceitar, porque a tela não deve mostrar o ciclo (CA-89). Vale unificar o vocabulário quando houver tela de governança (BL-024).
14. **"Como calculamos" e os papéis sem fator.** O mockup da gestão sugere que os papéis sem fator, inclusive os não cadastrados, aparecem na tabela; pelo contrato, a tabela sai da lista de agentes, que traz os aposentados e não traz os não cadastrados. Foi construído pelo contrato, e o QA recomenda aceitar. O agente não cadastrado continua visível no aviso e no cartão próprio (CA-78).
15. **Com mais de 10 rodando, os cartões podem trocar várias vezes no dia.** Pela prioridade da D2, um agente escondido que roda e passa à frente em execuções de hoje tira da tela outro que também está rodando. Está de acordo com a D2 e com o CA-27; fica registrado para o dono saber.

Resolvidos desde a versão 1: lista em arquivo junto com "guardar e avisar" (ADR 0001 e 0002 e contrato); duração na página pública (D14 e parecer); mais de 10 rodando sem o cartão "Rodando agora" (D11).

## 8. Perguntas em aberto

Em ordem de importância.

A numeração recomeça na versão 4. Todas são com o dono.

1. **Fechada em 18/12/2026: risco B1 dos números públicos** (conflito 11). O dono aceita o risco e liga a atividade já nesta publicação (D24).
2. **Dono e versão dos dez agentes atuais:** qual é a área dona de cada um, e qual a versão? Entraram vazios. Algum dos dez deveria estar como "piloto", e não "aprovado"? E o que é a "versão do agente", se o plugin não numera cada agente: a versão do plugin em que ele mudou pela última vez?
3. **Dono obrigatório:** o Arquiteto recomenda tornar o dono obrigatório para agentes em piloto e aprovados, depois que os dez estiverem preenchidos. Confirmar.
4. **Total do time com a atividade desligada** (conflito 3): aceitar que some, ou mostrar o total em outro lugar nessa situação? A lista de agentes continua chegando ao monitor com a atividade desligada, então dá para mostrar.
5. **Orientação de 24 e 30 caracteres:** repetir também no `LEIAME.md`, além do topo do arquivo da lista? Sugestão do UX/UI, ainda sem resposta.
6. **Regra dos 3 só com duração (D23):** confirmar por escrito, porque o parecer do QA pede o OK do dono e o Product Owner só recebeu a mudança pela conversa principal.

## 9. Perguntas fechadas em 18/12/2026

Numeração da versão 1.

| Pergunta (v1) | Resposta | Onde ficou |
|---|---|---|
| 1. Mais de 10 rodando | Mostrar "● N rodando fora da tela" (D11) | GRD-03 |
| 2. Poucas execuções no período | Esconder as horas com "—" (D12) | CA-51 a CA-53 |
| 3. Texto do agente sem fator | "Estimativa · exclui papéis sem fator" na TV; na gestão, até 2 nomes e depois a contagem (D15) | CA-17 e CA-54 |
| 4. Agente não cadastrado nos números do dia | Não conta em "Agentes usados hoje" nem em "rodando fora da tela"; a frase do rodapé continua (D11 e D15) | CA-45 e CA-60 |
| 5. Aviso na gestão | Na aba Fluxo; gestores veem o aviso e o código; só o administrador vê o arquivo e o comando (D15) | CAT-03 |
| 6. Limites para agente não cadastrado | Só o aviso de início cria; no máximo 5; descarte por comando no SQL Editor. Decorre dos textos aprovados na D15 e do contrato | CA-40 e CA-68 a CA-70 |
| 8. Trocar fator recalcula os 30 dias | Sim (D13) | CA-49 |
| 10. Diferença entre TV e gestão | A TV pode ficar atrás da gestão (D14), e não há aviso disso na tela (D17) | CA-09 e CA-50 |
| 11. Agente retirado da lista | Tratado como aposentado, e não como não cadastrado; confirmado na versão 4 | CA-39 |

| 7. Quem define o fator de um agente novo | O Cientista de dados, com uma análise padronizada para todos os papéis, que também revê os fatores atuais (D16) | BL-029 |

A pergunta 9 da versão 1 continua aberta (pergunta 4 da seção 8).

Perguntas da versão 2 fechadas na versão 3:

| Pergunta (v2) | Resposta | Onde ficou |
|---|---|---|
| 1. Quem define o fator | Ver a linha 7 acima (D16) | BL-029 |
| 4. Frase na TV sobre o atraso dos 30 dias | Não avisar (D17) | Seção 6 |
| 6. Quantidade de execuções no aviso e botão "Copiar" | Entram os dois (D18 e D20). A orientação no LEIAME ficou sem resposta | CA-85 e CA-86 |
| 7. Controladora dos dados | Realbem (D19) | RNF-06 e BL-027 |

Perguntas da versão 3 fechadas na versão 4:

| Pergunta (v3) | Resposta | Onde ficou |
|---|---|---|
| 1. Qual contagem vale para o mínimo de 10 | As concluídas, com o texto "após 10 concluídas". Confirmado pelo dono no chat em 18/12/2026 (D22) | CA-51 a CA-53 |
| 2. Agente desativado que continua mandando execução | Aceita e somada, sem aviso próprio. Regra confirmada no contrato técnico, seção 2.5 | CA-39 |
| 4. Campo "dono" dos agentes | Área, nunca pessoa. Regra do contrato técnico, seção 2.1; a conferência é na revisão do PR | CA-87 e BL-032 |
| 5. Campos de governança | Ciclo obrigatório; dono e versão podem ficar vazios; os dez atuais entram como aprovados; aposentado é o antigo desativado; piloto aparece como os outros. Ficam abertos os valores dos dez e o dono obrigatório (perguntas 2 e 3 da seção 8) | CA-39, CA-63, CA-87 e CA-90 |
| 7. Aviso com a quantidade e o botão "Copiar" | Mockup atualizado (versão 2) e construído. O registro do OK do dono fica a confirmar (conflito 8) | CA-85 e CA-86 |

As perguntas 3 e 6 da versão 3 continuam abertas (perguntas 4 e 5 da seção 8).
