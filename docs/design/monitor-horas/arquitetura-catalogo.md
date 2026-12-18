# Catálogo de agentes: onde mora, como um agente novo aparece e como a estimativa é calculada

> **Atualização de 18/12/2026:** o dono decidiu. Catálogo em arquivo por PR (opção B, e não a A recomendada abaixo), guardar e avisar (2b), estimativa no banco com números públicos na hora cheia (3a) e agente novo sem estimativa até ter fator. As decisões estão em `docs/adr/0001` a `0004` e o contrato técnico em `docs/design/monitor-horas/contrato.md`. O texto abaixo fica como registro das opções estudadas.

Proposta do Arquiteto, 18/12/2026. **Nada aqui está decidido**: são opções para o dono escolher. Depois da escolha, cada decisão vira um ADR (registro de decisão) em `docs/adr/`. Acompanha a proposta de tela `docs/design/monitor-horas/proposta.md` (faixa "Últimos 30 dias" no monitor).

Li para escrever: `README.md`, `time_agentes/LEIAME.md`, `docs/app.js`, `docs/monitor.js`, `docs/monitor.html`, `supabase/migrations/20261215e_time_agentes_atividade.sql`, `supabase/functions/ta-aviso/` e os testes em `testes-tela/` e `supabase/tests/time_agentes/`. O repositório não tem `CLAUDE.md`, `docs/requisitos.md` nem `docs/adr/`; as regras que tratei como fixas são as do README e do LEIAME.

## 1. Resumo em uma página

**O que encontrei, e que muda a pergunta.** A lista de agentes não está em dois lugares, está em quatro, e dois deles são portas, não telas:

| Onde | O que tem | Para que serve |
|---|---|---|
| `docs/app.js` (`AGENTES`) | código, nome, linha de apoio, fator | telas da gestão e conta da estimativa |
| `docs/monitor.js` (`AGENTES`) | código, nome, linha de apoio | cartões do monitor |
| `supabase/functions/ta-aviso/validar.ts` (`AGENTES`) | só os códigos | **recusa** o aviso de agente fora da lista (resposta 400, "formato") |
| banco, `time_agentes._agentes()` | só os códigos | **recusa** de novo em `receber_aviso`, e as tabelas `execucoes` e `execucoes_mensal` só aceitam esses códigos |

Consequência: hoje, quando um agente novo é criado no plugin, as execuções dele **não chegam ao banco**. São recusadas na entrada e se perdem, sem aviso para ninguém. O texto "agente que não está nesta tela" do monitor e o cartão "Agente fora da lista desta página" da gestão existem no código e nos testes, mas na prática nunca aparecem. Não existe tabela de catálogo no banco. E não consegui conferir se o gancho do plugin (repositório `time-de-produto`) tem uma quinta cópia da lista; o LEIAME diz "só os dez agentes `time-de-produto:*`".

**Recomendação.**

1. **O catálogo passa a morar em uma tabela no banco**, com código, nome, linha de apoio, ordem no fluxo, fator e situação (ativo, inativo, pendente). As duas páginas e a porta de entrada passam a ler dali. As quatro listas fixas somem.
2. **Código ainda não cadastrado é aceito e fica "pendente"**: as execuções são guardadas, entram nos totais, mas o código não aparece na página pública. O administrador vê um alerta na gestão, dá nome, ordem e fator, e o agente aparece nas telas na leitura seguinte (até 30 segundos).
3. **A estimativa passa a ser calculada no banco**, em um lugar só, e as duas telas mostram o número pronto. A vitrine pública ganha só as somas do período.
4. **Fazer em duas entregas**, para não segurar a faixa "Últimos 30 dias": primeiro a tabela, o fator no banco e a vitrine; depois a tela de cadastro e o "pendente".

**Por quê.** É a única opção em que um agente novo aparece sem mudança de código, sem PR e sem publicar nada. Não custa nada a mais (mesmo projeto Supabase, uma tabela de poucas linhas). Não muda a política de conteúdo das páginas. E resolve de uma vez o problema do fator, que a faixa nova já exige.

## 2. Decisões a tomar

### Decisão 1: onde o catálogo mora

**Opção A: tabela no banco, cuidada por uma tela de administração (recomendada)**

