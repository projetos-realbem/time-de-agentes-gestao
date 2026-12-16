# Backlog do Time de agentes (painel de gestão)

Atualizado em 16/12/2026. Lista única do que falta fazer no painel Time de agentes: a página de gestão, o modo monitor, o recebimento dos avisos de atividade e a parte do plugin `time-de-produto` que manda esses avisos. Quem decide é o Roberto. Os detalhes de como cada peça funciona continuam no `README.md` e no `time_agentes/LEIAME.md`; este arquivo aponta para eles.

Este arquivo fica na raiz do repositório, e não em `docs/`, porque aqui a pasta `docs/` é publicada inteira como site. O repositório é público: nada do que está escrito aqui é reservado.

## Próximos passos recomendados

1. **Avisar os colegas para conferir o envio** (BL-008): quem configurou o plugin na versão 1.4.0 pode estar com o envio desligado sem saber. Só depende do Roberto.
2. **Conferir a tela no monitor físico** (BL-009): tela cheia e tela sempre ligada, que os testes automáticos não conseguem provar. Só depende do Roberto.
3. **Decidir onde este backlog mora e como chega ao painel** (BL-011): hoje ele não é copiado para o painel. Só depende do Roberto.
4. **Descobrir por que a execução parada à força ficou "rodando"** (BL-001): a correção proposta já aparece descrita no LEIAME; falta saber por que não cobriu o caso de 16/12/2026.
5. **Conferir o gancho do plugin no Windows e no app desktop** (BL-007): até lá, não se sabe se esses colegas aparecem no painel.

## Como ler

- **ID:** identificador fixo do item. Não muda e não é reaproveitado.
- **Origem:** de onde o item veio (arquivo e seção, ou a conversa e a data).
- **Depende de:** quem precisa agir para o item andar (o Roberto, um terceiro ou o papel de um agente do time).
- **"A confirmar":** informação que veio só do pedido e ainda não foi conferida na fonte. A marca sai quando alguém conferir.
- **Termos:** "execução" é uma rodada de um agente; "aviso" é a mensagem curta que o plugin manda ao painel no início e no fim de cada execução; "gancho" é a parte do plugin que dispara esses avisos; "monitor" é a página pública para a tela da equipe.
- **Prior.:** análise prévia do Product Owner, não uma decisão. Quem decide é o Roberto; decisão dele fica anotada no item, com a data. Critério:
  - **1** = impede o uso do painel ou mostra informação errada sem que ninguém perceba;
  - **2** = informação errada por um tempo limitado, ou algo que ainda não foi conferido no uso real;
  - **3** = melhoria ou ajuste sem urgência, ou para uma fase futura.

## Como este backlog é mantido

- O Product Owner (agente do time) mantém este arquivo. É a lista única de pendências; requisitos, pareceres e notas de versão ficam nos seus documentos, e o backlog aponta para eles.
- Cada item tem identificador estável, título curto, o que é e por que importa, origem, de quem depende, prioridade com o motivo, prazo (só quando a fonte dá um) e situação (Aberto, Em andamento, Aguardando alguém, Vigiar ou Concluído).
- Pendência nova entra aqui no mesmo conjunto de mudanças que a gerou.
- Item resolvido não é apagado: recebe a data e a referência (PR ou nota de versão) e passa para a seção de concluídos.
- Os próximos passos recomendados (no máximo sete) são revistos a cada atualização, na frente o que tem prazo e o que só depende do Roberto.
- O que foi conferido na fonte fica separado do que veio só do pedido, marcado como "a confirmar".
- Aqui não entram segredos, e-mails, nomes de pessoas além do Roberto nem dados de clientes. Ponto fraco em aberto é descrito sem o detalhe que permitiria abusar dele.
- O arquivo segue o formato 1 (`docs/formato-backlog.md` do plugin `time-de-produto`), que o leitor automático `time_agentes/leitor/ler_backlog.py` confere. Antes de entregar uma mudança, rodar o leitor neste arquivo e corrigir a linha que ele apontar.

## 1. Depende só do usuário

