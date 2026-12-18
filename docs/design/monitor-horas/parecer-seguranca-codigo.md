# Parecer de Segurança e LGPD: catálogo de agentes, pendentes e vitrine com 30 dias (revisão do código)

Segurança/LGPD, 18/12/2026. Revisão **do código pronto, antes de produção**. Revisei por leitura e não alterei nenhum código. Também **não rodei os testes**: esta sessão não tem terminal. Para conferir, li o código dos testes e cruzei com o código do produto.

**Escopo lido:** `supabase/migrations/20261215f_time_agentes_catalogo.sql` (inteira); `time_agentes/catalogo_agentes.sql`; `time_agentes/conferir_labdame.sql` (blocos 9 e 10); `supabase/functions/ta-aviso/validar.ts`, o teste de expressão de `validar.test.ts` e o tratamento de `limite` e erro em `index.ts`; `supabase/tests/time_agentes/10_portas_fechadas.sql`, `97_catalogo.sql` e `rodar.sh`; `docs/app.js` (catálogo, faixa do pendente, botão "Copiar", `h()` e `anexar()`); `docs/monitor.js` (`h()`, `normalizar()`, "rodando fora da tela"); `testes-tela/catalogo-gestao.spec.js` e o teste de CSP do `monitor.spec.js`; `README.md` (linha 33); `time_agentes/LEIAME.md` (trechos de recebimento, vitrine, catálogo e foto); contrato v2; ADR 0001 a 0004; meu parecer de desenho (`parecer-seguranca.md`). Para comparar, li também `_fechar()`, `_so_inclusao()`, `_expirar_rodando()` e `_situacao_efetiva()` das migrations `a` e `e`.

**Fora do escopo:** o gancho do plugin (outro repositório), o painel do Supabase e qualquer ambiente real. Também ficou de fora o CSS, salvo o que os testes de tela conferem.

## Resumo

A implementação segue o contrato v2 e cumpre as quatro mudanças obrigatórias (O1(a), O2, O3, O4) e as recomendações R1 a R4. Cada uma tem teste que falha se o controle sair. As portas continuam fechadas: as tabelas novas têm RLS, nenhuma policy e nenhuma permissão. As funções novas não têm permissão para os papéis da API e usam `search_path` vazio. A `vitrine()` continua `stable`, só lê e não avança a foto. O código pendente ou aposentado não sai na vitrine, e dono, versão e ciclo também não. Os testes provam isso pelo texto inteiro de `vitrine()::text`, com a atividade ligada e desligada. As páginas escrevem tudo como texto, e a CSP e os Trusted Types não mudaram.

**Nenhum achado Crítico, Alto ou Médio.** Ficam cinco achados Baixos. O principal é o risco que o Arquiteto anotou no ADR 0003: quem tem a chave de envio pode mandar 2 execuções falsas para isolar a de outra pessoa. Avaliei o risco como Baixo, mas o dono precisa decidir por escrito.

**Veredito: aprovado com ressalvas.** As condições para produção estão na seção própria, logo abaixo da tabela do gate.

## Gate OWASP Top 10

- **Edição:** OWASP Top 10:2025. Consultei https://owasp.org/Top10/ em 18/12/2026: o endereço redireciona para https://top10.owasp.org/, que leva à edição 2025. É a mesma edição da referência do gate.
- **Escopo da entrega:** migration `f` (tabelas `agentes`, `catalogo_aplicacoes`, `vitrine_foto`; funções `_codigo_valido`, `_texto_catalogo_valido`, `_agente_ativo`, `_catalogo_gravar`, `_pendente_descartar`, `_foto_*`, `_vitrine_*`, `_catalogo_gestao`, `_pendentes`; `receber_aviso`, `vitrine`, `atividade_resumo`, `atividade_execucoes` e `meus_projetos` refeitas); o arquivo do catálogo; `validar.ts`; `monitor.js` e `app.js`; os testes.
- **Superfície exposta:**
  - anônimo, pela `vitrine()`;
  - quem tem a chave de envio (qualquer pessoa da organização com o plugin), pela `ta-aviso`, que chama `receber_aviso` com `service_role`;
  - gestores e administradores com login e segundo fator, por `atividade_resumo`, `atividade_execucoes` e `meus_projetos`;
  - o dono, pelo SQL Editor (`_catalogo_gravar`, `_pendente_descartar`).