Tabela nova `time_agentes.agentes` (schema fechado, como as outras): `codigo`, `nome`, `apoio`, `ordem`, `fator` (pode ficar vazio: sem estimativa), `situacao` (`ativo`, `inativo`, `pendente`). Nasce com os dez agentes e os fatores de hoje. A vitrine pública devolve o catálogo dos ativos (código, nome, apoio, ordem; **sem o fator**, que o monitor não usa). A gestão recebe o catálogo completo, com fator. Na Administração entra uma seção "Agentes" para incluir, editar, reordenar e desativar.

- Quem cadastra: o administrador do painel, na tela, com o mesmo login e segundo fator de hoje. Cada mudança fica no registro de acessos, como as outras ações de administração.
- Em quanto tempo aparece: na próxima leitura das páginas, até 30 segundos. Sem PR, sem publicação.
- Prós: uma fonte só; agente novo não depende de desenvolvedor; a porta de entrada, as telas e a conta usam a mesma lista; nenhuma mudança na política de conteúdo.
- Contras: é a opção com mais trabalho (migração, funções de administração, tela nova com mockup e revisão de Segurança); o monitor passa a depender do banco até para desenhar os cartões (sem leitura boa ele já não mostra dado nenhum hoje, então a perda é pequena); nome e linha de apoio viram texto digitado por alguém e exibido numa página pública, o que pede limite de tamanho e de caracteres no banco.
- Custo mensal: zero a mais. Esforço: médio. Risco: baixo, se a ordem de publicação for respeitada (banco primeiro, páginas depois; as páginas atuais ignoram campos novos na resposta).

**Opção B: um arquivo único no repositório, usado pelas duas páginas**

Um `docs/agentes.js` com a lista, carregado pela gestão e pelo monitor. O fator precisa existir também no banco (para a vitrine entregar a soma), então a lista continua em três lugares: o arquivo, o banco e a função `ta-aviso`. Um teste confere que são iguais.

- Quem cadastra: um desenvolvedor, por PR. Em quanto tempo aparece: depois do PR aprovado, da publicação do GitHub Pages, de uma migração aplicada à mão no SQL Editor (é assim que o LEIAME manda aplicar) e da publicação da função `ta-aviso`. Na prática, horas ou dias, e quatro passos que precisam acontecer juntos. Até lá, as execuções do agente novo continuam sendo recusadas.
- Prós: pouco trabalho agora; tudo versionado e revisado por PR; nenhum texto digitado em tela vai para a página pública.
- Contras: não atende "aparecer automaticamente"; mantém três cópias; exige mexer na política de conteúdo das duas páginas (arquivo novo de script).
- Custo mensal: zero. Esforço: pequeno. Risco: médio (esquecer um dos passos e perder execuções, como hoje).

**Opção C: descoberta automática, sem cadastro**

A entrada aceita qualquer código no formato certo e as telas mostram o que chegar, com o código no lugar do nome.

- Quem cadastra: ninguém. Aparece na hora.
- Prós: nenhum trabalho de cadastro.
- Contras: a chave de envio vem embutida no script do plugin (LEIAME), então quem tem o plugin consegue mandar um aviso com um código inventado, e esse texto apareceria na TV e na página pública. O agente fica sem nome legível, sem ordem no fluxo e sem fator (fora da estimativa para sempre). Não atende ativo/inativo.
- Custo mensal: zero. Esforço: pequeno. Risco: alto para uma página pública.

**Recomendo a A**, aproveitando da C só a ideia de detectar o código novo (Decisão 2), sem publicá-lo.

### Decisão 2: o que acontece quando chega execução de um código não cadastrado

Vale para a Opção A. A função `ta-aviso` deixa de ter lista e passa a conferir só o formato do código (letras minúsculas, números e hífen, até 40); quem decide é o banco.

| | 2a. Recusar (como hoje) | 2b. Aceitar como "pendente" (recomendada) | 2c. Aceitar e mostrar na hora |
|---|---|---|---|
| Execuções do agente novo | perdidas até alguém cadastrar | guardadas desde a primeira | guardadas |
| Página pública | nada muda | não mostra cartão nem o código; soma nos totais, com a frase de rodapé que já existe | mostra o código como nome |
| Gestão | nada | alerta para o administrador: "Agente novo detectado"; cartão no fim da lista, como "pendente" | cartão comum |
| Estimativa | não entra | não entra até ter fator; a tela avisa que há papel sem fator | não entra |
| Risco | esquecer de cadastrar antes de lançar o plugin | alguém com a chave de envio criar códigos falsos | texto de terceiros na TV |
| Esforço | nenhum | pequeno a médio | pequeno |

