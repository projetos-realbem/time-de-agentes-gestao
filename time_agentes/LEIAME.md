# Time de agentes, fase 1: backlog central

Terceiro sistema no projeto Supabase `labdame`, ao lado do Lab Dame (`public`) e do My Notes (`mynotes`). Não muda nenhuma tabela, função ou policy deles. Desenho: `painel-automatico-v2.md`, o parecer de Segurança da v2 (condições N1 a N7) e o parecer do gate OWASP da fase 1, no repositório do plugin `time-de-produto`.

## Onde o código mora

No repositório `projetos-realbem/time-de-agentes-gestao` (público; `main` protegida, mudança só por PR), não no repositório do Lab Dame. Nada aqui é segredo: a segurança está no banco. Estrutura:

```
supabase/migrations/20261215a_time_agentes_estrutura.sql
supabase/migrations/20261215b_time_agentes_funcoes.sql
supabase/migrations/20261215c_time_agentes_contrato_tela.sql
supabase/migrations/20261215d_time_agentes_numeros.sql
supabase/functions/ta-backlog/          (função e testes)
supabase/config.toml                    (só o bloco [functions.ta-backlog])
supabase/tests/time_agentes/            (testes de banco)
time_agentes/                           (leitor, workflow de exemplo, conferência, este LEIAME)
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
| Função de recebimento (confere o token OIDC do GitHub; sem dependência externa) | `supabase/functions/ta-backlog/` |
| Leitor do `docs/backlog.md` (roda na automação do GitHub) | `time_agentes/leitor/ler_backlog.py` |
| Workflow de exemplo para um repositório de projeto (não instalado) | `time_agentes/workflow-exemplo/sincronizar-backlog.yml` |
| Conferência só de leitura no projeto, antes de aplicar | `time_agentes/conferir_labdame.sql` |
| Testes de banco (Docker local) | `supabase/tests/time_agentes/` |

## Regras que valem nos dois lados (leitor e banco)

- **Item de segurança:** grupo de segurança/LGPD/riscos a vigiar, ou palavra da lista em qualquer campo de texto (título, detalhe, origem, situação, motivo da prioridade, depende de, referência, prazo, concluído em). Na dúvida, é segurança. Mudar a lista nos dois arquivos (`PALAVRAS_SEG` no leitor e `time_agentes._tem_palavra_seg` no banco).
- **Quem não lê segurança** não vê nada que permita contar itens de segurança: o diário mostra só os números dos itens normais, o motivo "repositório público com item de segurança" aparece como `conteudo_recusado`, o alerta de itens sumidos considera só os normais e a vitrine não mostra o identificador do item.
- **E-mail em texto:** só os domínios reservados da RFC 2606 (`example.com/.net/.org`, `.example`, `.test`, `.invalid`, `.localhost`). Qualquer outro recusa o arquivo inteiro.
- **Quem decide:** `TA_DONO_DO_BACKLOG` é obrigatório; o nome (com o sobrenome) vira "usuário".

## Retenção (decidida em 15/12/2026)

Diário de sincronizações e histórico do backlog: 12 meses. Registro de acessos: 180 dias. Tokens usados (`jti`): apagados depois de vencer. A limpeza roda sozinha a cada recebimento (`time_agentes._limpar`); o gatilho de "só inclusão" só deixa apagar o que passou do prazo. Recusas de quem não é membro somam numa linha por login a cada 10 minutos.

## Rodar os testes (só local)

```bash
# banco: container postgres:16 local; cria e apaga só bancos cujo nome começa com labdame_ta
TA_PG_CONTAINER=<nome do container> bash supabase/tests/time_agentes/rodar.sh
# leitor
python3 -m unittest discover -s time_agentes/leitor -v
# função (Node 23.6 ou mais novo; o index.ts roda com Deno simulado)
node --test supabase/functions/ta-backlog/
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

## Regra para migrations futuras nestes schemas

O Postgres dá `EXECUTE` a `PUBLIC` em toda função nova, e `alter default privileges in schema` não tira esse padrão (é global). Toda migration que criar função em `time_agentes` ou `time_agentes_api` termina com `select time_agentes._fechar();` e repete as liberações (`grant execute ...`) que quiser manter. O teste `10_portas_fechadas` varre as funções e falha se sobrar porta aberta.

## Antes de aplicar no projeto `labdame` (nada disso foi feito)

1. Condições do parecer que não são código: C3/N5 (organização, administradores com duas etapas, região, DPA), N7 (aceite escrito do risco R4), verificação em duas etapas (TOTP) habilitada no Auth do projeto.
2. Criar o repositório e mover o código para lá (feito em 15/12/2026).
3. Rodar `time_agentes/conferir_labdame.sql` no projeto (só leitura) e conferir o esperado de cada bloco.
4. Aplicar as migrations `a`, `b`, `c` e `d`, em ordem, no SQL Editor (papel `postgres`), com o "ok" do dono do painel.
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
