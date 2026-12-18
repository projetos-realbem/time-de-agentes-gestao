# Parecer de Segurança e LGPD: catálogo de agentes, pendentes e vitrine com 30 dias (revisão de desenho)

Segurança/LGPD, 18/12/2026. Revisão **de desenho, antes da implementação**. Nenhum código foi alterado.

**Escopo lido:** `docs/adr/0001` a `0004`; `docs/design/monitor-horas/contrato.md`, `requisitos.md`, `proposta.md` (trechos de "Novos agentes" e "Fora da tela") e `arquitetura-catalogo.md`; `supabase/migrations/20261215e_time_agentes_atividade.sql` (seções 0, 1, 3, 6 e 7); `supabase/functions/ta-aviso/index.ts` e `validar.ts`; `README.md` e `time_agentes/LEIAME.md` (trechos de vitrine, chave de envio, limites, finalidade e exclusão por apelido).

**Fora do escopo:** o gancho do plugin (outro repositório), as telas (o PR das páginas terá revisão própria), o painel do Supabase e qualquer ambiente real.

## Resumo

O desenho é bom e mantém as regras fortes do painel: portas fechadas, vitrine sem pessoa e sem projeto, textos públicos vindos só de arquivo revisado em PR, código do agente preso a um formato e páginas que escrevem tudo como texto. **Nenhum achado Crítico ou Alto.** O ponto principal é Médio: o corte na hora cheia **não** impede que a diferença entre duas horas revele a duração e o **resultado** (concluída, falhou, interrompida) de uma execução isolada. O mínimo de 10 e o arredondamento ao minuto não ajudam contra isso. A duração em si já se deduz hoje pela vitrine em tempo real (`agora`), então o dado realmente novo é o resultado da execução. A correção é barata se entrar no contrato agora.

**Veredito: aprovado com ressalvas.** O backend pode começar depois que o contrato absorver as quatro mudanças obrigatórias da seção "O que muda no contrato" (O1 a O4). Na O1 o dono decide entre três caminhos; um deles é aceitar o risco por escrito.

## Gate OWASP Top 10

- **Edição:** OWASP Top 10:2025, conferida em https://top10.owasp.org/ (o endereço owasp.org/Top10 redireciona para lá) em 18/12/2026. É a mesma edição da referência do gate.
- **Escopo da entrega:** migration `f` (tabela `agentes`, `_catalogo_gravar`, `_pendente_descartar`, chave estrangeira, `receber_aviso`, `vitrine`, `atividade_resumo`, `atividade_execucoes`, `meus_projetos`); arquivo `time_agentes/catalogo_agentes.sql`; `validar.ts` da `ta-aviso`.
- **Superfície exposta:** anônimo, pela `vitrine()` (chave pública do projeto, chamada a qualquer frequência, não só a cada 30 s); quem tem a chave de envio (qualquer pessoa da organização com o plugin, porque a chave vem embutida no script: LEIAME, "Caminho do aviso", item 1), pela `ta-aviso`; gestores com login e segundo fator, pelas funções da Atividade; o dono, pelo SQL Editor.
- Como é revisão de desenho, "Atende" aqui significa "o contrato prevê o controle e o teste que o prova". A prova vem no PR.