| Código | Categoria | Situação | Evidência | Achado e gravidade | Responsável |
|---|---|---|---|---|---|
| A01 | Controle de acesso quebrado | Atende | `10_portas_fechadas.sql`, seção "catálogo": as três tabelas novas com `relrowsecurity`, nenhuma policy e nenhuma permissão; as funções internas novas sem `execute` para `anon`, `authenticated` e `service_role`; lista exata de quem executa cada função da janela (nenhuma função nova na API); as internas novas na tabela `_internas`, chamadas por anon, `service_role` e login comum, todas com "erro". `97_catalogo.sql`, D: O2 (`zz-pendente-teste` e `zz-inativo-teste` fora de `vitrine()::text`), governança (dono, versão e ciclo, inclusive as palavras), `catalogo` com exatamente `apoio,codigo,nome`, `outros` com exatamente `execucoes,rodando`; chaves exatas do topo, da `atividade` e do `periodo_30d`. Comando de descarte só para o administrador: é orientação, coberto em A05 | Nenhum | |
| A02 | Configuração de segurança incorreta | Atende | Migration termina com `_fechar()` e repete as liberações uma a uma. Teste "toda função dos dois schemas com search_path fixo e vazio" (vale para as novas). `_catalogo_gravar` e `_pendente_descartar` sem `security definer` (teste R2). CSP e Trusted Types: `monitor.spec.js`, "política de conteúdo igual à da gestão", sem mudança, com `trusted-types 'none'` e nada em linha. `ta-aviso` responde 429 ou 400 só com códigos, e 500 sem detalhe | Nenhum | |
| A03 | Cadeia de suprimentos | Não se aplica | Nenhuma dependência, script, CDN ou endereço novo. `connect-src` igual (mesmo teste de CSP) | Nenhum | |
| A04 | Falhas criptográficas | Não se aplica | Nenhum segredo novo. O botão "Copiar" copia um comando SQL sem segredo. O SHA-256 de `catalogo_aplicacoes` é só resumo de integridade, não protege nada | Nenhum | |
| A05 | Injeção | Atende | SQL dinâmico só com `format('%s', regclass)` e `%I`. Código do agente preso ao formato em quatro pontos do banco (`_codigo_valido` com `collate "C"`) e na `ta-aviso` (mesma expressão; `validar.test.ts` compara o texto das duas). **Comando copiado:** o código entra entre aspas num comando que o administrador cola no SQL Editor (papel `postgres`). O formato não admite aspa, ponto e vírgula, espaço nem `--`, e há duas barreiras: a regra da coluna `agentes.codigo` no banco e `codigoValido()` antes de montar o comando (`app.js`, `faixaPendentes`, `botaoCopiar`). Teste de tela: código `<b>Bad</b> code` aparece como texto, sem botão e com o comando com `'código'`. Páginas: `h()` e `anexar()` só usam `createTextNode`/`append` de texto e `setAttribute`; nenhum `innerHTML` em `app.js` nem em `monitor.js` (busca no código). O3: `_texto_catalogo_valido` recusa as faixas do contrato 2.1, com teste (U+202E, U+2066, U+200B, U+FEFF, U+00AD, U+2028, U+0085, acima de U+FFFF) | Nenhum. Sugestão opcional S1 (espaços Unicode) | |
| A06 | Design inseguro | Atende com ressalva | Foto O1(a) testada: 1 e 2 execuções não mudam nada, a terceira avança, acúmulo entre horas, "sem sinal" conta, mesma hora não muda, exclusão por apelido, troca de fator e catálogo não mudam a TV. Mínimo de 10 pelo `ok`, arredondamento. Limite de 5 pendentes com trava de transação (`pg_advisory_xact_lock`) | Execuções falsas para completar as 3 (B1, Baixo, decisão do dono). Contadores somam na recusa do sexto pendente (B2, Baixo, documentação) | Dono; Dev Backend |
| A07 | Falhas de autenticação | Não se aplica | Nenhuma mudança em login, sessão, segundo fator ou chave de envio | Nenhum | |
| A08 | Integridade de software e de dados | Atende com ressalva | `_catalogo_gravar` falha inteira (teste "falhas não gravam nada"); `catalogo_aplicacoes` só aceita inclusão, nem o dono altera (gatilhos `so_inclusao` e `sem_truncate`, com teste); o resumo da lista confere o arquivo aplicado com o do PR (teste A, "3/1"); chave estrangeira no lugar da lista; `conferir_labdame.sql` blocos 9 e 10 só leem | O catálogo e a migration continuam aplicados à mão (decisão anterior). A revisão do PR é o único controle de "dono é área" (B4, Baixo) | Dono |
| A09 | Registro e alerta | Atende com ressalva | `estouro:pendente` vira alerta `pendente` na gestão (teste "alertas.limite traz o tipo pendente", sem o código recusado). `catalogo_aplicacoes` registra cada aplicação (R3). `atividade_alerta` acende com pendente | `_pendente_descartar` apaga execuções sem deixar registro no banco (B3, Baixo) | Dev Backend |
| A10 | Condições excepcionais | Atende com ressalva | Monitor e gestão tratam a falta de `catalogo` como erro, sem lista de reserva (testes de tela). `_foto_avancar` usa `skip locked` e confere uma vez por hora. A guarda só engole `foreign_key_violation` ao apagar pendentes. O descarte no meio de um início desfaz o aviso inteiro (FK) e a `ta-aviso` responde 500 sem detalhe | O LEIAME (linha 313) diz "testado com duas sessões", mas não há teste automatizado da corrida, e não consegui ver a evidência (B5, Baixo) | QA |