| ID | Item | Origem | Depende de | Prior. | Prazo | Situação |
|---|---|---|---|---|---|---|
| BL-008 | **Avisar os colegas para conferir se o envio de avisos está ligado.** Quem configurou o plugin na versão 1.4.0 pode ter ficado com a opção "enviar avisos" desligada (`painel_enviar=false`) mesmo depois de atualizar para a 1.5.0, que liga o envio por padrão. Enquanto isso, as execuções dessas pessoas não aparecem no painel e os números ficam abaixo do real. | Conversa de 16/12/2026. Conferido no LEIAME, "Ligar o envio na máquina de uma pessoa", passo 2, que registra o ponto como não conferido | Roberto avisar os colegas; cada colega confere a própria configuração | 2 (os números do painel podem estar incompletos sem ninguém notar; resolve-se com um aviso) | — | Aguardando o Roberto |
| BL-009 | **Conferir no monitor físico a tela cheia e a tela sempre ligada.** O modo monitor pede ao navegador para manter a tela acesa (`wakeLock`) e tem o botão "Tela cheia". Os testes automáticos não conseguem provar nenhum dos dois; só olhando o monitor da equipe por algumas horas. | Conversa de 16/12/2026. Conferido no README, "Modo monitor", que descreve o comportamento esperado | Roberto, no computador ligado ao monitor | 2 (ainda não conferido no uso real; se não funcionar, a tela da equipe apaga) | — | Aguardando o Roberto |
| BL-011 | **Decidir onde este backlog mora e como chega ao painel.** Três pontos em aberto: (1) o arquivo ficou na raiz, fora do padrão `docs/backlog.md`, para não ser publicado no site; (2) a rotina que copia o backlog para o painel a cada merge não está instalada neste repositório, e o modelo dela procura o arquivo em `docs/`; (3) este repositório é público, e o painel recusa a cópia inteira vinda de repositório público quando há item reservado, como os do grupo 3. Sem decisão, este backlog não aparece no painel. | Criação deste backlog, 16/12/2026. Conferido no LEIAME, "Regras que valem nos dois lados", e no modelo em `time_agentes/workflow-exemplo` | Roberto decidir; depois DevOps | 2 (o backlog do próprio painel fica fora do painel) | — | Aguardando o Roberto |

## 2. Construção e conferência

| ID | Item | Origem | Depende de | Prior. | Prazo | Situação |
|---|---|---|---|---|---|---|
| BL-001 | **Execução parada à força continua aparecendo como "rodando".** Quando um agente é interrompido pelo Claude Code (parada pedida ou queda), o plugin não manda o aviso de fim, porque o evento `SubagentStop` não dispara. A execução fica "rodando" até virar "sem sinal" depois de 3 horas, e nesse período o monitor mostra o selo errado. Caso real: em 16/12/2026 a execução de id 5, iniciada às 06:59, foi corrigida à mão para "interrompido". Correção proposta no pedido: o aviso que o plugin manda quando o Claude Code é fechado passa a encerrar como "interrompido" as execuções ainda abertas. Atenção: o LEIAME ("Caminho do aviso", passo 3) e a migration `e` já descrevem exatamente esse comportamento, e o LEIAME já registra que cancelar um agente deixa a execução rodando até esse aviso chegar ou até as 3 horas. Por isso o primeiro passo é descobrir por que o caso real não foi coberto: o aviso só sai quando a pessoa fecha o Claude Code (e não na hora da parada), pode não sair em caso de queda, pode não ter chegado no prazo curto que o Claude Code dá, ou a versão aplicada no banco pode ser outra. Resposta parcial (16/12/2026): no caso real, a conversa principal continuava aberta, então o aviso de fechamento nunca foi enviado; a correção precisa de outro gatilho (por exemplo, encerrar a execução quando a conversa principal recebe o resultado da parada, ou o próximo aviso da mesma conversa fechar as abertas há mais tempo). A correção depende dessa resposta. Envolve o plugin `time-de-produto`, a função `ta-aviso` e a `receber_aviso`. | Conversa de 16/12/2026 (caso real e correção proposta: a confirmar). Conferido no LEIAME, "Caminho do aviso" e "O que não foi possível conferir sem uso real" | Dev Backend (diagnóstico e correção); QA (prova com parada real) | 2 (selo errado no monitor por até 3 horas; proposta do pedido: média) | — | Aberto. Primeiro o diagnóstico, depois a correção |
| BL-002 | **Hora e dia do servidor na resposta da vitrine.** A resposta da `vitrine()` passa a trazer a hora em que foi gerada e o dia (`gerado_em`, `dia`), para o monitor não depender do relógio do computador onde está aberto. Hoje o "Atualizado às" e a virada do dia usam o relógio da máquina, e por isso o README pede para deixar a hora automática ligada. | Especificação do monitor (`painel-monitor-spec.md`), seções 12 e 14: a confirmar, o arquivo não está neste repositório. Conferido no README, "Para a tela não apagar" | Dev Backend; Dev Frontend | 3 (melhoria; há orientação no README que contorna; proposta do pedido: baixa) | — | Aberto |
| BL-007 | **Gancho do plugin não verificado no Windows nem no app desktop.** O envio dos avisos foi conferido só no Mac, pelo terminal. Não se sabe se o gancho dispara no Windows e no aplicativo de mesa do Claude; se não disparar, as execuções de quem usa esses ambientes não chegam ao painel. | Conversa de 16/12/2026: a confirmar | QA, com uma máquina Windows e com o app desktop | 2 (ainda não conferido no uso real; proposta do pedido: média) | — | Aberto |

