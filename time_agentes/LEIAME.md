# Time de agentes: backlog central (fase 1) e atividade dos agentes (fase 2)

Terceiro sistema no projeto Supabase `labdame`, ao lado do Lab Dame (`public`) e do My Notes (`mynotes`). Não muda nenhuma tabela, função ou policy deles. Desenho: `painel-automatico-v2.md`, o parecer de Segurança da v2 (condições N1 a N7) e o parecer do gate OWASP da fase 1, no repositório do plugin `agentes-realbem` (antigo `time-de-produto`; renomeado na versão 2.0.0, em 18/12/2026).

## Onde o código mora

No repositório `projetos-realbem/time-de-agentes-gestao` (público; `main` protegida, mudança só por PR), não no repositório do Lab Dame. Nada aqui é segredo: a segurança está no banco. Estrutura:

```
supabase/migrations/20261215a_time_agentes_estrutura.sql
supabase/migrations/20261215b_time_agentes_funcoes.sql
supabase/migrations/20261215c_time_agentes_contrato_tela.sql
supabase/migrations/20261215d_time_agentes_numeros.sql
supabase/migrations/20261215e_time_agentes_atividade.sql
supabase/migrations/20261215f_time_agentes_catalogo.sql
supabase/migrations/20261215g_time_agentes_familia.sql
supabase/functions/ta-backlog/          (função e testes)
supabase/functions/ta-aviso/            (função e testes, fase 2)
supabase/config.toml                    (só os blocos [functions.ta-backlog] e [functions.ta-aviso])
supabase/tests/time_agentes/            (testes de banco)
time_agentes/                           (leitor, workflow de exemplo, conferência, catálogo de agentes, este LEIAME)
```

O `supabase/tests/time_agentes/` usa a cópia do esquema do Lab Dame em `referencia/labdame-schema.sql` (o teste confirma que nada do Lab Dame muda). Quando o esquema do Lab Dame mudar, atualizar a cópia ou apontar `LABDAME_SCHEMA` para o arquivo do repositório dele.

Cada repositório de projeto recebe só **uma cópia do leitor** em `.github/time-agentes/ler_backlog.py` e o workflow. O workflow confere o leitor pelo SHA-256 declarado nele; ao atualizar o leitor aqui, publicar o novo resumo (`shasum -a 256 time_agentes/leitor/ler_backlog.py`) e atualizar a cópia e o resumo em cada projeto, por PR.

## Peças

| Peça | Arquivo |
|---|---|
| Estrutura (schemas `time_agentes` fechado e `time_agentes_api` janela; tabelas; regras puras; registros só de inclusão; retenção) | `supabase/migrations/20261215a_time_agentes_estrutura.sql` |
| Funções (porta da gestão com N1, gestão, administração, vitrine, recebimento) e liberações uma a uma | `supabase/migrations/20261215b_time_agentes_funcoes.sql` |
| Contrato da tela da gestão: `adm_projetos()`, caminho do arquivo em `backlog()`, alerta de autenticador (B10) em `meus_projetos()`, ativação sem limite de 15 minutos, `adm_membro_resetar_autenticador()` (celular perdido) | `supabase/migrations/20261215c_time_agentes_contrato_tela.sql` |
| Números da visão geral: `numeros` em cada projeto de `meus_projetos()` | `supabase/migrations/20261215d_time_agentes_numeros.sql` |
| Atividade dos agentes (fase 2): execuções, guarda de 90 dias, limites, consultas da aba Atividade, pastas dos projetos, vitrine | `supabase/migrations/20261215e_time_agentes_atividade.sql` |
| Catálogo de agentes (com dono, versão e ciclo de vida), agente pendente, estimativa no banco, foto dos números públicos de 30 dias | `supabase/migrations/20261215f_time_agentes_catalogo.sql` |
| Família (tipo de entrega) de cada agente no catálogo: coluna `familia`, regra "fator e família juntos", trava "um fator por família" ao aplicar o arquivo, `familia` no catálogo da gestão | `supabase/migrations/20261215g_time_agentes_familia.sql` |
| Lista dos agentes (fonte única; mudança só por PR; o dono aplica no SQL Editor) | `time_agentes/catalogo_agentes.sql` |
| Função de recebimento (confere o token OIDC do GitHub; sem dependência externa) | `supabase/functions/ta-backlog/` |
| Função de recebimento dos avisos de atividade (chave de envio; origem e apelido do contador embaralhados; modo de conferência da origem) | `supabase/functions/ta-aviso/` |
| Gancho do plugin que manda os avisos (ligado por padrão desde a 1.5.0) | repositório do plugin `agentes-realbem`, desde a 1.5.0: `hooks/hooks.json`, `scripts/painel-aviso.mjs`, `tests/` |
| Leitor do `docs/backlog.md` (roda na automação do GitHub) | `time_agentes/leitor/ler_backlog.py` |
| Workflow de exemplo para um repositório de projeto (não instalado) | `time_agentes/workflow-exemplo/sincronizar-backlog.yml` |
| Conferência só de leitura no projeto, antes de aplicar (bloco 8 antes da migration `e`; bloco 9 antes da `f`; bloco 10 depois da `f` e de cada aplicação do catálogo; bloco 11 antes da `g`) | `time_agentes/conferir_labdame.sql` |
| Testes de banco (Docker local) | `supabase/tests/time_agentes/` |

## Regras que valem nos dois lados (leitor e banco)

- **Item de segurança:** grupo de segurança/LGPD/riscos a vigiar, ou palavra da lista em qualquer campo de texto (título, detalhe, origem, situação, motivo da prioridade, depende de, referência, prazo, concluído em). Na dúvida, é segurança. Mudar a lista nos dois arquivos (`PALAVRAS_SEG` no leitor e `time_agentes._tem_palavra_seg` no banco).
- **Quem não lê segurança** não vê nada que permita contar itens de segurança: o diário mostra só os números dos itens normais, o motivo "repositório público com item de segurança" aparece como `conteudo_recusado`, o alerta de itens sumidos considera só os normais e a vitrine não mostra o identificador do item.
- **E-mail em texto:** só os domínios reservados da RFC 2606 (`example.com/.net/.org`, `.example`, `.test`, `.invalid`, `.localhost`). Qualquer outro recusa o arquivo inteiro.
- **Quem decide:** `TA_DONO_DO_BACKLOG` é obrigatório; o nome (com o sobrenome) vira "usuário".

## Retenção (decidida em 15/12/2026)

Diário de sincronizações e histórico do backlog: 12 meses. Registro de acessos: 180 dias. Tokens usados (`jti`): apagados depois de vencer. A limpeza roda sozinha a cada recebimento (`time_agentes._limpar`); o gatilho de "só inclusão" só deixa apagar o que passou do prazo. Recusas de quem não é membro somam numa linha por login a cada 10 minutos.

Atividade dos agentes (fase 2): detalhe de cada execução 90 dias; total por mês e agente (sem apelido nem projeto) 24 meses; contadores de limite 2 dias (os de estouro, sem apelido nem origem, 7 dias); estado do envio (primeiro e último aviso, sem pessoa) sem prazo, uma linha só. Ver "Guarda e estado do envio".

## Rodar os testes (só local)

```bash
# banco: container postgres:16 local; cria e apaga só bancos cujo nome começa com labdame_ta
# (aplica as migrations e, depois, time_agentes/catalogo_agentes.sql, como o dono faz)
TA_PG_CONTAINER=<nome do container> bash supabase/tests/time_agentes/rodar.sh
# leitor
python3 -m unittest discover -s time_agentes/leitor -v
# função (Node 23.6 ou mais novo; o index.ts roda com Deno simulado)
node --test supabase/functions/ta-backlog/
node --test supabase/functions/ta-aviso/
# gancho do plugin (na raiz do repositório do plugin; nenhuma conexão real)
node --test tests/
```