**Veredito do gate: aprovado com ressalvas.** Nenhum Crítico nem Alto. As ressalvas B1 a B5 e as sugestões vão ao backlog pelo Product Owner, salvo B1, que é condição (abaixo).

## Condições para produção

1. **Testes verdes no PR** (QA), porque eu não rodei nada: banco (`rodar.sh`, com `05_foto_catalogo.sql` e `97_catalogo.sql`), `node --test` da `ta-aviso` e Playwright (`catalogo-gestao.spec.js`, `monitor.spec.js`, `atividade.spec.js`). Também confirmar que `supabase/tests/time_agentes/05_foto_catalogo.sql` vai no PR: o `rodar.sh` o usa, e ele não aparecia na lista de arquivos novos do `git status` que recebi.
2. **Decisão escrita do dono sobre o B1**, com data, no ADR 0003 (no lugar de "o dono ainda não se pronunciou"). Pode ser (a) aceitar o risco ou (b) manter a atividade da vitrine desligada até haver máquinas suficientes. A recomendação é a (b), seguida da (a) quando a vitrine for ligada.
3. **Ordem de publicação do contrato 6.3**: rodar o bloco 9 da conferência antes da migration (9a precisa dar 0 linhas), aplicar a migration `f` e o arquivo do catálogo, publicar a `ta-aviso` e só então publicar as páginas.
4. Pendências que já existiam e esta entrega não resolve: região e DPA do Supabase (C3/N5 do LEIAME) e o inventário de dados pessoais em `docs/seguranca/` (ver "Inventário").

## Conferência das mudanças pedidas no parecer de desenho

| # | Pedido | Implementado? | Evidência |
|---|---|---|---|
| O1(a) | Foto que só avança com 3 ou mais mudanças; `vitrine()` não avança | Sim | Migration, seção 3 (`vitrine_foto`, `_foto_avancar`, `_foto_periodo`, `_foto_ordem`); chamada em `receber_aviso`, `_limpar` e no fim da migration. Teste G inteiro, inclusive "chamar vitrine() não avança a foto" e "receber_aviso" e "_limpar" avançam. README linha 33 e comentário da seção 7 corrigidos ("sem duração" saiu) |
| O2 | Código pendente e aposentado fora de `vitrine()::text`, ligada e desligada; `outros` só com duas chaves | Sim | `97_catalogo.sql`, D; também "desativado depois da foto some de `ordem_30d` na leitura seguinte" |
| O3 | Sem Cc, Cf, U+2028/2029; `char_length`; sem espaço duplo | Sim | `_texto_catalogo_valido`, usado na tabela e em `_catalogo_gravar` (para nome, apoio e dono); testes C e "insert direto" |
| O4 | Uma função `_codigo_valido`; tamanho antes da expressão; teste que amarra `validar.ts` ao banco | Sim | Usada na coluna, em `receber_aviso`, em `p_agente` e em `_catalogo_gravar`. `validar.test.ts` compara expressão e tamanho com a migration. Casos novos (quebra de linha no fim, largura cheia, acento separado, só números, 2 e 40) no banco e no recebimento. `collate "C"` resolve a dúvida do agrupamento que deixei em aberto no desenho |
| R1 | Quantidade de execuções por pendente; passo de conferência no LEIAME | Sim | `_pendentes()` (detalhe mais total mensal, sem apelido); LEIAME, "incluir um agente", passo 1; conferência 10c |
| R2 | Sem `security definer`; descarte durante início não grava metade | Sim | Teste R2; `_pendente_descartar` trava a linha (`for update`) e a FK recusa o início concorrente. Ver B5 sobre a prova |
| R3 | Registro da aplicação (data e hash) | Sim | `catalogo_aplicacoes` só inclusão; conferência 10a |
| R4 | "Rodando fora da tela" calculado na página, sem `outros` | Sim | `monitor.js`, linha 373: conta só agentes do `catalogo` com `agora > 0` fora das posições |