| Código | Categoria | Situação | Evidência | Achado e gravidade | Responsável |
|---|---|---|---|---|---|
| A01 | Controle de acesso quebrado | Atende com ressalva | Contrato 2.1 (tabela sem policy nem permissão), 2.3 (funções internas sem permissão para `anon`, `authenticated` e `service_role`), 3.2 a 3.6 (pendente e inativo fora de `catalogo`, `agora`, `hoje` e `ordem_30d`), 8 (`10_portas_fechadas`) | Falta o teste que prova que nenhum código pendente ou inativo aparece **em lugar nenhum** do JSON público (M2, Médio). Ver O2 | Dev Backend, QA |
| A02 | Configuração de segurança incorreta | Atende com ressalva | Contrato 1 (CSP e Trusted Types sem mudança), 2.1 (RLS ligada), padrão `_fechar()` da migration `e` | As funções internas não precisam de `security definer`: o único chamador é o papel `postgres` (B3, Baixo) | Dev Backend |
| A03 | Cadeia de suprimentos | Não se aplica | Nenhuma dependência, arquivo de script ou endereço novo (contrato 1) | Nenhum | |
| A04 | Falhas criptográficas | Não se aplica | Nenhum segredo novo. A chave de envio embutida no plugin é decisão anterior do dono (LEIAME, "Interruptor e troca da chave") | Nenhum novo | |
| A05 | Injeção | Atende com ressalva | Catálogo lido como `jsonb` com campos fechados (contrato 2.3); código preso a `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` (2.2); páginas só com `textContent` (1, 3.8) | O limite de `nome` e `apoio` barra "caractere de controle", mas não os caracteres invisíveis e de direção de texto (M3, Médio na página pública). Ver O3 | Dev Backend |
| A06 | Design inseguro | Atende com ressalva | Corte na hora cheia, mínimo de 10, minuto (contrato 3.5); 5 pendentes no máximo e `estouro:pendente` (2.5) | A diferença entre horas revela uma execução isolada (M1, Médio). Alguém pode ocupar os 5 lugares ou "reservar" o código de um agente futuro (B1, Baixo). Gancho do plugin não verificado (NV1) | Arquiteto, dono |
| A07 | Falhas de autenticação | Não se aplica | Nenhuma mudança em login, sessão ou segundo fator | Nenhum | |
| A08 | Integridade de software e de dados | Atende com ressalva | Catálogo por PR e aplicação que falha inteira (2.3); chave estrangeira no lugar da lista (2.4) | O catálogo é aplicado à mão no SQL Editor, como as migrations (decisão anterior). Execuções falsas guardadas como pendente passam a contar para o agente de verdade quando ele é cadastrado (B1, Baixo) | Dono, Dev Backend |
| A09 | Registro e alerta | Atende com ressalva | `estouro:pendente` (2.5), alerta de pendente e `atividade_alerta` (4.1, 4.4) | A aplicação do catálogo e a troca de fator não deixam registro no banco: fica só o histórico do Git, sem a hora em que foi aplicado (B4, Baixo) | Dev Backend |
| A10 | Condições excepcionais | Atende com ressalva | Monitor e gestão sem lista de reserva e com erro quando falta `catalogo` (3.8, 4.1); `_catalogo_gravar` falha sem gravar nada (2.3); corrida de dois pendentes prevista (2.5) | Falta definir o que a `receber_aviso` faz se o pendente for descartado durante um início (deve recusar, e não gravar metade). Baixo, coberto em B3 | Dev Backend |

**Veredito do gate: aprovado com ressalvas.** Nenhum Crítico ou Alto. Para aprovar sem ressalvas: O1 a O4 no contrato e os testes da seção 8 do contrato com os acréscimos deste parecer. As ressalvas vão ao backlog pelo Product Owner.

## Achados, por gravidade

### M1 (Médio). A diferença entre duas horas revela duração e resultado de uma execução isolada

**Evidência.** Contrato 3.5: os números são recalculados a cada hora sobre `inicio >= corte − 30 dias`, com situação "como era no corte". ADR 0003, Consequências: "se só uma execução terminar dentro de uma hora, a diferença entre duas horas seguidas é a duração dela".

**Análise (interpretação minha):**