`TA_SABOTAGEM=arquivo.sql` aplica um SQL depois das migrations, para provar que os testes falham quando uma regra é aberta.

## Contrato da tela da gestão (migration `c`)

Só funções; nenhuma tabela nem dado muda ao aplicar, e ela pode ser aplicada por cima de `a` e `b` (ou reaplicada). Antes, rodar o bloco 3b de `time_agentes/conferir_labdame.sql`.

- `adm_projetos()`: só administrador do painel. Devolve `{"projetos": [...]}` com `id`, `nome`, `repositorio_nome`, `repositorio_id`, `repositorio_dono_id`, `ramo`, `caminho`, `ativo` e `vitrine_publica` de todos os projetos, inclusive os inativos. É o que a tela usa para preencher `adm_projeto_salvar` sem redigitar. Grava uma linha em `acessos` (visão `adm_projetos`), como as outras.
- `backlog()`: `projeto.caminho` traz o caminho do arquivo do backlog no repositório (para o estado "sem cópia").
- `meus_projetos()`: para administrador do painel, a chave `alerta_autenticador` com `recusas_7_dias` (recusas `negado_fator` nos últimos 7 dias), `ultima_recusa_em` (a mais recente delas, ou nulo) `membros_suspensos` (membros hoje suspensos por autenticador, de qualquer data), `ativacoes_7_dias` e `resets_autenticador_7_dias` (ativações e "apagar autenticador" aceitos nos últimos 7 dias, para que o outro administrador veja na entrada; gate da página, M1). Só números e data: quem é aparece em `adm_membros()` e `adm_acessos()`, que a tela chama só se o administrador abrir. Para os demais membros a chave não vem. Não grava linha extra em `acessos`.
- `adm_membro_ativar(p_user)`: **sem o limite de 15 minutos** (decisão do dono do painel em 15/12/2026: o autenticador basta; o limite vinha do gate OWASP, B5). Continua: só administrador do painel, nunca a si mesmo, só membro, exatamente um autenticador TOTP verificado, que fica guardado. A resposta traz `autenticador` (o nome) e `cadastrado_em`, para o administrador conferir com a pessoa.
  - **Prova de presença (gate da página, M1, 15/12/2026):** só ativa se a **própria pessoa** tentou entrar no painel nos últimos 30 minutos, depois da última suspensão dela: linha dela em `acessos` com `negado_inativo`. A tela gera essa linha quando a pessoa entra com senha e código e vê "ainda não ativado" (`meus_projetos()`). A porta só grava `negado_inativo` com sessão `aal2` viva; token de sessão já encerrada fica como `negado_aal` e não serve. Sem a prova, a resposta é `{"erro": "pessoa_nao_entrou_no_painel"}` (registrada como `negado_parametro`). Motivo: sem a janela de 15 minutos, incluir + ativar + "apagar autenticador" atingia qualquer login do Lab Dame ou do My Notes com autenticador, mesmo que a pessoa nunca tivesse usado o painel. A idade do autenticador continua livre. Fluxo: incluir; a pessoa entra no painel e cadastra o autenticador; o administrador clica "Ativar agora" em até 30 minutos (se passar, a pessoa entra de novo).
- `adm_membro_resetar_autenticador(p_user)` (celular perdido): só administrador do painel, nunca a si mesmo (`nao_permitido`), só **membro do painel já ativado alguma vez** (`ativado_em` preenchido). Login que não é membro responde `nao_e_membro`; quem só foi incluído e nunca ativado responde `membro_nunca_ativado` (sem isso, incluir + resetar apagaria o autenticador de qualquer login do projeto). Nos dois casos nada é tocado. Suspende o membro (`motivo_suspensao` = `manual`, sem fator guardado), apaga **todos** os autenticadores do login em `auth.mfa_factors` (também os não verificados), os refresh tokens e as sessões. Responde `{"ok": true, "autenticadores_apagados": n, "sessoes_encerradas": n}` e fica registrado em `acessos` (visão `adm_membro_resetar_autenticador`, alvo nos filtros). Depois, a pessoa cadastra o autenticador novo e um administrador a ativa de novo.
  - **Efeito fora do painel:** o login é do projeto inteiro. O reset derruba as sessões desse login **também no Lab Dame e no My Notes** (ele terá de entrar de novo) e, se a pessoa usar segundo fator lá, ela terá de cadastrar o autenticador de novo. Os tokens de acesso já emitidos continuam valendo até vencer (no painel não: a porta confere a sessão no banco e o membro fica suspenso).
  - **Suspenso por autenticador que é resetado** passa a aparecer como "Desativado" (`manual`) e sai da contagem `membros_suspensos` do alerta. Aceito: o reset é a resposta do administrador ao alerta; a recusa original continua em `acessos` e em `recusas_7_dias`.
- **Corrida reset × ativação:** as duas funções travam a linha do membro (`select ... for update`) antes de ler os fatores. Ativação que chega durante um reset espera e, depois, já não vê o fator apagado (responde `precisa_de_exatamente_um_autenticador`); reset que chega durante uma ativação espera e suspende em seguida. Nunca fica membro ativo com fator inexistente (provado com o roteiro de duas sessões do QA, nas duas ordens).
- **Recusa depois da porta registrada como recusa:** quando a identidade passa mas a própria função recusa o pedido (`nao_permitido`, `nao_e_membro`, `membro_nunca_ativado`, `precisa_de_exatamente_um_autenticador`, `pessoa_nao_entrou_no_painel`, `login_nao_encontrado`), a linha em `acessos` sai com `resultado` = `negado_parametro` e o motivo em `filtros.motivo`, não `ok`. Vale para `adm_membro_ativar`, `adm_membro_resetar_autenticador`, `adm_membro_incluir` e `adm_membro_desativar`; a porta que faz isso é `time_agentes._porta` (o `_gate` da `b` continua igual por fora e chama a `_porta`). Ainda saem como `ok`: `dados_invalidos` de `adm_projeto_salvar` e `adm_membro_projeto` (a recusa vem de restrição da tabela, depois do registro).
- `adm_membro_incluir`: registra o alvo pelo `user_id` em `filtros.alvo`, nunca o e-mail; e-mail sem login fica com alvo nulo.

## Números da visão geral (migration `d`)

Só funções (`time_agentes._numeros` nova e `meus_projetos()` refeita); nenhuma tabela nem dado muda, aplicável por cima de `a`, `b` e `c` (ou reaplicada). Adendo v2 da tela, seção 5.2, com as decisões do dono do painel de 15/12/2026.

Cada projeto de `meus_projetos()` ganha:

```json
"numeros": {"abertos": 2, "prioridade_1": 1, "andamento": 1, "concluidos_30_dias": 2}
```

ou `"numeros": null` quando o projeto nunca teve cópia aceita (só recusadas, ou nenhuma).

- **Conta só o que a pessoa pode ver**, com a regra do `backlog()` (`classe = 'normal'` ou lê segurança naquele projeto; administrador do painel lê todos). Quem não lê segurança recebe os números sem os itens de segurança; nenhum campo conta segurança à parte, então não há como deduzir quantos existem. Os números batem com o que a pessoa vê ao abrir o backlog.
- `abertos`: situação aberto, andamento ou aguardando. "Vigiar" fica fora (igual à vitrine). `prioridade_1`: dos abertos, os de prioridade 1. `andamento`: situação andamento.
- `concluidos_30_dias`: itens que passaram para concluído (histórico, campo `situacao`) numa cópia recebida nos últimos 30 dias, contando o limite (`>= agora - 30 dias`). A data é a da cópia, não o "concluído em" escrito no arquivo. Item que já entrou concluído não conta; reaberto e concluído de novo conta uma vez; só conta se continua concluído.
- Itens que sumiram do arquivo ficam fora de todos os números.
- Não grava linha extra em `acessos` (continua uma por chamada de `meus_projetos()`).

