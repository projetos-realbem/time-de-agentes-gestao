# ADR 0003: estimativa calculada no banco, e números públicos de 30 dias numa foto que avança na hora cheia

- **Status:** Aceito (decisões do dono). Desenho revisado pela Segurança/LGPD em 18/12/2026: aprovado com ressalvas. A ressalva principal (O1) foi decidida pelo dono no mesmo dia: opção (a), registrada abaixo. A implementação ainda passa pelo QA e pela Segurança.
- **Data:** 18/12/2026
- **Documentos:** `docs/design/monitor-horas/mockup.html` e `proposta.md` versão 4 (Opção A aprovada: faixa "Últimos 30 dias" em cinco blocos; 10 posições fixas na grade), `docs/design/monitor-horas/arquitetura-catalogo.md` (Decisão 3, opção 3a), `docs/design/monitor-horas/parecer-seguranca.md` (achado M1 e opções da O1), `docs/design/monitor-horas/contrato.md` (versão 2, seções 2.6, 3.5 e 3.6).

## Contexto

O mockup aprovado leva para o monitor público cinco números dos últimos 30 dias (execuções, concluídas, não concluídas, horas dos agentes e horas de uma squad humana) e mantém 10 posições fixas na grade, preenchidas por prioridade: rodando agora, execuções de hoje, ordem de uso em 30 dias, ordem do fluxo. Até hoje a vitrine não publicava duração, e a estimativa era calculada na tela da gestão, com os fatores dentro do `app.js`.

O monitor lê a vitrine a cada 30 segundos. Se a soma das durações mudasse a cada leitura, quem comparasse duas leituras seguidas descobriria quanto durou a execução que acabou de terminar.

A primeira versão desta decisão fechava os números na hora cheia. O parecer de Segurança (M1) mostrou que isso não basta: se só uma execução termina dentro de uma hora, a diferença entre os números de duas horas seguidas mostra a duração dela e **como ela terminou** (concluída, falhou ou interrompida). O mínimo de 10 e o arredondamento ao minuto não protegem contra isso. Num time pequeno, um colega consegue ligar essa execução a uma pessoa, e o painel proíbe o uso para avaliar pessoas.

## Opções consideradas

Para onde a conta é feita:

- **3a. O banco calcula e as duas telas mostram o número pronto.**
- **3b. O banco calcula para a vitrine e a gestão continua calculando na tela.** Duas contas que podem divergir.
- **3c. O monitor recebe duração por agente e os fatores, e multiplica.** Descartada: publica mais do que a faixa precisa.

Para a frequência dos números públicos: a cada leitura (descartada, pelo motivo acima), a cada hora cheia, ou uma vez por dia.

Para o risco M1 (opções da Segurança, O1):

- **(a) Foto que só avança com pelo menos 3 execuções.** Os números ficam guardados e só mudam, na hora cheia, se pelo menos 3 execuções terminaram ou viraram "sem sinal" desde a foto anterior.
- **(b) Corte diário.** Mais simples, mas um dia com uma execução só tem o mesmo problema.
- **(c) Manter como estava, com aceite escrito do risco.**

Para quem avança a foto (não há agendador garantido no projeto):

- **Os avisos que já chegam e a abertura da gestão.** Sem serviço novo.
- **A leitura da vitrine.** Descartada: a vitrine é pública e sem login; passaria a gravar no banco a pedido de qualquer pessoa.
- **Agendador (`pg_cron`) obrigatório.** Descartado como requisito: não se sabe se está ligado no projeto. Fica como opcional.

## Decisão

**Do dono:**

1. Estimativa calculada no servidor (3a).
2. Somas de 30 dias e ordem de uso atualizadas na **hora cheia**, com o mínimo de 10 execuções terminadas para mostrar horas e estimativa (abaixo disso, a TV mostra "—").
3. **O1, opção (a), em 18/12/2026:** os números públicos de 30 dias e a ordem de uso vêm de uma **foto** guardada numa tabela de uma linha. Na hora cheia, a foto só avança se pelo menos 3 execuções tiverem terminado ou virado "sem sinal" desde a anterior.
4. Trocar o fator de um papel recalcula a estimativa dos 30 dias inteiros.
5. **Em 18/12/2026:** o mínimo de 10 conta as execuções **concluídas**, com o texto "Aparece após 10 concluídas" (detalhe no item 6 abaixo).
6. **Em 18/12/2026:** aceita o risco B1 do `parecer-seguranca-codigo.md` (duas execuções falsas para completar as 3) e manda ligar a atividade da vitrine já nesta publicação (detalhe em Consequências).

**Detalhamento técnico (Arquiteto):**

