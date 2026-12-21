# ADR 0005: fator por família de entrega, e agente novo já entra com fator

- **Status:** Aceito (decisão do dono). Substitui em parte o ADR 0004 (ver "O que muda e o que continua do ADR 0004"). A implementação ainda passa pelo QA.
- **Data:** 21/12/2026
- **Documentos:** `docs/design/fatores/analise-fatores.md` (análise do Cientista de dados, BL-029, versão 2 de 21/12/2026), `docs/design/fatores/mockup-como-calculamos.html` (tela aprovada pelo dono em 21/12/2026), `docs/design/fatores/contrato-familia.md` (contrato técnico do campo `familia`), `time_agentes/catalogo_agentes.sql` (onde os fatores ficam), ADR 0001 (catálogo em arquivo), ADR 0003 (conta da estimativa e foto dos números públicos), ADR 0004 (agente sem fator).

> **Revisão de 21/12/2026, no mesmo dia.** A primeira redação deste ADR dizia "sem campo novo e sem mudança no banco": a família ficaria só em texto, no cabeçalho do arquivo do catálogo. Ao aprovar o mockup de "Como calculamos", o dono decidiu o contrário: a tela mostra a coluna "Tipo de entrega", e para isso **o catálogo ganha o campo `familia`**. Os itens 5 a 8 e as Consequências abaixo já estão na redação nova. O que foi descartado continua listado em "Opções consideradas".

## Contexto

O **fator** de um papel é o número pelo qual o painel multiplica a duração das execuções concluídas desse papel para chegar à "Horas de uma squad humana" (ADR 0003). Ele fica no campo `fator` de cada agente, no arquivo `time_agentes/catalogo_agentes.sql` (ADR 0001).

Até hoje valiam nove fatores diferentes, de 22 a 115, e o Cientista de dados estava sem fator. O ADR 0004 dizia que esses números vinham da mediana das estimativas manuais do painel antigo e, por isso, recusava dar a um agente novo um "fator provisório": seria um número sem base ao lado de números medidos.

A análise do item BL-029 mostrou que essa diferença não existe:

- o dono informou, em 21/12/2026, que **não houve calibração com estimativas manuais do painel antigo**: os fatores antigos foram **uma estimativa inicial feita pelo Claude, sem medição**. O texto do ADR 0004 e o "Como calculamos" da tela estavam errados nesse ponto;
- papéis que entregam o mesmo tipo de coisa tinham fatores muito distantes (Product Owner 22 e Go-to-market 115, os dois entregando documentos), sem motivo que se possa conferir;
- o dono usa a estimativa **só para ordem de grandeza**, e acha que os fatores deveriam estar mais próximos uns dos outros.

## Opções consideradas

Para os valores:

- **A. Um fator por família de entrega** (documento, código, misto), igual para todos os papéis da família.
- **Manter os nove fatores antigos como provisórios**, até uma calibração com amostra. Descartada pelo dono: mantém diferenças entre papéis que ninguém consegue justificar.

Para o agente novo:

- **Recebe o fator da família ao entrar no catálogo.**
- **Fica sem fator até alguém definir** (regra do ADR 0004). Descartada: ficar sem fator equivale a contar zero hora humana para o papel, o que erra para menos com certeza; e o motivo da recusa antiga (não misturar número sem base com números medidos) deixou de valer, porque nenhum fator é medido.

Para onde a família fica registrada:

- **Só em texto**: no cabeçalho do arquivo do catálogo e neste ADR, sem campo novo. Era a primeira redação deste ADR. Descartada pelo dono em 21/12/2026: sem o campo, a tela não tem de onde tirar o tipo de entrega de cada papel, e deduzir o tipo pelo valor do fator sairia errado no dia em que um fator mudasse.
- **Campo novo `familia` em cada agente, guardado ao lado do `fator`** (o arquivo traz os dois). **Escolhida pelo dono.**
- **Campo novo `familia`, com o banco calculando o fator a partir dela** (o arquivo traria só a família, e os números 60, 40 e 50 ficariam numa tabela do banco). Descartada: mudar um número passaria a exigir migration em vez de um PR no arquivo, e o arquivo deixaria de mostrar o fator de cada agente.

## Decisão

**Do dono, em 21/12/2026:**

1. A estimativa de horas de squad humana serve **só para ordem de grandeza**.
2. Os fatores passam a ser **por família de entrega** (opção A):

   | Família | O que o papel entrega | Fator | Papéis de hoje |
   |---|---|---|---|
   | Documento | requisitos, decisão, especificação, parecer, plano | **60** | Product Owner, Go-to-market, Arquiteto, UX/UI, Segurança/LGPD |
   | Código | código ou configuração, com testes | **40** | Dev Backend/DBA, Dev Frontend, DevOps |
   | Misto | documento e código em partes parecidas | **50** | QA, Cientista de dados |