## Atividade dos agentes (migration `e`, fase 2)

Desenho: `painel-automatico-v2.md` (C2, C5 a C8) e `painel-automatico.md`; contrato da tela: `painel-gestao-tela-spec-v3-atividade.md`, seções 1.1 e 9, com as decisões do dono de 15/12/2026 (sem exportação nesta versão; atualização automática do Fluxo a cada 30 s; estimativa de horas calculada na tela; esta última mudou na migration `f`: a estimativa passou a ser calculada no banco, com os fatores em `time_agentes/catalogo_agentes.sql`, ver "Catálogo de agentes"). Correções do gate OWASP da fase 2 (M1, M2, B1, B2, B5, B6) e da revisão do QA (falhou/interrompido, origem, `coalesce` do mensal, estado do envio, `vitrine_atividade`) já estão nela. Aplicável por cima de `a` a `d`.

**Finalidade:** gestão do uso da ferramenta. É proibido usar para avaliar desempenho, jornada ou produtividade de pessoas.

### Caminho do aviso

1. Gancho do plugin. **Quais agentes mandam:** desde a 1.6.0 do plugin não há lista fixa; vale o prefixo do plugin mais o formato do código (a mesma regra do painel, abaixo). Desde a 2.0.0 o prefixo é `agentes-realbem:`. No **início** (`SubagentStart`), quem filtra é o matcher do gancho em `hooks/hooks.json` (prefixo + formato), e o script `painel-aviso.mjs` confere de novo, inclusive o tamanho de 2 a 40. No **fim** (`SubagentStop`) e na **falha** (`PostToolUseFailure`, matcher só da ferramenta `Agent`/`Task`), quem filtra é o script: o fim vai sem filtro no matcher porque há cliente (VS Code no Windows) que não manda o tipo do agente, e então vale o agente que o script guardou no início. Agentes nativos do Claude Code e de outros plugins não mandam. O painel recebe só o código, sem o prefixo, então a troca de nome não mudou nada aqui (confirma o ponto em aberto 1 do contrato do catálogo). Desde a 1.5.0 (decisão do dono de 16/12/2026) **manda por padrão**; só não manda se a pessoa desligar "enviar avisos" na configuração do plugin ou abrir a sessão com `TIME_DE_AGENTES_PAINEL=off`. A **chave de envio vem embutida no script** (o plugin é distribuído só pela biblioteca da organização; decisão do dono); `painel_chave` ficou como substituição opcional (cofre de credenciais do Claude Code, variável `CLAUDE_PLUGIN_OPTION_PAINEL_CHAVE`). **Apelido:** o de `painel_apelido`, se preenchido; senão, a parte antes do @ de `oauthAccount.emailAddress` do `.claude.json` do Claude Code (em minúsculas, o que não for `a-z 0-9 . _ -` vira `-`, até 40), lido só para isso e nunca guardado; sem arquivo, sem o campo ou resultado inválido: `sem-apelido`. Nenhum outro campo do arquivo e nunca o domínio. O **endereço é fixo no script** (`https://gcdrjkqexfbuenpkvovo.supabase.co/functions/v1/ta-aviso`, B1): não há campo de endereço. Manda o cabeçalho `x-region: sa-east-1` (função executada em São Paulo).

   | Evento do Claude Code | Aviso | Campos (lista fechada) |
   |---|---|---|
   | `SubagentStart` | `inicio` | `tipo`, `agente`, `pasta`, `apelido`, `versao`, `sessao`, `execucao` |
   | `SubagentStop` | `fim` | os mesmos e `resultado` = `ok` |
   | `PostToolUseFailure` da ferramenta `Agent` (`Task` nas versões antigas), agente deste plugin em `tool_input.subagent_type` | `falha` | `tipo`, `agente`, `apelido`, `versao`, `sessao`, `resultado` = `interrompido` se o evento traz `is_interrupt: true`, senão `falhou` |
   | `SessionEnd` (qualquer motivo) | `fim_sessao` | `tipo`, `apelido`, `versao`, `sessao` |

   `pasta`: nome final da pasta onde a sessão começou, sem acento; pasta pessoal, raiz e temporárias viram `(sem projeto)`; nome fora do formato vira `(outro)`. `sessao` e `execucao`: SHA-256 dos identificadores do Claude Code, 32 hex. Nunca vão o pedido, a resposta, a mensagem de erro, o motivo do fim da sessão nem caminhos. `inicio`, `fim` e `falha` saem em segundo plano (prazo de 3 s); `fim_sessao` é síncrono, com prazo de 1,2 s (o Claude Code dá 1,5 s a todos os ganchos de fim de sessão, e o prazo de gancho de plugin não aumenta esse limite).
2. Função `ta-aviso`: confere a chave de envio (`x-ta-chave`, tempo constante), a lista fechada do tipo e o formato; embaralha com `TA_AVISO_SAL` (HMAC-SHA256) a **origem** (o `cf-connecting-ip`; sem ele, o **primeiro** valor do `x-forwarded-for`; IPv6 reduzido ao bloco /64; ver "Conferir a origem") e o **apelido em minúsculas** (para o contador do limite por apelido, B2), e chama `receber_aviso` com a chave de serviço. Responde só códigos; registra só códigos.
3. `time_agentes_api.receber_aviso(p_aviso jsonb, p_origem text, p_resumo_apelido text)` (só `service_role`): confere tudo de novo e:
   - **formato** fora da lista do tipo (campo a mais ou a menos, código do agente fora do formato, apelido, versão, ids, pasta com mais de 100, `resultado` fora de `ok|falhou|interrompido` no fim ou de `falhou|interrompido` na falha, origem ou resumo do apelido que não são 64 hex): `{"resultado":"recusado","motivo":"formato"}`, nada gravado;
   - **limites** (M1): ver "Limites";
   - **início de código que não está no catálogo** (migration `f`): vira **pendente** (só o código, a data em que apareceu) e a execução é guardada; no máximo **5 pendentes** ao mesmo tempo. Com 5, o início de um sexto código é recusado (`limite`, 429 na função): não grava execução, pendente nem o teto do dia, e soma no contador `estouro:pendente`. Os contadores de limite por apelido, por origem e global já foram somados antes da recusa, como em toda recusa por limite, e ficam. Agente **aposentado** continua aceito e somado, sem alerta. Ver "Catálogo de agentes";
   - **início**: projeto = o da pasta cadastrada (sem diferenciar maiúsculas), `(sem projeto)` ou `(outro)`; o nome da pasta recebida nunca é gravado. Início repetido com os mesmos ids enquanto a execução está rodando: `ignorado`. Início depois do fim (agente retomado): nova linha;
   - **fim**: fecha a execução aberta mais recente com os mesmos ids, agente e apelido (rodando ou já "sem sinal") com o `resultado` recebido, com fim e duração pelo relógio do servidor. Fim sem início casado: `ignorado`, nenhuma linha criada;
   - **falha** (o evento não traz o id da execução): fecha a execução aberta mais recente da mesma sessão, agente e apelido com `falhou` ou `interrompido`. Se não houver aberta, corrige a que fechou como `ok` há até **2 minutos** (o `SubagentStop` e a falha saem em segundo plano e podem chegar em qualquer ordem), mantendo o fim e a duração dela. Fim `ok` que chega depois da falha: `ignorado`. Nada para fechar: `ignorado`. Com dois agentes iguais rodando ao mesmo tempo na mesma sessão, a falha pode cair na execução errada (aceito: os registros não têm prova de autoria);
   - **fim_sessao**: toda execução ainda `rodando` daquela sessão e apelido vira `interrompido`, com fim e duração. Nada rodando: `ignorado`;
   - rodando há mais de **3 horas** conta como `sem_sinal` em todas as consultas e é gravado assim no próximo aviso.
   - Aviso aceito grava a hora em `atividade_estado` (sem pessoa; ver "Estado do envio").