Outros pontos que a tarefa pediu:

- **`vitrine()`**: `stable` (teste), `security definer` como antes, com permissão só para `anon` e `authenticated`. Lê a foto e não chama `_limpar` nem `_foto_avancar`.
- **Funções internas `security definer`** (`_foto_avancar`, `_foto_periodo`, `_foto_ordem`, `_vitrine_*`, `_catalogo_gestao`, `_pendentes`): seguem o padrão das internas da migration `e`. Estão fechadas para a API e são chamadas só por funções do dono. **Não devem nunca ser liberadas**: `_foto_avancar(p_agora)` e `_foto_periodo(p_corte)` aceitam uma hora qualquer, e quem pudesse chamá-las conseguiria calcular as somas em qualquer hora (o ataque M1 de volta) ou travar a foto com uma hora no futuro. O `10_portas_fechadas` já pega isso.
- **Botão "Copiar" e comando só para o administrador:** o arquivo e o comando aparecem só com `S.admin`, que vem de `meus_projetos().admin_painel`. Os testes de tela mostram que o gestor não vê caminho, comando nem botão. Como o contrato diz, isso é **orientação, não controle de acesso**: o caminho e o comando estão no repositório, e o comando só funciona no SQL Editor. O controle real é que `_pendente_descartar` está fechada para a API (teste). O único risco do botão seria levar texto de terceiros para dentro de um comando de superusuário, e o formato do código impede isso (A05). A cópia usa `navigator.clipboard.writeText` só no clique, sem ler a área de transferência. Se falhar, o comando fica selecionado na tela. Isso está correto.

## Achados, por gravidade

### B1 (Baixo). Duas execuções falsas completam as 3 e isolam a execução de outra pessoa

**Evidência.** ADR 0003, Consequências, "Risco que fica". Na `_foto_avancar`, o avanço conta qualquer execução terminada ou que virou "sem sinal" no intervalo, sem olhar quem mandou. Na `receber_aviso`, quem tem a chave escolhe o código (qualquer um no formato), o apelido (texto livre no formato), a sessão e o momento do `fim`.

**Como funciona (só o necessário para decidir).** Alguém com a chave vê na TV, pelo `agora`, que um papel está rodando. Na mesma hora, manda 2 execuções curtas com resultado conhecido. Na hora cheia seguinte, a foto avança. A diferença entre as duas fotos, menos o que a própria pessoa mandou, dá a duração (com erro de cerca de 1 minuto) e o **resultado** da execução da outra pessoa.

**Avaliação (interpretação minha):**

- **O que vaza de novo é o resultado.** A duração já se deduz hoje por quem lê `agora` várias vezes (parecer de desenho, M1 item 4; README linha 33).
- **Exige muito:** a chave, intenção, estar na hora certa, saber por fora quem usava aquele papel e que nenhuma outra execução termine na mesma hora. Também ajuda que a foto inclua as execuções que saem da janela de 30 dias, que o atacante não controla. Essa ajuda é irregular e some nos dias de pouco uso.
- **Deixa rastro:** as execuções falsas ficam em `execucoes` por 90 dias, com apelido, e aparecem para os gestores. O apelido pode ser inventado, então o rastro não prova autoria (aviso C6 da tela).
- **Não tem correção barata.** Qualquer limite de k mudanças cai com k − 1 execuções falsas. Contar apelidos diferentes não adianta, porque o apelido é escolhido por quem manda. Contar origens diferentes quebraria o uso normal, porque num escritório todas as máquinas saem pelo mesmo endereço. Só ruído aleatório (privacidade diferencial) ou janela muito mais longa resolveriam. Seria desproporcional para um time de até 20 pessoas.