Na 2b, as proteções são: só o aviso de início cria um pendente; no máximo 5 pendentes ao mesmo tempo (acima disso, recusa, como hoje); os limites de volume por hora e por dia continuam valendo; o código pendente nunca vai para a vitrine pública; o administrador pode descartar um pendente (as execuções dele são apagadas). Quando o administrador confirma o cadastro, o histórico já guardado aparece junto.

Se o dono preferir a 2a, sugiro pelo menos um contador de "avisos recusados por agente desconhecido" (sem o código) para a gestão alertar. Hoje a perda é silenciosa.

**Agente desativado** (`inativo`): some dos cartões, continua no histórico e nos totais, e avisos dele continuam aceitos (pode haver máquina com versão antiga do plugin).

### Decisão 3: como o fator entra na conta, e o que muda na vitrine pública

**Opção 3a: o banco calcula, as duas telas mostram (recomendada).** A conta continua a mesma de hoje: duração somada das execuções concluídas × fator do papel, somando só os papéis que têm fator. Passa a ser feita no banco, com o fator da tabela, e sai pronta em dois lugares: na vitrine (só o total) e no resumo da gestão (por agente, com o fator, para o cartão e para a janela "Como calculamos"). O `app.js` para de multiplicar.

**Opção 3b: o banco calcula para a vitrine e a gestão continua calculando na tela.** Menos mudança na gestão, mas são duas contas que podem divergir; a TV e a gestão mostrariam números diferentes.

**Opção 3c: o monitor recebe duração por agente e os fatores, e multiplica.** Descartada: publica duração por agente, que é mais do que a faixa precisa.

O que a vitrine pública passa a devolver (com a 3a):

- `catalogo`, fora da chave `atividade`, sempre presente: código, nome, linha de apoio e ordem dos agentes ativos. É o que o monitor usa para desenhar os cartões, inclusive com a atividade desligada. Esses textos já são públicos hoje, dentro do `monitor.js`.
- Dentro de `atividade` (só com a atividade ligada, como hoje), a chave `periodo_30d`, **só com somas**: `execucoes`, `ok`, `falhou`, `interrompido`, `sem_sinal`, `duracao_seg`, `com_duracao`, `estimativa_seg` e `sem_fator` (verdadeiro quando algum papel sem fator teve execução concluída no período). Nada por agente, por pessoa ou por projeto. Mesma regra de período e de situação do resumo da gestão (pelo início da execução; "rodando" há mais de 3 horas conta como "sem sinal").
- `agora` e `hoje` continuam como estão.

Três pontos que precisam de resposta, porque a regra escrita na migração atual é "sem horário, sem duração":

1. **Duração de uma execução dá para deduzir.** O monitor lê a cada 30 segundos. Quem comparar duas leituras seguidas vê quanto a soma cresceu, ou seja, a duração da execução que acabou de terminar; arredondar para o minuto não impede isso. Minha sugestão: as somas de 30 dias da vitrine fecham na hora cheia (o período vai até o início da hora atual). Assim, a diferença entre duas leituras mostra no máximo a soma de uma hora inteira. O preço: o número da TV pode ficar até uma hora atrás do da gestão. A palavra final é do agente de Segurança/LGPD.
2. **Período com pouquíssimas execuções.** Com 1 ou 2 execuções em 30 dias, a soma é praticamente a duração de cada uma. Sugestão: abaixo de 10 execuções terminadas, a vitrine não devolve duração nem estimativa, e a faixa mostra "—". O número 10 é o mesmo que a gestão já usa para decidir se mostra a porcentagem.
3. **Mudar um fator muda o passado.** A estimativa é calculada na hora da consulta, então trocar o fator de um papel recalcula os 30 dias inteiros. É simples e é como funciona hoje (o fator está no código). A alternativa, guardar o fator em cada execução, dá mais trabalho e não vejo necessidade. Recomendo aceitar e deixar a troca de fator registrada (quem e quando).

Detalhes para o Dev Backend: o texto "Sem o Cientista de dados" deixa de ser fixo, porque outros papéis podem ficar sem fator (o UX/UI define o texto novo); arredondar só o total publicado, nunca as parcelas; as restrições das tabelas `execucoes` e `execucoes_mensal`, que hoje usam a função `_agentes()`, passam a apontar para a tabela nova; tudo em uma migração nova (`f`), sem editar a `e`.