Código do agente (= nome no plugin, sem o prefixo `agentes-realbem:`): desde a migration `f` não há lista no recebimento, só o **formato** `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`, de 2 a 40 caracteres (letras minúsculas sem acento, números e hífen; começa por letra; sem hífen no começo, no fim ou dobrado). Uma regra só: `time_agentes._codigo_valido` no banco e `CODIGO_AGENTE` em `validar.ts`, com o mesmo texto (o teste `validar.test.ts` compara). Os agentes cadastrados estão em `time_agentes/catalogo_agentes.sql`.
Apelido: letras sem acento, números, `.`, `_`, `-`, até 40, começa com letra ou número, sem espaço. Comparado sem diferença de maiúsculas e sem espaços nas pontas.

**O que não foi possível conferir sem uso real** (documentação do Claude Code consultada em 15/12/2026): se o `SubagentStop` também dispara quando a ferramenta de agente falha, e em que ordem em relação à falha (o banco aceita as duas ordens); se o `session_id` do `SubagentStart` é o mesmo do `PostToolUseFailure` e do `SessionEnd` da sessão principal (a documentação dá a entender que sim); e o que acontece quando a pessoa cancela um agente em andamento (a documentação diz que cancelar **não** dispara o `PostToolUseFailure`; nesse caso a execução fica rodando até o `fim_sessao` ou até virar "sem sinal" em 3 h). O evento `Interrupt` existe, mas não foi usado: ele não diz quais subagentes foram parados, e um subagente em segundo plano pode continuar.

### Limites (M1 do gate da fase 2)

Por hora: **apelido 60**, **origem 120**, **global 600**. Por dia de São Paulo: **1.500 execuções novas** (só o `inicio` aceito soma; repetido não soma; `fim`, `falha` e `fim_sessao` não são barrados por este teto). Ordem:

1. Só leitura, **antes de criar qualquer contador**: o global da hora e, no início, o teto do dia. Acima: recusa, sem criar contador de apelido nem de origem (quem troca de apelido e de origem a cada aviso não enche a tabela).
2. Depois somam apelido, origem e global, nesta ordem; quem passa de um não conta nos seguintes.

Acima de qualquer um: `{"resultado":"recusado","motivo":"limite"}` (a função responde 429) e um contador `estouro:<tipo>` (`apelido`, `origem`, `global` ou `diario`, sem apelido nem origem) para o alerta. Depois desses, no início de um código que não está no catálogo, o limite de **5 pendentes** (`estouro:pendente`; migration `f`); dois inícios simultâneos de códigos novos contam um depois do outro (trava de transação), então nunca passam de 5. Os números são do tamanho de um time de até 20 pessoas e ficam várias vezes abaixo do que enche o banco dividido com o Lab Dame e o My Notes; recalibrar aqui (`time_agentes._limite`) se o time crescer. Os limites **não** seguram a cota de chamadas do projeto: toda chamada à função conta, inclusive a recusada pela chave. Para isso, o interruptor abaixo e o alerta de cota (N6, com o dono do Lab Dame).

### Interruptor e troca da chave

- **Desligar a `ta-aviso` na hora** (abuso, chave vazada, cota em risco): `supabase secrets unset TA_AVISO_CHAVE` no projeto. Sem o segredo, a função responde `500 {"resultado":"erro"}` **antes** de ler o corpo e de tocar no banco. Para parar também de gastar processamento da função: `supabase functions delete ta-aviso` (publicar de novo depois, pelo nome). **A confirmar:** se chamada a função apagada ainda conta na cota do projeto.
- **Trocar a chave** (vazou): `supabase secrets set TA_AVISO_CHAVE=<valor novo, aleatório, 32 ou mais>` (por exemplo `openssl rand -base64 36`), sem passar por arquivo, chat ou histórico compartilhado. A chave antiga para de valer na hora. Desde a 1.5.0 a chave vai embutida no plugin: trocar a chave exige publicar uma versão nova do plugin com ela (até todos atualizarem, quem estiver na versão antiga para de enviar). Quem precisar antes pode preencher a chave nova em `painel_chave`. A chave só permite mandar avisos, que os limites seguram; com ela dentro do plugin, qualquer pessoa da organização tem a chave, e o que segura abuso são os limites e o interruptor.
- **Quando trocar a chave** (decisão do dono, 16/12/2026): não a cada saída de alguém da organização. Quem sai perde o acesso ao Claude corporativo, e a chave sozinha não lê nada; só grava avisos, que os limites seguram. Trocar só em dois casos: (1) saída em situação conflituosa de alguém que usava computador próprio; (2) alerta de limite estourado no Fluxo sem explicação. Trocar obriga todos a atualizar o plugin.
- **Trocar o sal** (`TA_AVISO_SAL`) só se ele vazar: os contadores da hora recomeçam (os resumos mudam), sem outro efeito.

### Conferir a origem (modo de conferência, desligado por padrão)

**Resultado da prova (16/12/2026, chamada real):** o cliente controla o **último** valor do `x-forwarded-for`; `cf-connecting-ip` e o **primeiro** valor são o endereço real (iguais entre si e estáveis com cabeçalhos forjados). Por isso a origem é o `cf-connecting-ip` e, sem ele, o primeiro valor do `x-forwarded-for` (`enderecoDe`, em `validar.ts`). A versão anterior usava o último valor, com base numa discussão pública do Supabase sobre a API do banco, que não vale para o gateway das Edge Functions.

**IPv6:** antes do resumo, o endereço IPv6 é reduzido ao bloco /64 (`2001:db8:a:b::/64`), porque um cliente IPv6 costuma ter o /64 inteiro e trocar de endereço dentro dele; IPv4 escrito como IPv6 (`::ffff:a.b.c.d`) volta a ser o IPv4. Recomendação da Segurança.

**Modo de conferência:** **desligado por padrão** (recomendação da Segurança). Só responde se o segredo `TA_AVISO_CONFERIR` for exatamente `sim` **e** a chamada trouxer o cabeçalho `x-ta-conferir: origem` com a chave certa. Desligado, o cabeçalho é ignorado e a chamada segue como aviso comum (sem corpo válido: `400 formato`). Ligado, não lê o corpo, não chama o banco e não grava nada; a resposta traz 12 dígitos do HMAC de cada candidato (nunca o endereço):

```json
{"resultado": "conferencia", "usado": "cf_connecting_ip", "origem": "…", "xff_quantos": 2,
 "xff_primeiro": "…", "xff_ultimo": "…", "cf_connecting_ip": "…", "x_real_ip": null}
```

`usado` é `cf_connecting_ip`, `xff_primeiro` ou `nenhum`.

Para conferir de novo (por exemplo, se o Supabase mudar o gateway), o dono ou o coordenador, com a chave numa variável do terminal, nunca escrita no comando:

```bash
supabase secrets set TA_AVISO_CONFERIR=sim --project-ref gcdrjkqexfbuenpkvovo
F=https://gcdrjkqexfbuenpkvovo.supabase.co/functions/v1/ta-aviso
for falso in 198.51.100.1 198.51.100.2; do
  curl -s -X POST "$F" -H "x-ta-chave: $TA_CHAVE" -H "x-ta-conferir: origem" -H "x-region: sa-east-1" \
       -H "x-forwarded-for: $falso" -H "cf-connecting-ip: $falso" -H "x-real-ip: $falso"; echo
done
supabase secrets unset TA_AVISO_CONFERIR --project-ref gcdrjkqexfbuenpkvovo
```

1. Entre as duas chamadas, `origem` **não pode mudar** (o valor forjado não chega à origem). Se mudar, a origem é forjável: desligar o envio (ver "Interruptor") e corrigir `enderecoDe`, com teste.
2. Repetir de outra rede (por exemplo, o celular como roteador): `origem` **tem de mudar**. Se for igual nas duas redes, a origem é um intermediário (o mesmo para todos) e o limite por origem vira um limite do time inteiro.
3. **Desligar o modo ao terminar** (`secrets unset`, última linha do roteiro) e registrar o resultado e a data aqui.