**Recomendação (dono):** registrar a decisão no ADR 0003 com data, como condição para produção. Recomendo manter a atividade da vitrine desligada enquanto houver poucas máquinas enviando, o que já está no LEIAME, linha 271. Quando a vitrine for ligada, aceitar o risco residual por escrito. Não recomendo mudança no código.

### B2 (Baixo). Os contadores de volume somam antes da recusa do sexto pendente; os textos dizem "nada gravado"

**Evidência.** `receber_aviso`: os contadores `apelido:`, `origem:` e `global` são incrementados (linhas 514 a 540 da migration) antes do bloco do pendente (linhas 542 a 557). A recusa do sexto código devolve `limite` sem desfazer esses incrementos. O contador `diario` não soma, porque só soma depois de gravar a execução. O contrato 2.5 já mandava conferir o pendente "depois dos limites", mas ele, o LEIAME (linha 132) e o CA-68 dizem "nada gravado".

**Avaliação.** É o comportamento mais seguro: quem martela códigos novos gasta a própria cota por apelido e por origem, e o limite global segura o resto. Não abre acesso nem expõe dado. O efeito colateral é o mesmo de qualquer volume alto que a pessoa já podia mandar com códigos válidos.

**Recomendação (Dev Backend, com o Product Owner no CA-68):** manter o código e corrigir os textos para "nada é gravado em execuções nem no catálogo; a tentativa conta nos limites de volume". Se o QA quiser, acrescentar um teste que prove que a cota por apelido é consumida.

### B3 (Baixo). O descarte de um pendente não deixa registro no banco

**Evidência.** `_pendente_descartar` apaga `execucoes`, `execucoes_mensal` e a linha do pendente, e devolve só `true`. A aplicação do catálogo ganhou registro (R3), mas o descarte não.

**Recomendação (Dev Backend, backlog):** gravar numa tabela só de inclusão a data, o código e a quantidade apagada, sem pessoa, e mostrar a última linha no `conferir_labdame.sql`. Isso ajuda a explicar uma queda nos números e a conferir que nenhum descarte apagou o que não devia. Não impede a produção, porque só o dono roda o descarte, no SQL Editor.

### B4 (Baixo). "Dono é área, não pessoa" depende só da revisão do PR

**Evidência.** Contrato 2.1; comentário no topo de `catalogo_agentes.sql` (linhas 10 e 11); LEIAME, linha 287. O banco não distingue área de nome de pessoa, e o repositório não tem `CODEOWNERS` nem modelo de PR.

**Recomendação (dono e Product Owner, backlog):** incluir no modelo de PR, ou numa lista de revisão, a pergunta "o campo dono é uma área?" e exigir a revisão do dono do painel em mudanças desse arquivo. Se um nome de pessoa entrar por engano, não basta corrigir o arquivo: o nome fica no histórico do Git e precisa de avaliação do encarregado (ver LGPD). Hoje os dez agentes estão com `dono` vazio, então o risco é futuro.

### B5 (Baixo). A corrida "descarte durante um início" está documentada como testada, sem teste automatizado

**Evidência.** LEIAME, linha 313: "(testado com duas sessões)". O `97_catalogo.sql` prova só a chave estrangeira em sequência ("execução de código que não está na tabela é recusada"). Não achei roteiro nem resultado da prova com duas sessões para esta migration. O único roteiro de duas sessões que achei é de outra revisão (`80_qa_revisao_c.sql`, linha 15).

**Análise do código:** o desenho está correto. `_pendente_descartar` trava a linha. O início concorrente espera na verificação da chave estrangeira e falha depois do `delete`. A transação inteira da `receber_aviso` é desfeita, inclusive os contadores e a foto.

**Recomendação (QA):** anexar ao PR o roteiro e o resultado da prova com duas sessões, ou tirar "testado" do LEIAME.

## Políticas internas consultadas

Políticas internas não consultadas. O projeto não tem `CLAUDE.md` nesta pasta, e a tarefa indicou a empresa (Realbem, como controladora) mas não o caminho das políticas. Contrato com o fornecedor (Supabase): não consultado, pelo mesmo motivo. O LEIAME mantém a condição C3/N5 (região e DPA) pendente. Referência de dados financeiros e de crédito: não se aplica, porque o projeto não trata crédito, conta nem pagamento.