1. **O mínimo de 10 não protege contra isso.** Ele vale para o total dos 30 dias, que passa de 10 logo no começo do uso. A diferença entre duas horas pode ter uma execução só.
2. **O arredondamento ao minuto também não.** A diferença de duas somas arredondadas dá a duração com erro de um minuto. A diferença de `estimativa_seg` é ainda mais precisa, porque é duração × fator, os fatores são públicos (README) e só o total é arredondado: com fator 22, o erro cai para poucos segundos. Ela também mostra que a execução foi concluída (só `ok` entra na estimativa).
3. **O dado mais sensível que vaza é o resultado.** As contagens `ok`, `falhou` e `interrompido` sobem em 1 na hora seguinte, e isso mostra como terminou aquela execução. O papel se descobre pelo cartão aceso (`agora`) ou pelo fator.
4. **A duração já vaza hoje, por outro caminho.** A vitrine atual devolve `agora` por agente em tempo real. Quem chama a vitrine repetidas vezes vê o agente passar de 1 para 0 rodando e calcula a duração com erro de segundos. A frase "sem duração" do comentário da seção 7 da migration `e` e do README (linha 33) já não descrevia o que se pode deduzir. A orientação B4 do LEIAME ("Manter desligada enquanto houver poucas máquinas enviando") já reconhecia esse risco.
5. **Pode ligar a uma pessoa?** A vitrine não tem apelido. Para ligar a execução a alguém, é preciso saber por fora quem usava aquele papel naquela hora. Num time de até 20 pessoas (LEIAME, "Limites"), com a TV na sala, isso é plausível para os colegas, e mais ainda para papéis usados por uma só pessoa. Alguém de fora que só lê a vitrine não liga a execução a ninguém.
6. **Horário de trabalho:** não piora com esta entrega. `agora` e `hoje` já mostram em tempo real quando cada papel roda. A faixa de 30 dias não tem horário, e `ordem_30d` não tem número.
7. **Outros eventos que movem os números dentro da hora** (ADR 0003): a exclusão das execuções de um apelido (`adm_atividade_apagar_apelido`) derruba na hora as somas públicas dos 30 dias. A queda mostra o total de 30 dias **daquela pessoa** (quantidade, situações e duração), justamente o que a função esconde do próprio administrador ("Não devolve a quantidade (seria um total por pessoa)", migration `e`, seção 6). É raro, mas contraria a regra C2 na página pública.

**Base (o que a lei diz, consultado em 18/12/2026 em planalto.gov.br, Lei 13.709/2018):** art. 5º, I: dado pessoal é "informação relacionada a pessoa natural identificada ou identificável"; art. 12, caput: "Os dados anonimizados não serão considerados dados pessoais para os fins desta Lei", com a ressalva de quando a anonimização pode ser revertida com esforços razoáveis; § 1º: "A determinação do que seja razoável deve levar em consideração fatores objetivos". Art. 6º, III (necessidade): "limitação do tratamento ao mínimo necessário para a realização de suas finalidades".
**Interpretação:** para um colega com contexto, reverter a soma de uma hora com uma execução só exige pouco esforço. Logo, a soma pública pode ser dado pessoal nesse caso. A finalidade declarada (LEIAME: "É proibido usar para avaliar desempenho, jornada ou produtividade de pessoas") é justamente o uso que esse vazamento facilita.
**Incerto:** se a ANPD trataria esse caso como dado pessoal. É decisão do encarregado ou da assessoria jurídica.

**Recomendação (para o dono escolher uma; detalhe em O1):**

- **(a) Recomendada: foto que só avança com pelo menos 3 execuções.** Os números públicos de 30 dias e a `ordem_30d` passam a vir de uma foto gravada numa tabela de uma linha. Na hora cheia, a foto só avança se pelo menos 3 execuções tiverem mudado de situação desde a foto anterior (terminaram ou viraram "sem sinal"). Se não houver 3, a foto anterior continua. A foto também neutraliza a exclusão por apelido, a troca de fator e a correção por falha dentro da hora: tudo entra misturado na próxima foto. Custo: uma tabela, uma regra na guarda e na `receber_aviso`, e a TV pode ficar mais de uma hora atrás da gestão em horas paradas (noite, fim de semana).
- **(b) Corte diário** (às 4h, junto com a recarga do monitor): mais simples, mas um dia com uma execução só tem o mesmo problema.
- **(c) Manter como está, com aceite escrito do dono**, registrado com data no ADR 0003, e com a atividade da vitrine desligada enquanto houver poucas máquinas enviando (B4 do LEIAME).

Em qualquer caso, **manter o mínimo de 10 e o arredondamento**: protegem o começo do uso e o total isolado. E corrigir os textos que dizem "sem duração" (README e comentário da nova `_vitrine_atividade`) para dizer o que de fato se publica.