### Guarda e estado do envio

- Nenhuma consulta devolve linha com mais de 90 dias, mesmo que a guarda atrase.
- A guarda (`time_agentes._guardar_atividade`) apaga as execuções com mais de 90 dias e soma, antes, em `execucoes_mensal` (mês de São Paulo, agente, situação, quantidade, duração). **Total mensal: 24 meses** (decisão do dono, 15/12/2026, B5): fica o mês corrente e os 24 anteriores; o mais velho sai na mesma rotina. Compara datas, então recupera qualquer atraso. Roda sozinha no primeiro aviso de cada dia (`_guarda_do_dia`, marca `guarda` em `contadores`) e em cada recebimento de backlog (`_limpar`).
- **Estado do envio** (`time_agentes.atividade_estado`, uma linha, sem pessoa): primeiro e último aviso **aceitos**. Gravado pelo recebimento e completado pela guarda com o que ela leva para o total mensal. Por isso `envio.ultimo_aviso_em` e `alertas.dias_sem_aviso` continuam valendo depois de 90 dias sem aviso; são nulos só se nunca chegou aviso. Apagar por apelido não mexe nele.
- Contadores de limite: 2 dias. Contadores `estouro:*`: 7 dias (o alerta da tela olha 7 dias).
- Pendente (migration `f`) que ficou sem nenhuma execução (nem no detalhe nem no total mensal) sai na guarda do dia.
- Opcional, se o projeto tiver o `pg_cron` ligado (não vem na migration: o esquema `cron` é do projeto inteiro):
  ```sql
  select cron.schedule('time_agentes_guarda', '17 3 * * *', 'select time_agentes._guardar_atividade()');
  ```

### Contrato das consultas (para a tela)

Todas em `time_agentes_api`, chamadas pela tela com o login da pessoa. Porta: login, `aal2`, membro ativo com o autenticador preso e **`ve_atividade` ou administrador do painel**. Sem isso: `{"erro":"acesso_negado"}` (em `acessos`: `negado_atividade` quando só falta o papel; os demais motivos como antes). Parâmetro inválido de quem passou: `{"erro":"dados_invalidos"}` (em `acessos`: `negado_parametro`). Datas em ISO com o fuso de São Paulo. Duração em segundos.

**`atividade_resumo(p_dias int default 30, p_atualizacao boolean default false)`** (aba Fluxo)
- `p_dias`: 7, 30 ou 90. `p_atualizacao`: `true` na atualização automática (a cada 30 s). A conferência roda em toda chamada; com `true`, `acessos` ganha no máximo **uma linha por pessoa a cada 15 minutos** para essa visão (marcada com `filtros.atualizacao = true`). Recusa grava sempre.
- Resposta:
  ```json
  {"periodo": {"dias": 30, "desde": "...", "ate": "..."}, "gerado_em": "...",
   "agora": [{"agente": "arquiteto", "projeto": "proj-a", "projeto_nome": "Projeto A", "inicio": "..."}],
   "agentes": [{"agente": "arquiteto", "execucoes": 3, "ok": 1, "falhou": 0, "interrompido": 0, "sem_sinal": 0,
                "rodando": 2, "duracao_seg": 120, "com_duracao": 1, "duracao_ok_seg": 120, "ultima_inicio": "..."}],
   "projetos": [{"projeto": "proj-a", "projeto_nome": "Projeto A", "execucoes": 3, "ok": 1, "nao_concluidas": 0,
                 "rodando": 2, "duracao_seg": 120, "ultima_inicio": "..."}],
   "projetos_90_dias": [{"projeto": "proj-a", "projeto_nome": "Projeto A"}],
   "envio": {"primeiro_aviso_em": "...", "ultimo_aviso_em": "..."},
   "alertas": {"limite": [{"tipo": "apelido", "vezes": 2, "primeira_em": "...", "ultima_em": "..."}],
               "dias_sem_aviso": 0}}
  ```
- `agora`: só as rodando (menos de 3 h), da mais antiga para a mais nova, **sem apelido nem identificador**.
- `agentes`: só os que tiveram execução no período, em ordem alfabética do código (a tela completa os dez). `falhou` e `interrompido` passam a vir preenchidos (gancho com `falha` e `fim_sessao`). `duracao_seg` e `com_duracao`: só as terminadas (ok, falhou, interrompido). **`duracao_ok_seg`: só as concluídas com ok** (base da estimativa de horas; desde a migration `f`, os fatores ficam em `time_agentes/catalogo_agentes.sql` e a conta é feita no banco, ver "Catálogo de agentes").
- `projetos`: cadastrados por nome, depois `(outro)`, por último `(sem projeto)` (`projeto_nome` nulo nesses dois). `nao_concluidas` = falhou + interrompido + sem sinal.
- `projetos_90_dias`: os projetos com execução nos 90 dias (para o filtro do Registro).
- `envio`: primeiro e último aviso aceitos de sempre (estado do envio), não só dos 90 dias; nulos só se nunca chegou aviso.
- `alertas.limite`: estouros dos últimos 7 dias agrupados **só por tipo** (`apelido`, `diario`, `global`, `origem`; `diario` é novo; `pendente` desde a migration `f`), nunca quem; horários por hora cheia. `alertas.dias_sem_aviso`: dias inteiros desde o último aviso aceito; nulo só se nunca chegou aviso.
- **Desde a migration `f`** (contrato do catálogo, 4.1; a resposta é a mesma para o gestor da ferramenta e para o administrador do painel):
  - `catalogo`: agentes `piloto`, `aprovado` e `aposentado` (sem pendentes), na ordem do fluxo: `{"codigo", "nome", "apoio", "fator" (número ou null), "familia" ("documento", "codigo", "misto" ou null; desde a migration `g`), "ativo" (piloto ou aprovado), "ciclo", "dono", "versao"}`. `fator` e `familia` vêm os dois preenchidos ou os dois null. A família aparece só na janela "Como calculamos" (coluna "Tipo de entrega"); a conta não a usa. `ciclo`, `dono` e `versao` vêm para uso futuro: nenhuma tela os mostra nesta entrega.
  - cada linha de `agentes` ganha `estimativa_seg`: `duracao_ok_seg` × fator do papel, arredondado para o segundo; `null` sem fator ou pendente. `duracao_ok_seg` continua.
  - `estimativa`: `{"segundos": n, "sem_fator": [códigos]}`. `segundos` soma as parcelas sem arredondar e arredonda uma vez. `sem_fator`: códigos sem fator com `duracao_ok_seg > 0` no período (cadastrados na ordem do fluxo, depois pendentes em ordem alfabética); lista vazia quando a soma está completa. A tela não multiplica mais.
  - `pendentes`: `[{"agente", "apareceu_em", "execucoes"}]`, do que apareceu por último para o mais antigo (no máximo 5). `execucoes` é o total guardado do código (detalhe e total mensal), qualquer que seja o período. Sem apelido, sem projeto.