## Divergências com as políticas internas

Nenhuma avaliada, porque as políticas não foram consultadas. Achei duas divergências dentro do próprio repositório, ambas Baixas:

- "nada gravado" na recusa do sexto pendente (B2);
- "testado com duas sessões" sem evidência (B5).

A divergência que apontei no desenho, "sem duração" no README e no comentário da vitrine, foi corrigida.

## LGPD

**O que a lei diz** (Lei 13.709/2018, consultada em planalto.gov.br em 18/12/2026):

- art. 5º, VI: "controlador: pessoa natural ou jurídica, de direito público ou privado, a quem competem as decisões referentes" ao tratamento;
- art. 12, caput: "Os dados anonimizados não serão considerados dados pessoais para os fins desta Lei, salvo quando o processo" de anonimização puder ser revertido;
- art. 12, § 1º: "A determinação do que seja razoável deve levar em consideração fatores objetivos, tais como custo e tempo necessários";
- art. 6º, III: "necessidade: limitação do tratamento ao mínimo necessário para a realização de suas finalidades".

**Interpretação:**

- **Controladora:** Realbem, conforme a tarefa. O painel não envolve outra empresa nesta entrega.
- **A foto reduz o risco do M1.** Para reverter a soma pública agora é preciso mandar execuções falsas na hora certa (B1), e não só observar. Pelos "fatores objetivos" do § 1º, isso aumenta o custo de reidentificar. Não elimina o risco, por isso continua valendo a orientação de manter a atividade desligada com poucas máquinas.
- **O catálogo não tem dado pessoal enquanto `dono` for área.** Se entrar o nome de uma pessoa, ele vira dado pessoal de empregado guardado no Git, com descarte difícil (B4).
- **O código pendente**, escolhido por quem tem a chave, pode em tese conter um nome. Ele só aparece para gestores, e o descarte resolve. Também pode ir para `acessos`, como filtro `agente` de `atividade_execucoes` (até 40 caracteres, 180 dias), como já acontecia com os códigos da lista. Risco desprezível.
- **Necessidade:** a vitrine não ganhou nenhum campo além do contrato, e o teste de chaves exatas prova isso. `dono`, `versao` e `ciclo` vão só para gestores e a tela não os mostra, também com teste. Atende à minimização.

**Incerto:** se a ANPD trataria as somas públicas como dado anonimizado. A decisão é do encarregado ou da assessoria jurídica.

### Inventário de dados pessoais (dados tocados por esta entrega, recorte atualizado)

O repositório ainda não tem `docs/seguranca/dados-pessoais.md`. Por isso o recorte fica aqui. **Pendência:** criar o inventário completo na próxima revisão ou por pedido do dono. **Controladora:** Realbem, informada pelo dono nesta entrega. A base legal é hipótese para o encarregado validar.

| Dado | Titular | Empresa controladora | Finalidade | Base legal proposta (hipótese) | Onde fica | Quem acessa | Retenção |
|---|---|---|---|---|---|---|---|
| Catálogo: código, nome do papel, apoio, fator, ciclo, versão | nenhum (papéis, não pessoas) | Realbem | desenhar as telas, calcular a estimativa, governança dos agentes | não é dado pessoal | `time_agentes.agentes`; `catalogo_agentes.sql` e histórico do Git | público: código, nome e apoio dos ativos; gestores: tudo; dono: SQL Editor | enquanto o agente existir; aposentado fica |
| `dono` do agente | nenhum, se for área (regra); empregado, se alguém puser um nome por engano | Realbem | governança: área responsável | não é dado pessoal na regra; se tiver nome, corrigir e avaliar com o encarregado | `agentes.dono`; arquivo e histórico do Git | gestores e administradores (resposta da gestão, sem tela); quem lê o repositório | enquanto o agente existir; no Git, indefinida |
| Registro de aplicação do catálogo (data, quantidade, SHA-256) | nenhum | Realbem | conferir o que foi aplicado | não é dado pessoal | `catalogo_aplicacoes` (só inclusão) | dono (SQL Editor) | indefinida (volume desprezível) |
| Código pendente e data em que apareceu | nenhum, salvo se alguém digitar um nome no código | Realbem | avisar que falta cadastrar | não é dado pessoal na regra; se tiver nome, legítimo interesse, com descarte | `agentes` (situação `pendente`) | gestores; dono | até cadastrar ou descartar; a guarda apaga o pendente sem execução |
| Execução (agente, apelido, projeto, situação, início, fim, duração) | quem usa o plugin | Realbem | gestão do uso da ferramenta | legítimo interesse (hipótese das fases anteriores) | `execucoes` | gestores com `ve_atividade`; apelido só com filtro | 90 dias, depois soma mensal sem apelido por 24 meses; descarte de pendente apaga |
| Contadores por apelido e por origem (HMAC com sal) | quem usa o plugin (pseudonimizado) | Realbem | limites de volume; agora também contam as tentativas recusadas de pendente (B2) | legítimo interesse (segurança do recebimento) | `contadores` | ninguém pela API; dono | 2 dias; estouros 7 dias |
| Foto: somas de 30 dias e ordem de códigos | indiretamente quem usa o plugin (B1) | Realbem | mostrar o volume do time na TV | dado anonimizado, se o B1 for aceito como risco residual; senão, legítimo interesse com minimização | `vitrine_foto` (uma linha, substituída) | público (`periodo_30d` e a ordem filtrada, com a atividade ligada); dono (a ordem completa) | até o próximo avanço; sem histórico |