## 3. Segurança e privacidade

| ID | Item | Origem | Depende de | Prior. | Prazo | Situação | Título neutro |
|---|---|---|---|---|---|---|---|
| BL-003 | **Incluir o tipo `falha` no teste "não vaza" da função `ta-aviso`.** O teste confere que a função não devolve nem registra conteúdo dos avisos; o tipo `falha` ainda não está na lista de tipos que ele percorre. É cobertura de teste, não um defeito conhecido. | Segurança, 16/12/2026 (a confirmar no arquivo de teste) | QA; Dev Backend | 3 (cobertura de teste; proposta do pedido: baixa) | — | Aberto | Segurança: testes do recebimento de avisos |
| BL-004 | **Alerta de cota (N6) e teste de balanceamento do encarregado.** Duas condições que ficaram do gate da fase 2: o alerta de cota de chamadas do projeto dividido com o Lab Dame, e o teste de balanceamento (a avaliação, pedida pela LGPD, de que o registro da atividade é proporcional à finalidade de gestão), a cargo do encarregado de dados. | Gate de segurança da fase 2. Conferido no LEIAME, "Limites", que cita o alerta de cota N6 com o dono do Lab Dame; o teste de balanceamento veio só do pedido (a confirmar) | Roberto; terceiros (dono do Lab Dame e encarregado); Segurança e LGPD | 3 (proposta do pedido: baixa) | — | Aberto | Segurança: limites de uso e privacidade |
| BL-005 | **Chave de envio por pessoa (fase futura).** Hoje a chave que permite mandar avisos é uma só, igual para todos, e vai dentro do plugin. Uma chave por pessoa permitiria cancelar a de uma pessoa sem obrigar todos a atualizar. Regra de troca da chave atual, decidida pelo Roberto em 16/12/2026: só em saída conflituosa de alguém que usava computador próprio, ou em alerta de limite estourado sem explicação. | Conversa de 16/12/2026. Conferido no LEIAME, "Interruptor e troca da chave" | Roberto decidir quando entra; Arquiteto; Dev Backend | 3 (fase futura; a chave só permite mandar avisos, que os limites seguram; proposta do pedido: baixa) | — | Aberto | Segurança: envio de avisos do plugin |
| BL-006 | **Limite compartilhado do apelido `sem-apelido`.** Quem não tem apelido identificável cai no apelido comum `sem-apelido` e divide o mesmo limite de avisos por hora. Com mais usuários, esse limite pode estourar sem abuso nenhum e precisar de ajuste. | Conversa de 16/12/2026. Conferido no LEIAME, "Caminho do aviso" e "Limites" | Roberto avisar quando o time crescer; Dev Backend | 3 (só pesa com mais usuários; proposta do pedido: baixa) | — | Vigiar | Segurança: limites de envio |
| BL-010 | **Domínio próprio para a página de gestão.** Hoje a página divide o endereço com outros sites da organização, e a sessão de quem entrou fica guardada na aba. O risco (P2) foi aceito pelo Roberto em 16/12/2026, com a orientação de usar "Sair" ao terminar e não abrir outro site da organização na mesma aba. A correção de fundo é a página ter um domínio só dela. | Conversa de 16/12/2026. Conferido no README, "Página de gestão: regras que não mudam sem o agente de Segurança", item "Risco que fica" | Roberto decidir; DevOps | 3 (risco aceito pelo Roberto em 16/12/2026; proposta do pedido: baixa) | — | Aberto | Segurança: hospedagem da página de gestão |

## 4. Concluídos

Nenhum item concluído ainda.

| ID | Item | Dava baixa em | Concluído em | Referência |
|---|---|---|---|---|