### M2 (Médio). Falta o teste que prova que o código pendente não sai na vitrine

**Evidência.** O contrato tira o pendente de `catalogo`, `agora`, `hoje` e `ordem_30d` (3.2, 3.3, 3.6) e prevê "nenhuma chave além das deste contrato" (8). Isso confere as **chaves**, não os **valores**. Um `jsonb_agg` sem o filtro de situação em `agora` ou `hoje` publicaria o código escolhido por quem tem a chave de envio, que é o risco que fez o dono descartar a opção C (ADR 0001).

**Recomendação (O2):** teste de banco que cria um pendente e um inativo com códigos inconfundíveis (por exemplo `zz-pendente-teste` e `zz-inativo-teste`), deixa cada um com uma execução rodando, uma de hoje e uma dos 30 dias, e confere que `vitrine()::text` **não contém** nenhum dos dois textos, com a atividade ligada e desligada. Os mesmos dados aparecem em `outros` e em `periodo_30d`. Também: `outros` só com as chaves `rodando` e `execucoes`.

Respondendo à pergunta 2: pelo desenho, o código pendente não vaza para a vitrine. Os caminhos possíveis são `agora`, `hoje` e `ordem_30d`, e o teste acima fecha os três. `sem_fator` é só verdadeiro ou falso e não distingue pendente de Cientista de dados. `outros` é uma soma sem código.

### M3 (Médio). `nome` e `apoio` na página pública: falta barrar os caracteres invisíveis e de direção

**Evidência.** Contrato 2.1: "sem quebra de linha nem caractere de controle". Caractere de controle, no sentido usual (`[[:cntrl:]]`), cobre só a categoria Cc do Unicode. Ficam de fora os caracteres de formatação (Cf): os que invertem a direção do texto (U+202A a U+202E, U+2066 a U+2069), os de largura zero (U+200B a U+200F, U+2060, U+FEFF) e os separadores U+2028 e U+2029. Com eles, um nome pode aparecer na TV diferente do que o revisor leu no PR.

**Risco real:** baixo hoje, porque o texto só entra por PR revisado e aplicado pelo dono. `textContent` já impede a execução de código, então não há XSS. Fica Médio porque o texto vai para uma página pública e porque, se um dia existir a tela de cadastro (BL-024), a mesma regra vai valer para texto digitado.

**Recomendação (O3):** na tabela e em `_catalogo_gravar`, recusar Cc, Cf e U+2028/U+2029; medir os limites com `char_length` (caracteres, não bytes); proibir espaço duplo. O código já é ASCII restrito e não precisa disso. Não é preciso barrar `<` e `>`: a escrita como texto resolve, e o teste de tela "nome com sinais de HTML aparece como texto" (contrato 8) já prova isso.

### M4 (Médio). Formato do código: uma regra só, conferida igual nos dois lados

**Evidência.** Contrato 2.2 (expressão e tamanho de 2 a 40) e 8 (casos de teste). A expressão é segura: os grupos começam por `-` e não há retrocesso explosivo. O desenho é bom. O risco está na execução: são cinco lugares (função, `receber_aviso`, coluna, `p_agente`, catálogo) e duas linguagens.

**Recomendação (O4):**

- No banco, **uma função** `time_agentes._codigo_valido(text)` (imutável, sem permissão para os papéis da API), usada na regra da coluna `agentes.codigo`, em `receber_aviso`, em `atividade_execucoes.p_agente` e em `_catalogo_gravar`. O tamanho é conferido **antes** da expressão, com `char_length`.
- Em `validar.ts`, a mesma expressão e o tamanho. O teste que hoje compara a lista de agentes com a do banco passa a comparar o **texto da expressão** com o da migration `f`, para que as duas não se separem.
- Somar aos casos de teste (banco e função): código com quebra de linha no fim (`arquiteto` seguido de `\n`), letras de largura cheia (`ａｒｑ`), letra com acento composto (letra mais acento separado), código só com números e exatamente 2 e 40 caracteres.
- A regra da coluna `contadores.chave` ganha `pendente` (já previsto no contrato 2.5; conferir no teste).

