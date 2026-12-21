# Parecer de Segurança e LGPD: fator por família de entrega (BL-029)

Segurança/LGPD, 21/12/2026. Revisão **do código pronto, antes de produção**, da entrega ainda não commitada no ramo `claude/fator-papel-configuracao-8ebc18`. Revisei só por leitura e não alterei código. **Não rodei os testes**, porque esta sessão não tem terminal. Para conferir, li o código dos testes e cruzei com o código do produto.

**Escopo lido:**
- `supabase/migrations/20261215g_time_agentes_familia.sql` (inteira), comparada com `_catalogo_gravar`, `_catalogo_gestao` e o bloco de liberações da migration `f`, e com `_fechar()` da migration `a`;
- `time_agentes/catalogo_agentes.sql`;
- `time_agentes/conferir_labdame.sql` (blocos 10b e 11);
- `supabase/tests/time_agentes/97_catalogo.sql` (casos H3 a H10) e o trecho de `10_portas_fechadas.sql` sobre `_catalogo_gravar`;
- `docs/app.js`: `h()`, `anexar()`, `lerCatalogo`, `FAMILIAS`, `textoSemFator`, `fileiraAtividade`, `janelaComoCalculamos` e `faixaPendentes`;
- `testes-tela/atividade.spec.js` (casos da família e do código com sinais de HTML) e `simulador.js`;
- ADR 0005, `contrato-familia.md`, `requisitos.md` v5 (RNF-06, RNF-07, CA-89, CA-106 a CA-116) e `analise-fatores.md` (seções 7 a 12);
- os dois pareceres anteriores, para comparar.

**Fora do escopo:** o CSS, o painel do Supabase, qualquer ambiente real, o gancho do plugin e a `ta-aviso`, que não mudaram.

## Resumo

A entrega acrescenta um campo que **não é dado pessoal** (o tipo de entrega de um papel de agente) e mantém as portas como estavam:
- nenhuma função nova e nenhuma liberação nova;
- `_fechar()` no fim, com a mesma lista de liberações da migration `f`;
- `_catalogo_gravar` continua sem `security definer` e fechada para os papéis da API;
- `_catalogo_gestao` continua interna, com `search_path` vazio.

A família chega só à gestão, com login, pelo mesmo `catalogo` que já leva o fator. Um teste prova que a vitrine e a foto não a recebem.

A função de gravação recusa a lista inteira, sem gravar nada, quando recebe entrada inesperada: família ausente, de outro tipo, com maiúscula, com acento, com espaço ou vazia; fator sem família ou família sem fator; e fatores diferentes dentro da mesma família. Cada caso tem teste que confere também que a tabela e o registro de aplicações ficaram iguais.

Na gestão, o código do agente não cadastrado é escrito como texto. Há teste com `<img src=x>`.

**Nenhum achado Crítico, Alto ou Médio.** Ficam três achados Baixos e duas sugestões opcionais. Para a conferência com amostra (antiga Fase B), que não faz parte desta entrega, deixo registradas as ressalvas que valem antes de qualquer coleta.

**Veredito: aprovado com ressalvas.**

## Gate OWASP Top 10

- **Edição:** OWASP Top 10:2025. Consultei https://owasp.org/Top10/ em 21/12/2026: o endereço redireciona para https://top10.owasp.org/, que leva à edição 2025. É a mesma edição da referência do gate.
- **Escopo da entrega:**
  - migration `g`: coluna `agentes.familia`, regras `agentes_familia_valida` e `agentes_fator_familia`, `_catalogo_gravar` com oito campos e a trava "um fator por família", `_catalogo_gestao` com `familia`;
  - os arquivos do catálogo e da conferência;
  - a janela "Como calculamos" em `app.js`;
  - os testes.
- **Superfície exposta:**
  - anônimo, pela `vitrine()`: a migration não recria a função, e ela não recebe a família;
  - gestores e administradores com login e segundo fator, por `atividade_resumo` e `atividade_execucoes`, que não foram recriadas e só passam a levar a chave nova pelo `catalogo`;
  - o dono, pelo SQL Editor, com `_catalogo_gravar`.
  - Nenhuma superfície nova.