**`atividade_execucoes(p_dias int default 30, p_agente text, p_projeto text, p_situacoes text[], p_apelido text, p_cursor text, p_limite int default 100)`** (aba Registro)
- Filtros: período (7/30/90), agente (código), projeto (id, `(outro)` ou `(sem projeto)`), situações (`rodando`, `ok`, `falhou`, `interrompido`, `sem_sinal`; a situação considerada é a efetiva), apelido exato (sem diferença de maiúsculas). `p_limite` 1 a 100 (fora disso, `dados_invalidos`).
- Resposta sem `p_apelido`: `{"execucoes": [{"agente", "projeto", "projeto_nome", "situacao", "inicio", "fim", "duracao_seg"}], "tem_mais": true, "proximo": "c1a2b", "total": 230, "projetos_90_dias": [...]}`. **As linhas não têm `apelido`** (M2: a regra "sem visão por pessoa" vale no servidor).
- Resposta com `p_apelido`: as linhas ganham `"apelido"`; **`total` não vem**; a página é **sempre de 100** (`p_limite` menor é ignorado, para não contar de 1 em 1).
- `projetos_90_dias` (igual ao do resumo) vem **só na primeira página** (sem `p_cursor`), com ou sem apelido: o Registro aberto direto preenche o filtro de projetos sem chamar o resumo. Desde a migration `f`, a primeira página traz também `catalogo` (mesma forma do resumo), e `p_agente` é conferido pelo **formato** do código: código no formato que não existe devolve lista vazia.
- Da mais nova para a mais antiga. `proximo` é opaco: devolver em `p_cursor` para a página seguinte; cursor de linha que já saiu devolve página vazia. Nunca devolve os ids de sessão ou execução.
- Em `acessos`: dias, agente, projeto, situações; o apelido só como `"apelido": true` e a página só como `"pagina": true`.
- **Sem exportação nesta versão** (decisão do dono de 15/12/2026).

**`atividade_mensal()`**: `{"meses": [{"mes": "2026-12", "parcial": true, "agente": "arquiteto", "execucoes": 5, "ok": 4, "nao_concluidas": 1, "duracao_seg": 600}]}`. Últimos 12 meses, por agente, do mais recente ao mais antigo; sem projeto nem apelido. Junta o detalhe (90 dias) e `execucoes_mensal`. `ok` e `nao_concluidas` são sempre número (0 quando não há).

**`meus_projetos()`** ganha `ve_atividade` (boolean, para todos os membros) e, só para quem vê a atividade, `atividade_alerta` (boolean: estouro de limite nos 7 dias, 3 dias ou mais sem aviso ou, desde a migration `f`, algum agente pendente).

Administração (só administrador do painel; em `acessos` como as demais):
- **`adm_atividade_apagar_apelido(p_apelido)`** (a pedido do titular): apaga todas as execuções do apelido (sem diferença de maiúsculas). Responde `{"ok": true}` se apagou alguma, `{"ok": false}` se não havia; nunca a quantidade. Apelido fora do formato: `dados_invalidos`. O apelido não fica em `acessos`. Os totais mensais (sem apelido), o estado do envio e os contadores não mudam. Procedimento: conferir que quem pede é dono do apelido, pedir que **desligue o envio antes** (senão avisos novos chegam logo depois) e só então apagar; registrar a data do atendimento fora do painel.
- **`adm_vitrine_atividade(p_ligada boolean)`**: liga ou desliga a atividade na vitrine pública (nasce desligada). `{"ok": true}`.
- **`adm_projetos()`**: cada projeto ganha `pastas` (lista de nomes, em minúsculas) e a resposta ganha, no topo, **`vitrine_atividade`** (boolean: estado atual do botão da vitrine da atividade): `{"projetos": [...], "vitrine_atividade": false}`.
- **`adm_projeto_salvar(..., p_pastas text[] default null)`**: na mesma operação do cadastro. `null` não mexe nas pastas; lista (inclusive vazia) substitui todas as do projeto. Pastas em minúsculas, sem espaços nas pontas, vazias e repetidas ignoradas, até 20, cada uma `^[a-z0-9][a-z0-9._ -]{0,39}$`; fora disso, `dados_invalidos`. Pasta de outro projeto: `{"erro": "pasta_em_outro_projeto", "pasta": "...", "projeto": "<id>"}` e nada é salvo. A versão de 8 parâmetros saiu; chamada por nome (como a tela faz) continua funcionando.
- `ve_atividade` de cada membro: pelo `adm_membro_incluir(email, ve_atividade, ...)` e lido em `adm_membros()` (já existiam).

**Vitrine** (`vitrine()`, pública; formato da migration `f`, contrato do catálogo, seção 3):

```json
{"projetos": [],
 "catalogo": [{"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos"}],
 "atividade": {"agora": [{"agente": "arquiteto", "rodando": 1}], "hoje": [{"agente": "product-owner", "execucoes": 3}],
               "outros": {"rodando": 0, "execucoes": 2},
               "periodo_30d": {"execucoes": 102, "ok": 95, "falhou": 0, "interrompido": 1, "sem_sinal": 4,
                               "duracao_seg": 49080, "com_duracao": 96, "estimativa_seg": 1882800, "sem_fator": true},
               "ordem_30d": ["dev-frontend", "product-owner", "arquiteto"]}}
```

- `catalogo` (sempre, também com a atividade desligada): agentes ativos (`piloto` e `aprovado`, sem distinção), na ordem do fluxo, só com código, nome e apoio. Nunca fator, família, dono, versão nem situação.
- `agora` e `hoje`: em tempo real, só agentes ativos. `outros`: o que pendentes e aposentados rodam agora e rodaram hoje, somado, sem código.
- `periodo_30d` e `ordem_30d`: lidos da **foto** (abaixo), não recalculados. Com menos de 10 execuções concluídas (`ok`) no período, `duracao_seg` e `estimativa_seg` vêm `null` e `sem_fator` vem `false`; durações arredondadas para o minuto. `ordem_30d` é sempre uma permutação de `catalogo` (sem números). Sem foto, as duas chaves não vêm.
- O que se publica, em palavras: a vitrine não devolve pessoa, projeto da execução nem horário de execução. De duração, só a soma do time nos últimos 30 dias, que muda no máximo uma vez por hora e só quando pelo menos 3 execuções terminaram com duração desde a última mudança. Nada de duração por execução nem por agente, fator ou código pendente. Mas quem lê `agora` várias vezes consegue deduzir quanto durou uma execução.
- Desligada: a chave `atividade` não vem. **Manter desligada enquanto houver poucas máquinas enviando (B4)**: com poucas pessoas usando, os números públicos (inclusive quem está rodando agora) ficam fáceis de ligar a quem rodou (parecer de Segurança de 18/12/2026, M1 e R6). Essa é a orientação geral. **Decisão do dono em 18/12/2026: ligada desde esta publicação, com o risco aceito no ADR 0003** (`docs/adr/0003-estimativa-no-banco-e-numeros-publicos-na-hora-cheia.md`). Para voltar atrás: Administração › Projetos e vitrine.

### Ligar o envio na máquina de uma pessoa

1. Desde a 1.5.0 não há passo: ao atualizar o plugin `agentes-realbem`, o envio já vem ligado, com a chave embutida e o apelido tirado do e-mail da conta do Claude (parte antes do @), a menos que a pessoa preencha outro. Precisa do `node` 18 ou mais novo. Quem ainda usa o plugin com o nome antigo desinstala o `time-de-produto` e instala o `agentes-realbem` (com os dois instalados, os agentes aparecem em dobro no Claude Code); apelido trocado, chave própria ou envio desligado precisam ser refeitos no `agentes-realbem`, porque a configuração é por plugin.
2. Quem tiver o valor "enviar avisos" desmarcado salvo da 1.4.0 continua desligado: o gancho recebe `false` e respeita. **Não conferido:** se o diálogo da 1.4.0 salvou o padrão antigo (`false`) para quem só confirmou sem mexer; se sim, essas pessoas precisam ligar à mão.
3. O administrador cadastra as pastas de cada projeto (`adm_projeto_salvar` com `p_pastas`) e liga `ve_atividade` para quem vai ver.
4. Desligar: desmarcar "enviar avisos" (ou `TIME_DE_AGENTES_PAINEL=off` numa sessão). Pedido de exclusão: `adm_atividade_apagar_apelido`, depois de a pessoa desligar o envio.

## Catálogo de agentes (migrations `f` e `g`)