## Sugestões (opcionais)

Não entram no gate nem no backlog. Ficam para o encarregado ou o dono decidirem.

- **S1.** `_texto_catalogo_valido` tira das pontas e do espaço duplo só o espaço comum (U+0020). Os espaços Unicode, como U+00A0, U+2000 a U+200A, U+202F e U+3000, passam, inclusive nas pontas e repetidos. Na tela aparecem como espaço, então não enganam o revisor. Recusá-los fecharia a regra por completo.
- **S2.** `monitor.js` (linha 34) e `app.js` (linha 1124) têm cópias da expressão do código que nenhum teste amarra ao banco. Na página elas são só filtro, porque quem decide é o banco, mas um teste igual ao de `validar.test.ts` evitaria que as três cópias se separem.
- **S3.** O texto de transparência do plugin pode dizer que a TV mostra números de 30 dias do time, sem nomes, e que a controladora é a Realbem. Decisão do encarregado.

## Controles que estão bem e não devem ser removidos

- `_fechar()` no fim da migration, com as liberações repetidas uma a uma, e o `10_portas_fechadas` com a lista exata das funções da janela e das internas novas.
- `search_path = ''` em toda função, inclusive nas novas (teste geral).
- `vitrine()` `stable`, sem chamar `_limpar` nem `_foto_avancar` (teste de que a linha da foto não muda).
- A ordem completa só na tabela fechada e filtrada na leitura pelo catálogo **atual**. Um agente desativado depois da foto some na hora.
- `_codigo_valido` com `collate "C"` e tamanho antes da expressão, usada em todos os pontos, e o teste que amarra `validar.ts` ao banco.
- Comando de descarte montado só com código que passou no formato, nas duas pontas (banco e página).
- `catalogo_aplicacoes` só de inclusão, com gatilho que barra também `truncate`.
- Trava de transação no caminho raro do pendente, com dupla conferência antes e depois da trava.
- Gestão e monitor sem lista de reserva: resposta fora do contrato vira erro, não dado inventado.
- `dono`, `versao` e `ciclo` fora da vitrine e fora da tela, com teste no banco (texto inteiro) e na página (HTML inteiro, inclusive atributos).
- A resposta da `ta-aviso` não diz se o código existe no catálogo: aceito é aceito.

## O que não consegui verificar

- **A execução dos testes:** não rodei nenhum (sem terminal). Conferi por leitura que os testes cobrem o que afirmam. A prova de que passam fica com o QA (condição 1).
- Se `05_foto_catalogo.sql` está no PR (condição 1).
- A prova com duas sessões citada no LEIAME (B5).
- O gancho do plugin: se filtra pelo prefixo `time-de-produto:` (NV1 e R5 do parecer de desenho). Continua em aberto. Se ele mandar agentes nativos, como `general-purpose`, eles ocupam os 5 lugares de pendente: o teste F mostra que `general-purpose` é aceito como pendente.
- Painel do Supabase (região, DPA, quem acessa a conta), o contrato do fornecedor e as políticas internas da Realbem (caminho não indicado).
- O texto final "após 10 concluídas", que ainda depende do dono (contrato 3.5). Não afeta a segurança.