| Código | Categoria | Situação | Evidência | Achado e gravidade | Responsável |
|---|---|---|---|---|---|
| A01 | Controle de acesso quebrado | Atende | A migration `g` não cria função e não libera nada novo. O bloco de `grant` (linhas 190 a 215) é igual, linha a linha, ao da `f` (linhas 939 a 964). A família sai só por `_catalogo_gestao()`, interna e fechada, que só as funções da gestão chamam. Teste H10 (`97_catalogo.sql`, linhas 1101 a 1138): a vitrine, com a atividade ligada e desligada e depois de a foto avançar, traz `catalogo` com exatamente `apoio,codigo,nome` e não contém o texto `familia`. O piloto novo aparece sem `fator` e sem `familia`. A linha de `vitrine_foto` não contém `familia` e a tabela não ganhou coluna. O teste de controle prova que a busca funciona, porque o catálogo da gestão contém `familia` | Nenhum | |
| A02 | Configuração de segurança incorreta | Atende | `select time_agentes._fechar();` no fim (linha 188): ele revoga tudo de `public`, `anon`, `authenticated` e `service_role` nas tabelas, sequências e funções dos dois schemas. As duas funções recriadas têm `set search_path = ''`. `_catalogo_gravar` continua sem `security definer` (linha 68), e o teste R2 de `10_portas_fechadas.sql` (linhas 79 a 82) e o teste geral de `search_path` (linha 55) continuam valendo. `_catalogo_gestao` continua `stable security definer` com `search_path` vazio, como na `f`. Tabela já com RLS e sem policy. A coluna nova não tem permissão própria | Nenhum | |
| A03 | Cadeia de suprimentos | Não se aplica | Nenhuma dependência, script, CDN ou endereço novo. Contrato, seção 0: a política de conteúdo (CSP) não muda | Nenhum | |
| A04 | Falhas criptográficas | Não se aplica | Nenhum segredo novo. O SHA-256 de `catalogo_aplicacoes` é só um resumo de integridade | Nenhum | |
| A05 | Injeção | Atende | **Banco:** nenhum SQL dinâmico novo. O `format('... "%s" ...')` da trava (linha 132) só monta a mensagem de erro, com valores que já passaram pela lista fechada de três famílias e com números. A família é conferida com `collate "C"` contra a lista fechada (linhas 98 a 102), e a regra da tabela repete essa lista (linhas 38 a 40). **Página:** o código não cadastrado vem de `estimativa.sem_fator`, filtrado para texto (`app.js`, linhas 1582 e 1609). Ele vira nó de texto por `anexar()` (linha 179: `document.createTextNode`), e não há `innerHTML` em `app.js`. A família aparece só pelo rótulo fixo de `FAMILIAS`, escolhido com `hasOwnProperty` (linhas 1129 e 1136), então `toString` não vira rótulo. Testes: `atividade.spec.js`, linhas 360 a 366, mostra `<img src=x>` como texto; as linhas 316 e 317 usam família `{x:1}`, `'toString'` e `'<b>documento</b>'` | Nenhum. Sugestão S1 (filtro de formato na janela) | |
| A06 | Design inseguro | Atende | Trava "um fator por família" (decisão do dono, ADR 0005, item 8). Ela conta os aposentados (H6). A regra "fator e família juntos" está na função e na tabela (H4 e H7). O pendente não pode ter família (H7). A página não deduz o tipo pelo fator (CA-108, teste nas linhas 291 e 292). A família não entra na conta (contrato 2.4; caso 11 do contrato) | A trava existe só na aplicação do arquivo. Um `update` direto no SQL Editor a contorna (B3, Baixo) | Dev Backend |
| A07 | Falhas de autenticação | Não se aplica | Nenhuma mudança em login, sessão, segundo fator ou chave de envio | Nenhum | |
| A08 | Integridade de software e de dados | Atende com ressalva | A migration roda numa transação só e é reaplicável (H3: reaplicar o preenchimento muda 0 linhas, antes e depois do arquivo). Se houver agente fora dos dez com fator, a migration inteira falha, e o bloco 11a mostra isso antes. As duas ordens erradas (arquivo de sete campos com a `g`, arquivo de oito sem a `g`) falham sem gravar (contrato 2.8; H4, "campo antigo de sete"). Cada aplicação é registrada em `catalogo_aplicacoes`, que só aceita inclusão | Os testes não rodam sozinhos no PR. Não os rodei, então a prova de que passam ainda falta (B1, Baixo). O que vem de antes: migration e arquivo aplicados à mão pelo dono (decisão anterior) | QA; DevOps |
| A09 | Registro e alerta | Atende | `catalogo_aplicacoes` registra data, quantidade de itens e resumo da lista, e a família entra no resumo. A data dessa aplicação explica o salto da estimativa (ADR 0005, Consequências). As recusas são do SQL Editor, com mensagem para o dono | Nenhum novo. B3 do parecer anterior (descarte sem registro) continua no backlog | |
| A10 | Condições excepcionais | Atende | Toda recusa é um `raise exception` antes do `insert`, e a transação é desfeita (H4 e H6: "as recusas não gravam nada", tabela e registro iguais). A conversão `(e->>'fator')::numeric` da trava só alcança itens já validados como número. A página com o banco antigo, sem a chave, mostra "—" sem tela de erro (CA-109, teste nas linhas 303 e 304). Valor desconhecido vira `null` | Nenhum | |