Desenho: `docs/design/monitor-horas/contrato.md` (versão 2) e `docs/adr/0001` a `0004`; o campo `familia` (migration `g`): `docs/design/fatores/contrato-familia.md` e `docs/adr/0005-fator-por-familia-de-entrega.md`. A `f` é aplicável por cima de `a` a `e`, a `g` por cima de `a` a `f` (as duas reaplicáveis). A lista dos agentes deixa de estar repetida em quatro lugares: a fonte única é o arquivo **`time_agentes/catalogo_agentes.sql`**, mudado por PR, que grava a tabela fechada `time_agentes.agentes`. As páginas e a `ta-aviso` não têm mais lista.

**Cada agente tem:** `codigo` (formato acima), `nome` (até 40 caracteres), `apoio` (linha de apoio, até 60), `fator` (horas de squad humana por hora de execução concluída, maior que 0 e até 1000, com até 2 casas, ou `null`), `familia` (o "Tipo de entrega" da tela: `documento`, `codigo` ou `misto`, exatamente assim, minúsculas e sem acento, ou `null`), `ciclo` (`piloto`, `aprovado` ou `aposentado`), `dono` e `versao` (ou `null`).

- **Orientação de tamanho para a TV** (topo do arquivo): nome até **24 caracteres**, sem palavra com mais de 14; linha de apoio até **30 caracteres**. Mais que isso aparece cortado com "…" na TV. É orientação para quem escreve o PR, não regra do banco (que aceita até 40 e 60; uma linha de apoio de hoje tem 32 e continua valendo).
- **Dono é a ÁREA responsável** (por exemplo "Produto", "Tecnologia"), **nunca o nome de uma pessoa**: o arquivo fica no repositório e no histórico do Git, de onde um nome não se apaga com facilidade. O banco não distingue área de pessoa: quem barra é a revisão do PR.
- **Versão:** a do agente no plugin, no formato `1.2.3`.
- **Ciclo:** `piloto` e `aprovado` aparecem nas telas do mesmo jeito (a TV não diz quem é piloto); `aposentado` sai das telas, o histórico continua nos totais e as execuções que ainda chegarem são aceitas e somadas, sem alerta. Qualquer troca entre os três é permitida por PR.
- **Regras de texto** de nome, apoio e dono (o banco recusa a lista inteira): sem espaço nas pontas, sem dois espaços seguidos, sem quebra de linha, tabulação ou outro caractere de controle, sem caractere invisível ou de direção de texto, nada acima de U+FFFF. Sinais como `<`, `>` e `&` passam (as páginas escrevem tudo como texto).
- **Fator e família** (ADR 0005): o fator é o da família de entrega do agente, hoje documento 60, código 40, misto 50 (tabela no cabeçalho do arquivo). Os dois vêm **juntos**: preenchidos, ou os dois `null`, só como exceção, para agente incluído antes de a família ser classificada (fica fora da estimativa; o banco não aplica valor padrão). **Um fator por família:** todos os agentes da mesma família, aposentados incluídos, têm o mesmo fator; o banco não guarda os valores 60, 40 e 50, só confere que são iguais dentro de cada família. Mudar o valor de uma família é trocar o fator de todos os agentes dela no mesmo PR, e também o texto fixo de "Como calculamos" no `docs/app.js` ("documento × 60, misto × 50, código × 40"); o teste de banco `97_catalogo.sql` (H2) falha quando esses valores mudam, para lembrar. Dar a um papel um fator próprio, diferente do da família, exige ADR novo e uma migration que mude essa trava.
- Dono, versão e ciclo **nunca** saem na vitrine pública; a gestão os recebe para uso futuro, mas nenhuma tela os mostra nesta entrega. Fator e família também nunca saem na vitrine; a gestão mostra os dois só em "Como calculamos".

**Como aplicar o arquivo:** depois do merge do PR, abrir `time_agentes/catalogo_agentes.sql` no repositório, copiar o conteúdo inteiro para o SQL Editor do Supabase (papel `postgres`) e rodar. A função `time_agentes._catalogo_gravar` (só o papel `postgres` chama; sem `security definer`) confere a lista inteira e:

- falha **sem gravar nada** se a lista estiver vazia; se faltar ou sobrar campo em algum item (os oito são obrigatórios desde a migration `g`; o antigo `ativo` não existe mais, e um arquivo de sete campos é recusado); com código repetido ou fora do formato; com nome, apoio ou dono fora da regra de texto; com versão fora do formato; com ciclo ausente ou diferente de `piloto`, `aprovado` e `aposentado`; com fator fora da regra; com família fora dos três valores; com fator sem família ou família sem fator; com dois agentes da mesma família e fatores diferentes; ou se um agente que já está no banco tiver sumido da lista (para tirar das telas, use `"ciclo": "aposentado"`);
- dando certo, deixa a tabela igual à lista (a ordem da lista é a ordem do fluxo) e responde `{"itens": n, "resumo": "<SHA-256 da lista>"}`. Cada aplicação fica registrada em `time_agentes.catalogo_aplicacoes` (data, quantidade, resumo; só inclusão). Aplicar o mesmo arquivo de novo não muda nada e dá o mesmo resumo (bloco 10a da conferência).
- Não mexe nos números públicos de 30 dias: eles entram na próxima foto (abaixo).

**Incluir um agente novo** (ADR 0001):

1. Conferir na gestão (aba Fluxo, faixa "Agente ainda não cadastrado") ou no bloco 10c da conferência se o código já aparece como **pendente**, quando apareceu e quantas execuções tem. **Se o histórico não bater com o lançamento do agente** (data anterior ao lançamento, quantidade que ninguém explica), **descartar o pendente primeiro** (abaixo): senão as execuções de antes passam a contar para o agente novo, inclusive na TV e na estimativa.
2. PR que acrescenta o item no arquivo, na posição do fluxo, com `ciclo` (normalmente `piloto` no começo), `dono` (a área), `versao`, `familia` (classificada pelo Cientista de dados no cadastro) e `fator` (o da família, igual ao dos outros agentes dela; ver ADR 0005). A família vai no próprio item, não no cabeçalho do arquivo. A descrição do PR diz a família e quem classificou, **pelo papel** (por exemplo "Cientista de dados"), nunca pelo nome de uma pessoa (fica no histórico do Git).
3. Depois do merge, aplicar o arquivo no SQL Editor. Nada a publicar: as duas telas mostram o agente na leitura seguinte. As execuções guardadas como pendente passam para o nome dele.

**Mudar fator, família, nome, apoio, dono, versão ou ciclo:** o mesmo caminho (PR no arquivo, aplicar). Trocar o fator (sempre da família inteira) recalcula a estimativa dos 30 dias inteiros: na gestão na hora, na TV na próxima foto.

**Nunca editar `fator` ou `familia` direto na tabela** (`update` no SQL Editor): a trava "um fator por família" só vale ao aplicar o arquivo, e um `update` passa por fora dela. Mudar sempre pelo arquivo. Para conferir, o bloco 12a de `time_agentes/conferir_labdame.sql` ("famílias com mais de um fator"; esperado: 0 linhas; só funciona depois da migration `g`). Se vier linha, reaplicar o arquivo, que reescreve a tabela.

**Descartar um pendente** (código que foi engano, ou histórico que não deve contar), no SQL Editor:

```sql
select time_agentes._pendente_descartar('codigo-do-pendente');
```

Responde `true` e apaga as execuções guardadas daquele código (detalhe e total mensal) e o pendente, numa transação só. Responde `false` e não apaga nada se o código não for pendente (agente cadastrado, aposentado ou inexistente). Se um início do mesmo código chegar exatamente durante o descarte, o banco desfaz aquele aviso inteiro e a `ta-aviso` responde erro (provado pelo QA com duas sessões ao mesmo tempo, em prova manual, sem teste automatizado: o início esperou o descarte e foi desfeito pela chave estrangeira; evidência em `docs/design/monitor-horas/parecer-qa.md`, "O que eu rodei e o resultado"): perde-se essa execução, de um código que acabou de ser descartado. Sem tela para isso.