### Decisão 4: em quantas entregas

- **Uma entrega só:** tabela, fator no banco, vitrine, tela de cadastro e "pendente" juntos. A faixa "Últimos 30 dias" espera tudo.
- **Duas entregas (recomendada):**
  1. Tabela com os dez agentes e fatores de hoje; conta da estimativa no banco; `catalogo` e `periodo_30d` na vitrine; as duas páginas lendo o catálogo do banco; a função `ta-aviso` sem lista. Isso libera a faixa. Enquanto a tela de cadastro não existe, um agente novo entra por uma linha de SQL aplicada pelo dono, como as migrações.
  2. Seção "Agentes" na Administração (com mockup antes, como manda a regra do dono) e o "pendente".

## 3. Rastreabilidade

Não há documento de requisitos com identificadores; uso os pedidos do dono nesta tarefa.

| Pedido | A + 2b + 3a | B | C |
|---|---|---|---|
| Agente novo aparece nas duas telas sem mexer em código | atende | não atende (PR, migração e publicação) | atende, sem nome nem ordem |
| Nome, linha de apoio, ordem, fator, ativo/inativo | atende | atende | não atende |
| Faixa "Últimos 30 dias" com estimativa pronta | atende | atende, com o fator duplicado no banco | não atende (sem fator) |
| Vitrine só com somas, sem pessoa e sem projeto | atende | atende | atende |
| Não perder execução de agente novo | atende (2b) | não atende | atende |
| Política de conteúdo sem mudança | atende | muda nas duas páginas | atende |

O que fica mais difícil com a recomendação: o monitor com mais de dez cartões. A grade de hoje é fixa em 5 × 2, e o teste confere dez. Com o décimo primeiro agente, o desenho precisa de uma regra (6 × 2? texto menor? até quantos?). **Isso é trabalho do UX/UI e precisa entrar no mockup da faixa**, porque a faixa nova já tirou altura da grade.

## 4. Segurança e privacidade

- **Controle de acesso:** a tabela nova fica no schema fechado, sem acesso direto, como as demais. Ler o catálogo público: pela `vitrine()`. Mudar: só funções de administração, pela mesma porta de hoje (login, segundo fator, administrador do painel), com registro em `acessos`.
- **Texto digitado indo para a página pública:** nome e linha de apoio com limite no banco (sugestão: nome até 24 caracteres, apoio até 40, sem quebra de linha nem caracteres de controle). As páginas já escrevem tudo como texto puro (`textContent`), e a política de conteúdo já proíbe HTML montado por script (Trusted Types), então não há caminho para injeção de código.
- **Código pendente:** nunca sai na vitrine. É texto escolhido por quem tem a chave de envio.
- **Dados pessoais (LGPD):** o catálogo não tem dado pessoal. A vitrine continua sem pessoa, sem projeto e sem apelido. O ponto novo é a duração somada, tratado na Decisão 3 (hora cheia e mínimo de 10).
- **Finalidade:** a estimativa continua sendo por papel, nunca por apelido, e o aviso "não serve para avaliar pessoas" continua valendo.
- **Cópia de segurança:** a tabela entra na cópia do projeto Supabase, como as outras. Os dez agentes iniciais também ficam na migração, versionados.
- **Revisão obrigatória:** o README diz que as regras das páginas não mudam sem o agente de Segurança. A vitrine passa a publicar dado novo; a migração e as telas passam pela revisão de Segurança/LGPD e pelo QA antes de produção.

## 5. Esteira: testes e política de conteúdo

**Política de conteúdo (CSP, a lista do que cada página pode carregar e com quem pode falar).**

- Opções A e C: **nenhuma mudança**. Nenhum arquivo novo; o monitor continua com uma única chamada, ao mesmo endereço do Supabase. O teste que compara a política do monitor com a da gestão continua passando como está.
- Opção B: o arquivo novo `agentes.js` precisa entrar em `script-src` de `index.html` e de `monitor.html`, e o teste que confere o `script-src` exato do monitor precisa mudar. É mudança de regra de segurança, com revisão.

**Testes de tela (`testes-tela/`).**