**Veredito do gate: aprovado com ressalvas.** Não há achado Crítico nem Alto. Os achados B1 a B3 vão ao backlog pelo Product Owner. O B1 é condição para produção (abaixo).

## Condições para produção

1. **Testes verdes anexados ao PR** (QA), porque eu não rodei nada:
   - banco: `rodar.sh`, com `97_catalogo.sql`, `98_qa_catalogo.sql` e `10_portas_fechadas.sql`, confirmando que a `g` entra depois da `f`;
   - tela: Playwright, com `atividade.spec.js`, `qa-atividade.spec.js`, `catalogo-gestao.spec.js` e `monitor.spec.js` sem mudança.
2. **Ordem de publicação do contrato, seção 7:**
   - passo 0: conferir a cópia de segurança;
   - bloco 11 da conferência: o 11a precisa dar 0 linhas;
   - migration `g`;
   - arquivo do catálogo, anotando o resumo;
   - merge por último.

## Achados, por gravidade

### B1 (Baixo). Não há prova de que os testes passam

**Evidência.** O contrato diz, na seção 9, item 4: "Testes automáticos no PR: continuam desligados (o `ci-proposta.yml` não foi ativado)". O RNF-07 também diz que "Os testes não rodam sozinhos no PR". Eu não tenho terminal.

**Avaliação.** Os testes que li cobrem tudo o que esta revisão pede:
- portas fechadas;
- a vitrine sem a família;
- as recusas sem gravar;
- o XSS no código do agente.

Sem rodar, porém, não sei se passam. O risco é Baixo porque a superfície não muda. Esta ressalva já aparecia no parecer anterior.

**Recomendação (QA):** anexar ao PR a saída do `rodar.sh` e do Playwright. **(DevOps, backlog):** ligar o `ci-proposta.yml` quando o dono decidir.

### B2 (Baixo). "Quem classificou" pode virar nome de pessoa no PR e no Git

**Evidência.** O ADR 0005, item 9, diz: "A descrição do PR diz a família e quem classificou". O cabeçalho de `catalogo_agentes.sql` (linhas 41 e 42) diz o mesmo. A análise, seção 9, tem a coluna "Quem classificou" e pede "acrescentar uma linha" a cada papel novo. Hoje ela traz só "Dono do painel (opção A)", que é um papel.

**Avaliação (interpretação minha).** A regra é a mesma do campo `dono`, que é "área, nunca o nome de uma pessoa" (B4 do parecer anterior). Se alguém escrever um nome, ele vira dado pessoal de empregado no histórico do Git, que é difícil de apagar. O risco é pequeno e futuro.

**Recomendação (Product Owner e Cientista de dados):** escrever no ADR 0005, item 9, na seção 9 da análise e no cabeçalho do arquivo que "quem classificou" é registrado pelo **papel** (por exemplo, "Cientista de dados" ou "Dono do painel"), nunca pelo nome.

### B3 (Baixo). A trava "um fator por família" é contornável por `update` direto

**Evidência.** O próprio teste confirma: "update troca a família mantendo a regra (a tabela aceita; a trava é do arquivo)" (`97_catalogo.sql`, linhas 934 e 935). A trava existe só em `_catalogo_gravar` (migration, linhas 127 a 140), porque compara linhas entre si (contrato 2.3).

**Avaliação.** Só o dono, no SQL Editor, consegue fazer isso. Não expõe dado nem dá acesso. O efeito seria a estimativa, que é só ordem de grandeza, ficar diferente do arquivo até a próxima aplicação, que reescreve a tabela. É um risco de integridade, não de confidencialidade.

**Recomendação (Dev Backend, backlog):**
- incluir em `conferir_labdame.sql` uma consulta só de leitura, "famílias com mais de um fator", com resultado esperado de 0 linhas;
- dizer no LEIAME que fator e família só mudam pelo arquivo, nunca por `update`.

Não recomendo gatilho na tabela: seria desproporcional.

## Ressalvas registradas para a conferência com amostra (antiga Fase B)

Ela está fora desta entrega e não entra no gate. Avaliei o protocolo da `analise-fatores.md`, seção 8, a pedido. A própria análise já diz: "antes de qualquer coleta, passar pela revisão de Segurança e LGPD". Concordo, e registro agora **o que essa revisão vai exigir**, para o protocolo não ser montado de um jeito que precise ser refeito.