### B1 (Baixo). Abuso dos pendentes com a chave de envio

**Evidência.** ADR 0002, Consequências; contrato 2.5. Quem tem a chave (qualquer pessoa da organização, porque ela vem no plugin) pode:

1. **Ocupar os 5 lugares** com códigos inventados. Um agente novo de verdade passa a ser recusado até alguém descartar os falsos. O efeito é na disponibilidade de um recurso de acompanhamento, não em dados. Há alerta (`estouro:pendente`) e descarte no SQL Editor.
2. **"Reservar" o código de um agente que ainda vai existir** (por exemplo, um nome anunciado). Quando ele for cadastrado, as execuções falsas passam a contar para ele (CA-44), no cartão público, em `ordem_30d` e na estimativa.
3. **Mandar texto no código:** fica preso ao formato (minúsculas, números e hífen, até 40), aparece só para gestores e como texto. Dá para escrever palavras, mas nada que vire HTML.

**Recomendação:** no alerta da gestão, mostrar por pendente o código, a data em que apareceu e a **quantidade** de execuções (sem apelido). No LEIAME, no passo "incluir um agente", conferir o pendente antes de aplicar o catálogo: se o histórico não bater com o lançamento do agente, descartar primeiro. Os limites por apelido, por origem e global continuam sendo a proteção de volume. Não vejo necessidade de travar os 5 lugares por apelido.

### B2 (Baixo). Mudanças do catálogo e de fator movem os números públicos

Trocar um fator recalcula os 30 dias (decisão do dono). A diferença na estimativa pública dividida pela diferença de fator dá a duração `ok` somada daquele **papel** em 30 dias. É dado por papel, não por pessoa, mas é exatamente o que a opção 3c evitou publicar. Com a foto da O1(a), entra misturado na próxima foto. Sem ela, aceitar e registrar.

### B3 (Baixo). Funções internas e corrida no descarte

`_catalogo_gravar` e `_pendente_descartar` só são chamadas pelo papel `postgres` no SQL Editor: devem ser **sem** `security definer` e entrar no `10_portas_fechadas`. Se `_pendente_descartar` rodar durante um início do mesmo código, a chave estrangeira recusa a gravação. A `receber_aviso` deve responder erro, sem gravar metade (uma transação só); a função `ta-aviso` já responde 500 sem detalhe.

### B4 (Baixo). Sem registro de quando o catálogo foi aplicado

O Git diz o que mudou, mas não quando a mudança passou a valer no banco. Sugestão: `_catalogo_gravar` grava numa tabela fechada a data e um resumo (hash) da lista aplicada, e o `conferir_labdame.sql` mostra a última aplicação. Ajuda a explicar um salto na estimativa pública e a conferir se o que está no banco é o que foi aprovado no PR.

## O que muda no contrato antes do backend começar

### Obrigatórias

| # | Onde no contrato | Mudança |
|---|---|---|
| O1 | 3.5, 3.6, 7, 9 e ADR 0003 | O dono escolhe (a) foto que só avança com pelo menos 3 execuções mudando de situação (recomendada), (b) corte diário ou (c) aceite escrito do risco M1. Com (a): descrever a tabela da foto, quem a atualiza (`receber_aviso` e guarda) e o teste "uma execução isolada na hora não muda nenhum número público". Com (a) ou (b), ajustar CA-09 e CA-10 nos requisitos (Product Owner). Em qualquer caso, corrigir "sem duração" no README e no comentário da vitrine |
| O2 | 8, `97_catalogo.sql` | Teste de que o texto do código pendente e do inativo não aparece em nenhum lugar de `vitrine()::text`, com a atividade ligada e desligada; `outros` só com `rodando` e `execucoes` |
| O3 | 2.1 e 2.3 | `nome` e `apoio`: recusar Cc, Cf, U+2028 e U+2029; limites por `char_length`; sem espaço duplo. Teste com um caractere de direção e um de largura zero |
| O4 | 2.2, 5 e 8 | Uma função `_codigo_valido` usada em todos os pontos do banco; tamanho antes da expressão; teste que compara a expressão da `validar.ts` com a da migration; os casos de teste novos de M4 |