**Pendentes:** código no formato que chega num `inicio` e não está no catálogo (por exemplo `qa`, engano comum de `qa-revisor`, ou um agente novo antes do PR). Fica guardado, entra nas somas (`outros` e `periodo_30d` na TV, totais e cartão "Ainda não cadastrado" na gestão), nunca aparece com código na vitrine. Máximo de 5 ao mesmo tempo; o sexto código é recusado e conta em `estouro:pendente` (alerta na gestão). `fim` e `falha` nunca criam pendente. Pendente sem nenhuma execução sai na guarda do dia.

**Estimativa:** calculada no banco (`atividade_resumo.estimativa` e `estimativa_seg` por agente): duração das execuções concluídas (`ok`) × fator do papel; papel sem fator e pendente ficam fora da soma e aparecem em `estimativa.sem_fator`.

**Foto dos números públicos** (`time_agentes.vitrine_foto`, uma linha; ADR 0003): os números de 30 dias e a ordem de uso da TV vêm de uma foto, para que a diferença entre duas horas não revele a duração e o resultado de uma execução isolada.

- `time_agentes._foto_avancar()` confere uma vez por hora cheia: grava a foto nova (situação de cada execução **como era no início da hora**) se não havia foto ou se pelo menos **3 execuções terminaram com duração** (`ok`, `falhou`, `interrompido`) desde a foto anterior. Com menos, a anterior fica e as mudanças se acumulam. Execução que vira "sem sinal" não conta (não tem duração; regra mudada em 18/12/2026 pelo R1 do parecer do QA): entra na próxima foto que avançar.
- Quem chama: cada aviso recebido (`receber_aviso`), a abertura da gestão e cada recebimento de backlog (`_limpar`) e a própria migration (primeira foto). **A vitrine nunca avança a foto** (só lê).
- Sem agendador, a foto avança no primeiro aviso (ou abertura da gestão) depois da hora cheia, não no minuto zero; em horas paradas pode ficar dias igual. A TV pode ficar mais de uma hora atrás da gestão, que calcula até agora. Exclusão por apelido, troca de fator, aplicação do catálogo e descarte de pendente só aparecem na TV na foto seguinte.
- Opcional, se o projeto tiver o `pg_cron` ligado (não vem na migration; conferir no bloco 8e da conferência e o preço antes de ligar), ao lado do agendamento opcional da guarda:
  ```sql
  select cron.schedule('time_agentes_foto', '2 * * * *', 'select time_agentes._foto_avancar()');
  ```
- Estado da foto: bloco 10d da conferência (`corte`, `conferido_ate`, `gravada_em`; nunca publicados).

## Regra para migrations futuras nestes schemas

O Postgres dá `EXECUTE` a `PUBLIC` em toda função nova, e `alter default privileges in schema` não tira esse padrão (é global). Toda migration que criar função em `time_agentes` ou `time_agentes_api` termina com `select time_agentes._fechar();` e repete as liberações (`grant execute ...`) que quiser manter. O teste `10_portas_fechadas` varre as funções e falha se sobrar porta aberta.

## Antes de aplicar no projeto `labdame` (nada disso foi feito)

1. Condições do parecer que não são código: C3/N5 (organização, administradores com duas etapas, região, DPA), N7 (aceite escrito do risco R4), verificação em duas etapas (TOTP) habilitada no Auth do projeto.
2. Criar o repositório e mover o código para lá (feito em 15/12/2026).
3. Rodar `time_agentes/conferir_labdame.sql` no projeto (só leitura) e conferir o esperado de cada bloco.
4. Aplicar as migrations `a`, `b`, `c`, `d` e `e`, em ordem, no SQL Editor (papel `postgres`), com o "ok" do dono do painel.
5. Incluir `time_agentes_api` em Settings > API > Exposed schemas. `time_agentes` **não** entra.
6. `insert into time_agentes.config values ('aud', 'https://<ref>.supabase.co/functions/v1/ta-backlog');`
7. Publicar a função pelo nome (`supabase functions deploy ta-backlog`) e definir o segredo `TA_BACKLOG_AUD` com o mesmo endereço. A função usa `SUPABASE_SERVICE_ROLE_KEY`; se o projeto só tiver as chaves novas (`sb_secret_`), conferir se essa variável já traz a chave nova; senão, ajustar o `index.ts` para ler a variável onde ela estiver.
8. Primeiro administrador do painel, por SQL, logo depois de ele cadastrar o autenticador (um só, TOTP):
   ```sql
   insert into time_agentes.membros(user_id, fator_id, admin_painel, ativo, ativado_em)
   select f.user_id, f.id, true, true, now() from auth.mfa_factors f
    where f.user_id = '<uuid do login>' and f.status = 'verified' and f.factor_type = 'totp';
   ```
   O segundo administrador e os leitores entram pela função `adm_membro_incluir` e são ativados por `adm_membro_ativar` depois de entrarem no painel (prova de presença de 30 minutos), e o administrador confere o nome e a data do autenticador devolvidos. (Até a migration `c` o autenticador tinha de ter sido cadastrado há no máximo 15 minutos; o limite caiu por decisão de 15/12/2026.)
9. Cadastrar cada projeto (`adm_projeto_salvar`) com os ids numéricos do repositório e do dono e o ramo oficial; copiar o leitor e instalar o workflow no repositório; definir a variável `TA_DONO_DO_BACKLOG`.
10. Rodar o teste de portas fechadas contra o projeto, só leitura, com a chave pública.
11. Fase 2 (atividade): criar os dois segredos da função **pelo dono**, nunca em arquivo:
    ```bash
    supabase secrets set TA_AVISO_CHAVE=<valor aleatório, 32 caracteres ou mais> TA_AVISO_SAL=<outro valor aleatório, 32 ou mais>
    ```
    (por exemplo `openssl rand -base64 36` para cada um; os dois diferentes). Depois publicar a função **pelo nome**: `supabase functions deploy ta-aviso` (o `config.toml` já traz `verify_jwt = false` para ela). Sem os segredos, a função responde `erro` e não grava nada.
12. Conferir a origem com chamada real (seção "Conferir a origem"; feito em 16/12/2026), ligando `TA_AVISO_CONFERIR=sim` só durante a conferência.
13. Opcional: agendar a guarda de 90 dias no `pg_cron` (ver "Guarda e estado do envio").
14. Catálogo de agentes (migration `f`), nesta ordem (contrato do catálogo, 6.3): rodar o bloco 9 de `time_agentes/conferir_labdame.sql` e conferir o esperado; aplicar `supabase/migrations/20261215f_time_agentes_catalogo.sql` no SQL Editor; aplicar `time_agentes/catalogo_agentes.sql`; rodar o bloco 10; só então publicar a `ta-aviso` (`supabase functions deploy ta-aviso`). Até a `ta-aviso` nova ser publicada, código fora dos dez continua recusado na função, como antes. O PR das páginas vem depois.
15. Família no catálogo (migration `g`), nesta ordem (`docs/design/fatores/contrato-familia.md`, seção 7), com os arquivos do ramo do PR, antes do merge: rodar o bloco 11 de `time_agentes/conferir_labdame.sql`, uma consulta de cada vez, e conferir o esperado (11a: 0 linhas; 11b: `false`; 11c: `true`); aplicar `supabase/migrations/20261215g_time_agentes_familia.sql` no SQL Editor (rodar o 10b: nove agentes com `familia`, Cientista de dados com `fator` e `familia` vazios, fatores ainda os antigos); aplicar `time_agentes/catalogo_agentes.sql` (10a e 10b: os dez com `familia` e fatores 60, 40 e 50). A migration vai **antes** do arquivo: na ordem trocada, a aplicação do arquivo falha sem gravar nada ("os campos têm de ser exatamente ..."). Nada a publicar na `ta-aviso`. O merge (páginas) vem depois.