**O que a lei diz** (Lei 13.709/2018, consultada em planalto.gov.br em 21/12/2026):

- art. 5º, I: "dado pessoal: informação relacionada a pessoa natural identificada ou identificável";
- art. 6º, I: "finalidade: realização do tratamento para propósitos legítimos, específicos, explícitos e informados ao titular, sem possibilidade de tratamento posterior de forma incompatível com essas finalidades";
- art. 6º, III: "necessidade: limitação do tratamento ao mínimo necessário para a realização de suas finalidades".

**Interpretação minha:**

1. **A amostra cria um dado que hoje não existe: a execução ligada ao pedido e à entrega.** A análise reconhece que o banco não guarda isso "de propósito, por privacidade" e que a amostra "teria de ser montada daqui para a frente". O pedido é texto escrito por uma pessoa. A entrega (documento ou diff) pode trazer o nome do autor do commit. Juntos com a duração e o apelido, identificam quem rodou. A finalidade declarada do painel diz que "É proibido usar estas informações para avaliar desempenho, jornada ou produtividade de pessoas" (rodapé da gestão, `app.js`, linha 187). Uma amostra que permita ler "a pessoa X pediu Y e o agente levou Z" chega perto desse uso proibido. **Exigência:** antes de mostrar a entrega ao avaliador, tirar apelido, autor de commit, nome de projeto e qualquer identificador. Guardar a ligação entre a execução e a amostra só até o cálculo e depois apagar. Publicar o resultado só por família ou papel, nunca por pessoa, apelido ou projeto.
2. **A "âncora" cronometra pessoas de verdade** (seção 8, item 3: "tarefas feitas de verdade por uma pessoa, com o tempo cronometrado"). Isso é dado pessoal de desempenho de empregado, de forma direta. **Exigência:**
   - participação voluntária, com aviso claro da finalidade (só calibrar o fator) antes de começar;
   - registro sem nome;
   - o tempo individual apagado depois do cálculo;
   - nenhum uso para avaliar a pessoa;
   - hipótese de base legal validada pelo encarregado.
3. **As entregas podem conter dado pessoal dos projetos ou informação sensível**, como pareceres de segurança com falhas ainda abertas. Pareceres de segurança são justamente a entrega do papel Segurança/LGPD, que está na família documento. **Exigência:**
   - o avaliador assina compromisso de sigilo;
   - itens de segurança ainda não corrigidos ficam fora da amostra, ou passam por anonimização prévia;
   - entregas com dado pessoal de cliente ou de terceiro ficam fora da amostra;
   - o material fica num lugar com acesso restrito e prazo de descarte definido.
4. **Novo dado, nova linha no inventário.** A coleta precisa entrar no inventário de dados pessoais, com finalidade, base legal, local, acesso e retenção, e passar por uma avaliação do encarregado antes de começar. Se o novo uso for conta de economia de horas ou meta (análise, seção 7), a finalidade muda e o aviso aos usuários do plugin precisa ser revisto (art. 6º, I).

**Responsável:** Cientista de dados, que desenha a coleta, e encarregado ou assessoria jurídica, que validam a base legal. Esta parte depende do encarregado e não é decisão técnica.

## Políticas internas consultadas

**Políticas internas não consultadas.** O projeto não tem `CLAUDE.md` no repositório, e a tarefa não indicou o caminho das políticas da empresa. A controladora é a Realbem, conforme D19 e RNF-06.

**Contrato com o fornecedor (Supabase): não consultado,** pelo mesmo motivo. A condição C3/N5 (região e DPA) continua pendente, como no parecer anterior.

**Referência de dados financeiros e de crédito:** não se aplica, porque o projeto não trata crédito, conta nem pagamento.

## Divergências com as políticas internas

Não avaliei divergências com as políticas internas, porque elas não foram consultadas. Achei uma divergência dentro do próprio repositório, já resolvida por esta entrega: a frase "calibrado pela mediana das estimativas manuais do painel antigo" afirmava uma calibração que não houve (ADR 0005, Contexto). Ela sai da tela, e os casos CA-106 e 6.2.1 do contrato testam essa saída. Isso melhora a transparência (art. 6º, VI) do que se diz sobre o número.

## LGPD