1. **Conta:** em cada papel, duração somada das execuções concluídas (ok) × fator do papel; o total soma só os papéis com fator. É a mesma conta de hoje, com o fator da tabela `time_agentes.agentes`.
2. **Gestão:** o `atividade_resumo` devolve a estimativa pronta (por agente e total) e o catálogo com os fatores. O `app.js` para de multiplicar. A gestão não usa a foto: calcula na hora, até agora.
3. **Foto:** tabela `time_agentes.vitrine_foto`, uma linha, fechada como as outras. Guarda as somas de 30 dias (chave `atividade.periodo_30d`) e a ordem de uso (`atividade.ordem_30d`), calculadas como eram no início da hora. Só somas e uma lista de códigos: nada por pessoa ou por projeto, nenhum horário de execução.
4. **Regra de avanço:** a função interna `_foto_avancar()` confere uma vez por hora. Conta as execuções que terminaram **com duração** (`ok`, `falhou`, `interrompido`) entre a foto atual e o início da hora. Com 3 ou mais, grava a foto nova; com menos, a anterior fica e as mudanças se acumulam para a hora seguinte.

   > **Nota de 18/12/2026 (R1 do parecer do QA):** a regra contava também as que passaram do prazo de "sem sinal". Como "sem sinal" não tem duração, 1 concluída + 2 "sem sinal" avançavam a foto e isolavam a duração e o resultado daquela concluída. Agora só contam as que têm duração; "sem sinal" não avança a foto sozinha e entra na próxima foto que avançar. A decisão 3 do dono ("3 execuções") fica, com esse sentido mais estreito. O CA-47 precisa do mesmo ajuste (Product Owner).
5. **Quem avança:** o recebimento de qualquer aviso (`receber_aviso`) e a rotina de limpeza que roda quando alguém abre a gestão ou chega um backlog (`_limpar`). A migration grava a primeira foto. Se o projeto tiver o `pg_cron` ligado, um agendamento opcional chama a mesma função a cada hora. **A leitura da vitrine nunca avança a foto**: continua só lendo. Nenhum serviço novo.
6. **Mínimo:** com menos de 10 execuções **concluídas** no período, a foto guarda duração e estimativa vazias (a faixa mostra "—"). Conta-se pelas concluídas, e não pelas "terminadas", porque as "sem sinal" não têm duração e a estimativa só soma as concluídas: assim as duas somas têm sempre pelo menos 10 execuções, e o número que decide é o do bloco "Concluídas", visível na tela. O texto da tela passa de "após 10 terminadas" para "Aparece após 10 concluídas" e "Estimativa · após 10 concluídas". **Regra e texto confirmados pelo dono em 18/12/2026.**
7. **Durações públicas arredondadas para o minuto.**
8. **Ordem de uso:** a foto guarda a ordem de todos os códigos; a vitrine devolve só os agentes ativos no momento da leitura, sem números. Código pendente, aposentado ou descartado nunca sai.
9. A vitrine continua sem pessoa, sem projeto e sem horário de execução. O horário da foto não é devolvido.

## Consequências

- A TV e a gestão mostram a mesma conta, mas em momentos diferentes. **O número da TV pode ficar bem mais de uma hora atrás do da gestão:** em horas paradas (menos de 3 execuções mudando), a foto não avança; à noite e no fim de semana pode ficar igual por dias. Os cartões e o grupo Hoje continuam em tempo real.
- Sem o agendador opcional, a foto avança no primeiro aviso, ou na primeira abertura da gestão, depois da hora cheia, e não no minuto zero.
- **Risco M1 tratado:** uma execução isolada não muda nenhum número público. A foto também absorve a exclusão das execuções de um apelido, a troca de fator, a aplicação do catálogo e a correção por falha: nada disso muda a TV na hora, tudo entra misturado no próximo avanço.
- **Risco aceito pelo dono em 18/12/2026** (achado B1 do `parecer-seguranca-codigo.md`): quem tem a chave de envio pode mandar 2 execuções falsas, com duração, para completar as 3 e isolar a de outra pessoa. Exige a chave e intenção, e os limites de volume continuam valendo. Nenhum ajuste proporcional ao tamanho do painel resolve isso, e o dono aceita o risco como está.
- **Atividade da vitrine ligada já nesta publicação (decisão do dono em 18/12/2026).** O dono não vai esperar haver mais máquinas enviando. Ele decide sabendo que, com poucas pessoas, os números públicos ficam mais fáceis de ligar a quem rodou, e que a duração de uma execução continua dedutível por quem lê, várias vezes, qual agente está rodando agora, como já era antes desta entrega. A orientação de manter desligada com poucas máquinas (B4 do LEIAME, R6 do parecer de desenho) deixa de valer como condição desta publicação; o liga/desliga continua na Administração, para voltar atrás a qualquer momento.
- Os textos que diziam "sem duração" (README e comentário da vitrine) são corrigidos para dizer o que de fato se publica (contrato, 7.1).
- **Trocar um fator recalcula os 30 dias inteiros**, porque a conta é feita na hora da consulta (gestão) ou da foto (TV). Na gestão vale na hora; na TV, na próxima foto. Guardar o fator em cada execução fica para depois, se for necessário.
- A ordem de uso é informação nova por agente na página pública. A Segurança aprovou (risco baixo: num papel usado por uma pessoa só, a posição indica o volume dela).
- Os critérios de aceite CA-09 e CA-10 e a decisão D8 dos requisitos precisam de ajuste pelo Product Owner: "na hora cheia" passa a ser "quando a foto avança".
- Custo: uma tabela de uma linha e uma conferência por hora. A leitura da vitrine fica mais leve (lê a foto em vez de somar 30 dias a cada 30 segundos). Custo mensal: zero.