3. **Agente novo recebe o fator da sua família ao entrar no catálogo.** Quem classifica a família é o Cientista de dados, no cadastro. Agente do catálogo deixa de ficar sem fator por padrão. O Cientista de dados, único que estava sem fator, passa a ter 50.
4. **Continua valendo:** agente **não cadastrado** no catálogo não tem fator e fica fora da estimativa, com o aviso "exclui papéis sem fator"; e o campo `fator` continua aceitando vazio (`null`).
5. **O catálogo ganha o campo `familia`** (decisão de 21/12/2026, ao aprovar o mockup `docs/design/fatores/mockup-como-calculamos.html`). Motivo: a janela "Como calculamos", na gestão, mostra a coluna "Tipo de entrega" de cada papel, e **a página não deduz o tipo pelo valor do fator**. Na tela o nome é "Tipo de entrega"; no arquivo, no banco e no código é `familia`. Os textos do mockup foram aprovados como estão, inclusive "O resultado pode errar em 2 a 3 vezes".

**Detalhamento técnico (Arquiteto).** A especificação completa está em `docs/design/fatores/contrato-familia.md`; aqui fica o resumo.

6. **O campo:** `familia` em cada agente do arquivo `time_agentes/catalogo_agentes.sql` e coluna nova na tabela `time_agentes.agentes`. Valores: `documento`, `codigo` ou `misto` (minúsculas, sem acento), ou `null`. Cada item do arquivo passa de sete para **oito campos**, todos obrigatórios. Pede uma migration nova, `20261215g`, aplicada **antes** do arquivo.
7. **`fator` e `familia` andam juntos: ou os dois preenchidos, ou os dois `null`.** O banco recusa um sem o outro. Com isso, `null` continua válido só como exceção, em dois casos: agente não cadastrado (pendente, ADR 0002), que nunca tem fator nem família; e agente cadastrado antes de a família estar classificada, que entra com os dois `null`. O segundo caso deve ser raro e curto: as telas avisam enquanto durar (ADR 0004, itens 2 e 4).
8. **Trava de coerência entre fator e família: proposta do Arquiteto, decidido pelo dono em 21/12/2026 (com a trava).** Ao aplicar o arquivo, o banco recusa a lista inteira se dois agentes da mesma família tiverem fatores diferentes. O banco **não guarda** os números 60, 40 e 50: eles continuam só no arquivo, e mudar o valor de uma família continua sendo um PR no arquivo (a trava só garante que ninguém da família foi esquecido). Custo: dar a um papel um fator próprio, diferente do da família (item 13), ou voltar aos nove fatores antigos, passa a exigir uma migration que mude essa regra. A alternativa é não ter trava e confiar só na revisão do PR.
9. **Cadastro de agente novo** (mesmo caminho do ADR 0001: PR no arquivo, depois o dono aplica no SQL Editor): o PR traz a `familia`, classificada pelo Cientista de dados, e o `fator` dela. A descrição do PR diz a família e quem classificou, sempre pelo **papel** (por exemplo, "Cientista de dados"), nunca pelo nome de uma pessoa: o texto fica no histórico do Git, e nome de pessoa ali seria dado pessoal difícil de retirar (ressalva B2 do `docs/design/fatores/parecer-seguranca.md`). O mesmo vale para o registro das classificações na análise do BL-029. **O banco não aplica fator padrão sozinho:** o número é escrito por uma pessoa no PR; o banco confere que é igual ao dos outros agentes da mesma família (item 8).
10. **Quem recebe a família:** só a gestão, com login, na mesma resposta que já leva o fator (`catalogo`). **A página pública e a TV não recebem a família**, como já não recebem o fator.
11. **A conta não muda** (ADR 0003): duração das execuções concluídas × fator do papel, somando só os papéis com fator. A família não entra na conta: serve para a tela e para a conferência do item 8. Mudam os números do arquivo.
12. **De onde vêm 60, 40 e 50:** da análise do BL-029, versão 2, seção 4.2. Para cada família, compara-se um ritmo de referência do agente com um ritmo de referência de uma pessoa (palavras de documento ou linhas de código prontas por hora), o que dá uma faixa; o fator é o centro dessa faixa (63,2 para documento, 44,7 para código, 53,2 para misto), arredondado para um algarismo. As entradas são premissas, não medições deste time. Cada fator pode estar cerca de 3 vezes acima ou abaixo do valor certo; se todos errarem para o mesmo lado, o total erra na mesma proporção. A diferença entre 40, 50 e 60 é menor que essa incerteza.
13. **Calibração com amostra (decisão do dono em 21/12/2026):** a calibração com amostra às cegas (antiga Fase B; seção 8 da análise) é **opcional para o uso atual**, que é ordem de grandeza. Passa a ser **obrigatória, antes do novo uso**, se a estimativa ganhar outra finalidade: conta de economia de horas, retorno, meta ou algo parecido. Se uma calibração der a um papel um fator próprio, diferente do da família, isso é uma decisão nova, com ADR próprio (e, pela trava do item 8, decidida pelo dono em 21/12/2026, com uma migration que a ajuste).
14. **Não decidido aqui:** a definição de "hora humana equivalente" e a lista de eventos que pedem revisão dos fatores (as duas pendentes na seção 11 da análise). O novo texto de "Como calculamos" **já foi decidido**: é o do mockup aprovado em 21/12/2026.