- `monitor.spec.js`: sai o teste "lista de agentes igual à da página de gestão" (não haverá duas listas). Entram: cartões desenhados a partir do `catalogo` da resposta; agente novo aparece na leitura seguinte sem recarregar; agente desativado some; resposta sem `catalogo` (banco ainda não migrado) cai no estado "sem dados" sem quebrar; layout com 10, 11 e 12 cartões em 1920×1080 e 1366×768 (hoje o teste exige exatamente 10); faixa de 30 dias nos estados da proposta de tela.
- `atividade.spec.js` e `qa-atividade.spec.js`: os dados simulados de `atividade_resumo` ganham catálogo e estimativa prontos; a tabela "Como calculamos" passa a vir da resposta; os casos de "agente desconhecido" viram casos de "pendente".
- Tela de cadastro (segunda entrega): incluir, editar, reordenar, desativar, confirmar e descartar pendente; recusa para quem não é administrador.

**Testes de banco (`supabase/tests/time_agentes/`).** Arquivo novo cobrindo: a estimativa do banco dá o mesmo número que a conta atual da tela para os mesmos dados (prova de que nada mudou); aviso de código novo vira pendente; sexto pendente é recusado; a vitrine não devolve código pendente, nem fator, nem nada por agente além de `agora` e `hoje`; corte na hora cheia e mínimo de 10, se aprovados; as funções novas de administração entram na lista de portas do `10_portas_fechadas`.

**Função `ta-aviso`.** O teste que confere a lista de dez códigos vira teste de formato do código.

**Ordem de publicação.** Banco primeiro (a resposta nova é compatível com as páginas atuais, que ignoram campos a mais), depois a função `ta-aviso`, depois as páginas. Tudo por PR na `main`, como hoje.

**Documentação a atualizar junto:** README (itens "Agente que a página ainda não conhece" e "Os fatores ficam em `AGENTES`") e LEIAME (lista de agentes, contrato da vitrine e do resumo).

## 6. Custos

| Cenário | Custo mensal a mais |
|---|---|
| A (tabela no banco) | R$ 0 |
| B (arquivo único) | R$ 0 |
| C (descoberta automática) | R$ 0 |

Nenhuma opção cria serviço novo. A tabela tem poucas linhas e a consulta da vitrine soma no máximo 30 dias de execuções (o teto atual é de 1.500 por dia), com o índice por início que já existe. Não consultei tabela de preços porque nada novo é contratado.

## 7. Riscos e o que cabe no prazo

- **Grade com mais de dez cartões:** sem a regra do UX/UI, o primeiro agente novo quebra o layout da TV. É o risco mais concreto.
- **Gancho do plugin:** se o script do plugin tiver a própria lista de dez, um agente novo continua sem enviar aviso, e isso se corrige no repositório do plugin. A confirmar.
- **Revisão de Segurança da duração pública:** pode pedir mudança na vitrine (hora cheia, mínimo) e atrasar a faixa.
- **Aplicação manual da migração:** as migrações são aplicadas à mão no SQL Editor; a troca das restrições das tabelas precisa ser testada com os dados reais antes.
- **Para deixar para depois:** guardar o fator em cada execução (histórico de fatores); cadastro de agentes de outros plugins; reordenar arrastando (campos numéricos de ordem resolvem no começo).

## 8. Perguntas para o dono, em ordem de importância

1. **Catálogo no banco, com tela de cadastro (Opção A)?** Ou prefere o arquivo único por PR (B)?
2. **Código não cadastrado:** guardar como "pendente" e avisar o administrador (2b), ou continuar recusando (2a)?
3. **Duas entregas?** A primeira libera a faixa "Últimos 30 dias" e deixa o cadastro de agente novo, por enquanto, em uma linha de SQL aplicada por você.
4. **Fator de um agente novo:** os fatores atuais vieram da mediana das estimativas manuais do painel antigo. Um papel novo não tem esse histórico. Quem define o fator dele, e ele pode ficar "sem estimativa" até lá (como o Cientista de dados)?
5. **Trocar um fator recalcula os últimos 30 dias inteiros.** Tudo bem?
6. **Somas públicas fechadas na hora cheia e escondidas com menos de 10 execuções terminadas** (o número da TV pode ficar até uma hora atrás do da gestão)? Vai junto para o agente de Segurança/LGPD.
7. **Quem cadastra agente:** só o administrador do painel, como as outras ações de administração?
8. **Quantos agentes o monitor precisa comportar** (12? 15?), para o UX/UI desenhar a grade?
9. O gancho do plugin tem lista fixa dos dez agentes? (Pergunta para quem mantém o plugin; não consegui ver daqui.)