- **A família não é dado pessoal.** Ela descreve um papel de agente, não uma pessoa. A conta continua por papel e "Nunca é calculada por apelido" (CA-106, parágrafo 2).
- **Necessidade:** a família só chega a quem já recebia o fator (gestores e administradores com login). A tela a mostra só na janela "Como calculamos" (CA-114). A vitrine pública não a recebe, com teste.
- **O código não cadastrado na janela** já aparecia para os mesmos gestores no texto do cartão ("Não inclui …, sem fator.") e na faixa de pendentes. A janela não traz dado novo do servidor (contrato 4.2).
- **O aviso de agente não cadastrado** mudou só de texto. Não passou a mostrar nenhum dado novo.

### Inventário de dados pessoais

**Nada muda nos dados pessoais com esta entrega.** O repositório continua sem `docs/seguranca/dados-pessoais.md`, uma pendência do parecer de 18/12/2026. A tarefa me autorizou a gravar só este parecer, então o recorte fica aqui. A linha do catálogo do parecer anterior passa a ser esta:

| Dado | Titular | Empresa controladora | Finalidade | Base legal proposta (hipótese) | Onde fica | Quem acessa | Retenção |
|---|---|---|---|---|---|---|---|
| Catálogo: código, nome do papel, apoio, fator, **família**, ciclo, versão | nenhum (papéis, não pessoas) | Realbem | desenhar as telas, calcular a estimativa, governança dos agentes | não é dado pessoal | `time_agentes.agentes`; `catalogo_agentes.sql` e histórico do Git | público: código, nome e apoio dos ativos; gestores e administradores: tudo, e a tela mostra a família só em "Como calculamos"; dono: SQL Editor | enquanto o agente existir; o aposentado fica |
| "Quem classificou" a família (PR e análise, seção 9) | nenhum, se for papel (B2); empregado, se alguém escrever um nome | Realbem | rastrear a classificação | não é dado pessoal na regra proposta | descrição do PR; `analise-fatores.md`; histórico do Git | quem lê o repositório | indefinida no Git |

As outras linhas do recorte de 18/12/2026 continuam iguais. A futura amostra (antiga Fase B) entraria como linha nova, conforme as ressalvas acima.

## Sugestões (opcionais)

Elas não entram no gate nem no backlog. Ficam para o dono decidir.

- **S1.** Em `janelaComoCalculamos` (`app.js`, linha 1609), os códigos de `sem_fator` são filtrados só por "texto não vazio". A faixa de pendentes já usa `codigoValido()` antes de montar o comando. Aplicar o mesmo filtro na janela manteria as duas iguais e funcionaria como defesa a mais. Hoje já é seguro, porque o texto vira nó de texto e o banco só aceita código no formato.
- **S2.** O teste H3 copia o preenchimento da migration (comentário "mudar nos dois lugares", `97_catalogo.sql`, linha 949). Se as duas cópias se separarem, o teste continua passando sem provar a migration. Não é risco de segurança, mas uma comparação automática do texto, como a que já existe entre `validar.ts` e o banco, evitaria isso.

## Controles que estão bem e não devem ser removidos

- `_fechar()` no fim da migration, com as liberações repetidas uma a uma e a mesma lista da `f`.
- `_catalogo_gravar` sem `security definer`, fechada para a API, com lista fechada de campos (agora ordenada com `collate "C"`, o que deixa a comparação estável) e recusa da lista inteira antes de qualquer `insert`.
- Família conferida em dois lugares: na função (lista fechada, `collate "C"`) e na tabela (`agentes_familia_valida`), mais a regra "juntos" (`agentes_fator_familia`).
- Migration que falha inteira se houver agente cadastrado fora dos dez com fator, e o bloco 11a, só de leitura, que mostra isso antes.
- Teste H10 da vitrine, que procura pelas chaves exatas e pela ausência de `familia`, e não pela palavra `codigo`. Esse cuidado está anotado no contrato e no teste e não deve ser "simplificado".
- Rótulos fixos de família na página, escolhidos com `hasOwnProperty`. A página nunca exibe o texto da família que veio do banco.
- `h()` e `anexar()` só com texto e `setAttribute`, sem `innerHTML`, protegidos por Trusted Types na CSP.
- O texto "Não serve para avaliar pessoas" (CA-106, parágrafo 4) e o rodapé de finalidade da gestão.

## O que não consegui verificar

- **A execução dos testes.** Não rodei nenhum (B1).
- Se existe em produção algum agente cadastrado fora dos dez. Quem confirma é o bloco 11a, rodado pelo dono no passo 1.
- O diff exato de `docs/app.js` contra a `main`. Sem terminal, li as funções afetadas inteiras, mas não a lista de linhas mudadas. Se o PR mexer em outra parte do arquivo, ela não foi revisada aqui.
- O painel do Supabase (região, DPA, quem acessa a conta), o contrato do fornecedor e as políticas internas da Realbem, porque o caminho não foi indicado.