### Recomendadas

| # | Mudança |
|---|---|
| R1 | Alerta de pendente com a quantidade de execuções, e passo de conferência no LEIAME antes de cadastrar (B1) |
| R2 | `_catalogo_gravar` e `_pendente_descartar` sem `security definer`; resposta de erro sem gravar metade na corrida com o descarte (B3) |
| R3 | Registro da aplicação do catálogo (data e hash) (B4) |
| R4 | Definir no contrato a origem de "● N rodando fora da tela": calculado na página a partir de `agora` (agentes ativos fora das 10 posições), sem dado novo do servidor. Se o dono quiser contar também `outros.rodando`, entra só como número. Hoje o contrato não fala disso |
| R5 | Confirmar com quem mantém o plugin que o gancho filtra pelo prefixo `time-de-produto:` (NV1). Se mandar outros tipos de agente (por exemplo os nativos do Claude Code, como `general-purpose`, que passam no formato), eles vão ocupar os 5 lugares de pendente e entrar nos totais públicos |
| R6 | Manter a orientação B4 do LEIAME (atividade da vitrine desligada enquanto houver poucas máquinas) e acrescentar o motivo: com poucas pessoas, os números públicos ficam fáceis de ligar a quem rodou |

## Respostas diretas às perguntas da tarefa

1. **Vitrine.** Dá para deduzir a duração de uma execução específica. Hoje isso já é possível por `agora` em tempo real, e com a faixa nova também pela diferença entre horas, que além disso revela o **resultado** da execução. O corte na hora cheia, o mínimo de 10 e o minuto **não bastam** quando só uma execução termina na hora (M1). O horário de trabalho não piora: `agora` e `hoje` já o mostravam. `ordem_30d` não tem número, é uma permutação de todos os ativos e muda só no corte. **Aprovo `ordem_30d`** (risco Baixo: num papel usado por uma pessoa só, a posição indica o volume dela). Catálogo (nome e apoio), `outros` e o total de rodando fora da tela: sem dado pessoal, aprovados com O2 e O3.
2. **Pendente.** Abuso possível (ocupar os lugares, "reservar" um código, texto curto no formato), com efeito na disponibilidade e na integridade dos números, não em dados pessoais (B1). Não vaza para a vitrine pelo desenho; O2 prova.
3. **Textos do catálogo.** Limites bons e escrita como texto garantida. Faltam os caracteres invisíveis e de direção (O3).
4. **Formato do código.** A expressão é correta e segura. Falta uma regra única no banco e um teste que amarre a função ao banco (O4).
5. **LGPD.** Nenhum dado novo é ligado a apelido. O catálogo não tem dado pessoal. O ponto de LGPD é o M1: somas públicas que, numa hora com uma execução só, podem ser ligadas a uma pessoa por quem tem contexto. O código pendente pode, em tese, conter um nome de pessoa digitado por quem manda o aviso. É só para gestores, e o descarte resolve.

## Políticas internas consultadas

Políticas internas não consultadas. O projeto não tem `CLAUDE.md` (nem nesta pasta nem na raiz do repositório) e a tarefa não indicou a empresa nem o caminho das políticas. Contrato com o fornecedor (Supabase): não consultado, pelo mesmo motivo; o LEIAME registra a condição C3/N5 (região e DPA) como pendente de antes da aplicação. Referência de dados financeiros e de crédito: não se aplica (o projeto não trata crédito, conta nem pagamento).

## Divergências com as políticas internas

Nenhuma avaliada, porque as políticas não foram consultadas. Divergência com o próprio repositório: README, linha 33 ("Nada de pessoa, horário de execução ou projeto da execução: a vitrine não devolve") e o comentário da seção 7 da migration `e` ("Sem pessoa, sem projeto, sem horário, sem duração") ficam incorretos com a faixa nova e já eram imprecisos quanto ao que se deduz de `agora` (M1, item 4).