## O que muda e o que continua do ADR 0004

**Deixa de valer:**

- a decisão do dono "agente novo sem fator fica sem estimativa até alguém definir", como regra para quem entra no catálogo;
- o descarte da opção "fator provisório";
- a frase do Contexto que dá os fatores como vindos da mediana das estimativas manuais do painel antigo.

**Continua valendo, sem mudança:**

- item 1: `fator` pode ser `null`; papel sem fator e agente pendente ficam fora da soma;
- item 2: o banco avisa quando a soma ficou incompleta (lista de códigos na gestão; só verdadeiro ou falso, `sem_fator`, na vitrine pública);
- item 3: definir ou trocar um fator é um PR no arquivo do catálogo;
- item 4: os textos aprovados ("Estimativa · exclui papéis sem fator" na TV; "Não inclui {Nome}, sem fator." e variações na gestão);
- item 5: com menos de 10 execuções concluídas, a TV não mostra a estimativa nem o aviso.

## Consequências

- **O número da estimativa muda sem que nada tenha acontecido.** Trocar os fatores recalcula os 30 dias inteiros (ADR 0003, decisão 4): na gestão, na hora em que o arquivo for aplicado; na TV, quando a foto avançar. O sentido e o tamanho do salto dependem de quais papéis concentram as horas, e isso não foi medido. O registro de cada aplicação do catálogo (ADR 0001, item 7) guarda a data, para explicar o salto depois.
- **O aviso de papel sem fator fica raro.** Com o Cientista de dados em 50, ele só aparece quando houver agente não cadastrado com execução concluída, ou um cadastrado sem família classificada. O caminho continua existindo e precisa continuar testado.
- **O texto "Como calculamos" da gestão muda** para o do mockup aprovado: sai a frase "calibrado pela mediana das estimativas manuais do painel antigo" (`TEXTO_ESTIMATIVA`, em `docs/app.js`), entram a premissa, a margem de erro e a coluna "Tipo de entrega".
- **Os números 60, 50 e 40 ficam escritos no texto da tela** (parágrafo 3, aprovado como está). Se o arquivo mudar o valor de uma família, o texto da tela precisa mudar no mesmo PR. Um teste de banco confere os três valores do arquivo e, ao falhar, avisa disso.
- **Há mudança de banco:** migration `20261215g` (coluna `familia`, regra "fator e família juntos", `_catalogo_gravar` com oito campos, `familia` na resposta do catálogo da gestão). Ela vai **antes** do arquivo: o arquivo novo, de oito campos, não aplica no banco antigo, e o arquivo antigo, de sete, não aplica no banco novo. Nos dois casos a aplicação falha sem gravar nada.
- **Requisitos a ajustar pelo Product Owner** (`docs/design/monitor-horas/requisitos.md`): a decisão D9 e a história MON-04 (agente sem fator), o CA-19 (agente novo sem fator), o CA-90 ("com os mesmos fatores"), o **RNF-06** (incluir a família na lista do que a página pública não recebe) e o **CA-89** (a família chega à gestão e, diferente de dono, versão e ciclo, **é mostrada**, só em "Como calculamos").
- **Testes que acompanham a mudança**, no mesmo PR: os de banco que aplicam uma lista (`10_portas_fechadas.sql`, `97_catalogo.sql`, `98_qa_catalogo.sql`) passam a usar oito campos e ganham os casos da família; os de tela (`testes-tela/`) mudam com o texto e a tabela. Lista completa no contrato.
- **Trava parcial contra fator fora da família** (item 8, decidido pelo dono em 21/12/2026): o banco recusa fatores diferentes dentro da mesma família. Ele não sabe se a família foi bem escolhida: isso continua com o Cientista de dados e com a revisão do PR. Mudar o valor de uma família continua exigindo trocar o fator de cada agente dela no arquivo; a trava garante que nenhum fica para trás.
- **A classificação em três famílias é uma simplificação.** Papéis da mesma família passam a ter o mesmo fator, mesmo que na prática sejam diferentes. É coerente com o uso para ordem de grandeza.
- A vitrine pública continua sem devolver fatores e não devolve a família. A família não é dado pessoal. Nenhuma função nova na API, nenhuma mudança na política de conteúdo das páginas, nenhum serviço novo.
- Custo mensal: zero.