## Inventário de dados pessoais (dados tocados por esta entrega)

O repositório não tem `docs/seguranca/dados-pessoais.md`, e a tarefa pediu para atualizar o inventário só se ele existisse. Fica aqui a parte desta entrega, para quem criar o inventário completo (sugestão: o próximo parecer, em `docs/seguranca/`). A empresa controladora não está indicada no repositório: **a confirmar** com o dono.

| Dado | Titular | Finalidade | Base legal proposta (hipótese, para o encarregado validar) | Onde fica | Quem acessa | Retenção |
|---|---|---|---|---|---|---|
| Catálogo (código, nome do papel, apoio, fator) | nenhum (papéis, não pessoas) | desenhar as telas e calcular a estimativa | não é dado pessoal | `time_agentes.agentes`, arquivo do catálogo no Git | público (sem fator); gestores (com fator) | enquanto o agente existir |
| Código pendente e data em que apareceu | nenhum, salvo se alguém digitar um nome de pessoa no código | avisar que falta cadastrar | não é dado pessoal na regra; se tiver nome, legítimo interesse, com descarte | `agentes` (situação `pendente`) | gestores | até cadastrar ou descartar; a guarda apaga o pendente sem execução |
| Execução (agente, apelido, projeto, situação, início, fim, duração) | quem usa o plugin | gestão do uso da ferramenta (LEIAME) | legítimo interesse (hipótese já usada nas fases anteriores; a confirmar) | `execucoes` | gestores com `ve_atividade`; apelido só com filtro | 90 dias, depois soma mensal sem apelido por 24 meses |
| Somas públicas de 30 dias e `ordem_30d` | indiretamente, quem usa o plugin (M1) | mostrar o volume do time na TV | se reidentificáveis (M1), legítimo interesse com minimização (O1); senão, dado anonimizado | calculado na `vitrine()` | qualquer pessoa, sem login | não guardado (calculado); com a foto da O1(a), uma linha substituída a cada avanço |

## Sugestões (opcionais)

- No texto de transparência do plugin (README do `time-de-produto`), dizer que a TV pública passa a mostrar números de 30 dias do time, sem nomes. Decisão do encarregado.
- No ADR 0003, trocar "Risco que fica" por um link para este parecer e para a escolha do dono na O1.

## Controles que estão bem e não devem ser removidos

- Tabela nova no schema fechado, sem policy e sem permissão; liberação função a função com `_fechar()` e o teste `10_portas_fechadas`.
- Vitrine sem fator, sem código pendente, sem apelido, sem projeto e sem a hora do corte; `catalogo` só com ativos; total do time igual ao tamanho do `catalogo`, sem segundo número.
- Opção C descartada (texto de terceiros na TV) e textos públicos vindos só de arquivo revisado em PR.
- Pendente criado só por `inicio`, nunca por `fim` ou `falha`, depois dos limites de volume, com máximo de 5 e alerta próprio.
- A `ta-aviso` não diz se o código já existe (aceito é aceito): ninguém descobre o catálogo pelas respostas.
- Monitor e gestão sem lista de reserva: com resposta fora do contrato, mostram erro em vez de dado inventado.
- `_catalogo_gravar` atômico, que recusa campo desconhecido e não deixa apagar agente com histórico.
- Estimativa por papel, nunca por apelido; `sem_fator` público só como verdadeiro ou falso.
- CSP e Trusted Types sem mudança e o teste que compara as duas políticas mantido.

## O que não consegui verificar

- **NV1:** se o gancho do plugin filtra por prefixo ou por lista fixa (outro repositório; BL-023). Afeta R5 e a utilidade do pendente.
- O comportamento real das faixas `[a-z]` no Postgres do projeto com o agrupamento (collation) em uso. Os testes de O4 confirmam.
- Painel do Supabase (região, DPA, quem tem acesso à conta) e o contrato do fornecedor.
- Políticas internas (não indicadas).
- O código das telas, que ainda não existe; vale o teste de tela previsto no contrato 8.
