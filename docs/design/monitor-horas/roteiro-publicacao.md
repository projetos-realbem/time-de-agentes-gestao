# Roteiro de publicação: catálogo de agentes, faixa de 30 dias e 10 posições na TV

DevOps, 18/12/2026. Para o dono do painel, que é quem publica. Nenhum agente roda estes passos: todos tocam produção.

Fontes: `contrato.md`, seção 6.3; `time_agentes/LEIAME.md`, passo 14; `parecer-qa.md` (Reconferência) e `parecer-seguranca-codigo.md` ("Condições para produção").

> **Nota de 21/12/2026.** Este roteiro é o da entrega da migration `f` (catálogo de agentes). A entrega seguinte, do campo `familia` e dos fatores por família de entrega (migration `g`, ADR 0005), tem a ordem de aplicação em `docs/design/fatores/contrato-familia.md`, seção 7: conferência (bloco 11 de `conferir_labdame.sql`), migration `g`, arquivo do catálogo (a estimativa muda aqui), conferência do bloco 12 e só então o merge à mão. Não há função a publicar nessa entrega. Os cuidados gerais daqui continuam valendo (cópia de segurança, SQL Editor, merge à mão).

## Antes de começar

**Por que a ordem importa.** As páginas novas (TV e gestão) só funcionam com o banco novo. O banco novo, por outro lado, funciona com as páginas antigas. Por isso o banco vai primeiro, a função `ta-aviso` em seguida e as páginas por último. Se as páginas forem antes, a TV e a gestão ficam na tela de erro até o banco ser atualizado.

**Um PR só.** O contrato previa dois PRs, um do banco e outro das páginas. Esta entrega está num PR só, e o merge publica as páginas na hora, porque o GitHub Pages publica a pasta `docs/` do `main`. Então os passos 1 a 5 usam os arquivos **do ramo do PR**, antes do merge. O merge é o passo 6.

**O que ter em mãos:**

- acesso ao SQL Editor do projeto `labdame` no Supabase;
- o terminal com o Supabase CLI e login feito (`supabase login`), e o Docker aberto, porque o `deploy` usa o Docker para empacotar a função;
- uma cópia do ramo do PR no computador:
  ```bash
  git fetch origin
  git switch claude/agent-monitor-info-ed3cdf
  git pull
  ```
- login de administrador na gestão, com o segundo fator.

**Antes do passo 2, confira a cópia de segurança do banco.** No Supabase, abra *Database › Backups* e veja se existe uma cópia de hoje ou de ontem. Atenção: a restauração vale para o **projeto inteiro** e desfaz também o que aconteceu no Lab Dame e no My Notes depois da cópia. Por isso ela é o último recurso, não o jeito normal de voltar atrás. O plano do projeto define se há cópia diária e por quantos dias ela fica guardada: **a confirmar** no painel.

**Escolha uma hora de pouco uso.** Entre o passo 5 e o passo 6, a TV antiga não conta as execuções de agente fora do catálogo. Fora isso, nada muda para quem usa.

---

## Passo 1. Conferência antes da migration (bloco 9, só leitura)

**O que fazer.** Abra `time_agentes/conferir_labdame.sql`, copie só o **bloco 9** (de `-- 9. Antes da migration f` até antes de `-- 10.`), cole no SQL Editor e rode. O SQL Editor mostra só o resultado da última consulta. Então rode uma consulta de cada vez: selecione o trecho e use "Run selected".

**Resultado esperado:**

| Consulta | Esperado | Se não bater |
|---|---|---|
| 9a (código fora dos dez) | **0 linhas** | **Pare.** A migration falharia (a chave nova exige que todo código esteja no catálogo). Chame o Dev Backend com a lista que apareceu |
| 9b (regras que serão trocadas) | **3 linhas**: a regra de `execucoes` e a de `execucoes_mensal` (as duas com `_agentes()`), e `contadores_chave_check` sem a palavra `pendente` | Se `pendente` já aparecer, a migration já foi aplicada: pule para o passo 3 |
| 9c (nada da migration f existe) | primeira consulta com **0 linhas**; segunda com **`true`** | Se aparecer `agentes`, `vitrine_foto` ou `catalogo_aplicacoes`, ou se vier `false`, a migration já foi aplicada, inteira ou em parte: pare e chame o Dev Backend |
| 9d (o que a migration usa) | **8 linhas, todas `true`** | **Pare.** Falta uma migration anterior (`a` a `e`) |

**Como voltar atrás.** Não há o que voltar: o bloco só lê.

## Passo 2. Aplicar a migration `f` no SQL Editor

**O que fazer.** No terminal, na pasta do ramo do PR:
```bash
pbcopy < supabase/migrations/20261215f_time_agentes_catalogo.sql
```
Cole tudo no SQL Editor (papel `postgres`, o padrão) e rode uma vez.

**Como verificar.** O SQL Editor responde sem erro ("Success. No rows returned" ou o resultado da última linha). A migration é **uma transação só** (`begin` ... `commit`): ou entra inteira, ou nada entra. Rode de novo o **9c**: agora a primeira consulta mostra as 3 tabelas e a segunda dá `false`.

**Se der erro.** Nada foi gravado. Copie a mensagem e chame o Dev Backend. Não tente consertar à mão.

**Como voltar atrás.** Não há migration de volta, e o contrato (6.3) diz que ela não precisa ser desfeita: as páginas antigas e a `ta-aviso` antiga funcionam com o banco novo. **O que não tem volta simples:** a lista fixa `_agentes()` sai, entra a chave estrangeira e as três tabelas novas são criadas. Desfazer exigiria um SQL de volta escrito e testado pelo Dev Backend, ou a cópia de segurança, que desfaz o projeto inteiro.

## Passo 3. Aplicar `time_agentes/catalogo_agentes.sql`

**O que fazer.**
```bash
pbcopy < time_agentes/catalogo_agentes.sql
```
Cole no SQL Editor e rode.

**Como verificar.** A resposta é uma linha com `{"itens": 10, "resumo": "..."}`. Anote o resumo, porque ele vai no comentário do PR (passo 6).

**Se der erro.** O arquivo é conferido inteiro antes de gravar. Com erro, nada é gravado. Chame o Dev Backend.

**Como voltar atrás.** A migration já gravou os mesmos dez agentes. O arquivo só confirma a lista e registra a aplicação. Aplicar o mesmo arquivo de novo não muda nada. Nenhum agente pode sair da lista: para tirar um agente das telas, use `"ciclo": "aposentado"` num PR.

## Passo 4. Conferência depois (bloco 10, só leitura)

**O que fazer.** Rode cada consulta do **bloco 10** de `conferir_labdame.sql`.

**Resultado esperado:**

| Consulta | Esperado |
|---|---|
| 10a (última aplicação) | 1 linha com `itens = 10` e o **mesmo resumo** do passo 3 |
| 10b (catálogo) | 10 linhas, na ordem do fluxo (Product Owner, Cientista de dados, Go-to-market, Arquiteto, UX/UI, Dev Backend/DBA, Dev Frontend, ...), todas com `situacao = aprovado`, `dono` e `versao` vazios e `fator` vazio só no Cientista de dados |
| 10c (pendentes) | **0 linhas**: a `ta-aviso` antiga ainda recusa código fora dos dez |
| 10d (foto) | 1 linha com `corte` preenchido (a migration já gravou a primeira foto) |

Se algo não bater, **pare antes do passo 5** e chame o Dev Backend. Até aqui, quem usa não vê diferença nenhuma.

## Passo 5. Publicar a função `ta-aviso`

**O que fazer.** No terminal, na raiz do ramo do PR (a pasta que contém `supabase/`):
```bash
supabase functions deploy ta-aviso --project-ref gcdrjkqexfbuenpkvovo
```
É o mesmo formato que o LEIAME usa nos comandos da `ta-aviso`. Publique sempre **pelo nome**: sem o nome, o comando publica todas as funções, inclusive a `ta-backlog`. O `supabase/config.toml` já traz `verify_jwt = false` para a `ta-aviso`. No Supabase CLI 3.x, `--project-ref` continua aceito, e o nome novo da opção é `--remote=gcdrjkqexfbuenpkvovo` (conferido no CLI 3.5.0 local em 18/12/2026). Os segredos `TA_AVISO_CHAVE` e `TA_AVISO_SAL` já existem e não mudam.

**Como verificar:**

1. `supabase functions list --project-ref gcdrjkqexfbuenpkvovo`: a `ta-aviso` aparece com a versão nova e a hora de agora.
2. Chamada sem chave, que não grava nada:
   ```bash
   curl -s -X POST https://gcdrjkqexfbuenpkvovo.supabase.co/functions/v1/ta-aviso; echo
   ```
   Esperado: `{"resultado":"recusado","motivo":"chave"}`. Essa resposta vem da própria função e mostra que ela está no ar e que o Supabase não está exigindo login na frente dela. Se a resposta for uma mensagem do Supabase sobre "authorization" ou "JWT", a verificação de login ficou ligada: publique de novo com `--no-verify-jwt` no fim do comando. **A confirmar** na primeira publicação: se o `deploy` lê o `verify_jwt` do `config.toml`.
3. No próximo uso de um agente por qualquer pessoa, a execução aparece na gestão, aba Fluxo, como sempre.

**Como voltar atrás.** Publique a versão anterior, que está no `main`:
```bash
git switch main && git pull
supabase functions deploy ta-aviso --project-ref gcdrjkqexfbuenpkvovo
git switch claude/agent-monitor-info-ed3cdf
```
A `ta-aviso` antiga funciona com o banco novo: volta a recusar código fora dos dez, como antes. Em emergência (abuso, chave vazada), o interruptor do LEIAME para todos os avisos na hora: `supabase secrets unset TA_AVISO_CHAVE --project-ref gcdrjkqexfbuenpkvovo`.

## Passo 6. Confirmar no PR e fazer o merge (publica as páginas)

**O que fazer:**

1. Comente no PR: "Passos 1 a 5 do roteiro feitos em produção em dd/mm/aaaa hh:mm; resumo do catálogo: `<resumo do passo 3>`; `ta-aviso` publicada". O contrato (6.3, passo 4) pede essa confirmação no próprio PR antes da aprovação.
2. Confira que o **ADR 0003** já registra a sua decisão sobre o risco B1, com a data. É a condição 2 do parecer da Segurança.
3. Faça o merge **à mão**. O merge automático não deve ser ligado.

**Como verificar:**

1. Na aba *Actions* do repositório, o fluxo **pages-build-deployment** termina em verde, normalmente em 1 a 2 minutos.
2. Abra `https://projetos-realbem.github.io/time-de-agentes-gestao/monitor.html` e recarregue (Cmd+Shift+R). Deve aparecer a grade com 10 cartões e o total do time. A faixa "Últimos 30 dias" só aparece com a atividade ligada (passo 7).
3. **A TV precisa ser recarregada** (F5 ou desligar e ligar o navegador). A página aberta lê os números a cada 30 s, mas continua com o programa antigo até recarregar.
4. Abra a gestão, recarregue e confira a aba Fluxo: a estimativa aparece e não há cartão "Agente fora da lista desta página".

**Como voltar atrás.** No PR já mesclado, use o botão **Revert**. Ele cria um PR de volta; faça o merge desse PR. O GitHub Pages volta às páginas antigas, que funcionam com o banco novo. O banco e a `ta-aviso` não precisam voltar.

## Passo 7. Ligar a atividade na vitrine (decisão do dono, BL-030)

**Decisão registrada em 18/12/2026:** o dono aceitou o risco B1 do parecer de Segurança do código e quer a atividade **ligada já nesta publicação**. O risco: quem tem a chave de envio pode mandar duas execuções falsas para isolar, na TV, a duração e o resultado da execução de outra pessoa. Com poucas máquinas enviando, os números públicos ficam mais fáceis de ligar a quem rodou.

**O que fazer.** Na gestão, como administrador: *Administração › Projetos e vitrine › "Atividade dos agentes na vitrine pública"*, mude o botão para **Sim** e confirme. Assim a mudança fica registrada no Registro de acessos (`adm_vitrine_atividade`).

**Como verificar:**

1. A gestão mostra o aviso "Atividade dos agentes ligada na vitrine pública".
2. No SQL Editor (só leitura):
   ```sql
   select vitrine_ligada from time_agentes.atividade_config;             -- esperado: true
   select time_agentes_api.vitrine() ? 'atividade' as atividade_publicada; -- esperado: true
   ```
3. Na TV (recarregada), os cartões mostram "Parado" ou "Rodando" e o número de hoje, no lugar de "—", e aparece a faixa "Últimos 30 dias". As horas aparecem como "—" enquanto houver menos de 10 execuções concluídas no período, e os números de 30 dias só mudam na hora cheia, quando pelo menos 3 execuções terminaram desde a última mudança.

**Como desligar, se precisar.** O mesmo botão, em **Não**. Em emergência, sem acesso à gestão, rode no SQL Editor:
```sql
update time_agentes.atividade_config set vitrine_ligada = false where id;
```
Esse caminho **não** fica no Registro de acessos: anote a data e o motivo fora do painel. Desligar tira a chave `atividade` da vitrine na leitura seguinte. O que a TV já mostrou não tem como ser desfeito.

---

## Se a ordem for trocada

| O que aconteceu | Efeito | O que fazer |
|---|---|---|
| Merge do PR (páginas) antes da migration | **A TV e a gestão ficam na tela de erro** ("sem catálogo"). Elas exigem o `catalogo`, que só existe no banco novo, e não têm lista de reserva, por regra | Fazer os passos 1 a 4 na hora, ou reverter o PR (passo 6) |
| `ta-aviso` nova antes da migration | O banco antigo recusa código fora dos dez, como hoje. Nada é gravado de errado | Seguir os passos 2 a 4 |
| Migration sem o arquivo do catálogo | Nada visível (a migration já grava os dez), mas o 10a fica vazio e a aplicação não fica registrada | Rodar os passos 3 e 4 |
| Migration sem a conferência do bloco 9, com código fora dos dez no banco | A migration falha inteira e nada é gravado | Fazer o passo 1 e chamar o Dev Backend |
| Atividade ligada antes do merge | A TV antiga passa a mostrar quem está rodando e as execuções de hoje dos dez (sem a faixa de 30 dias). O risco aceito vale do mesmo jeito | Nenhuma ação, se a decisão já foi registrada |

## Depois da publicação (painéis do GitHub; não seguram esta entrega)

1. **Ligar a proteção do `main`.** Hoje o repositório tem uma regra chamada "main" em *Settings › Rules › Rulesets*, mas ela está **desativada** (`enforcement: disabled`) e sem ramo alvo (conferido pela API em 18/12/2026). Na prática, o `main` aceita push direto, e o LEIAME diz o contrário. O que fazer: abrir a regra, em *Target branches* incluir o ramo padrão, mudar *Enforcement status* para **Active** e manter "Require a pull request before merging", "Block force pushes" e "Restrict deletions". Motivo: sem isso, um push direto no `main` publica as páginas sem revisão.
2. **Ligar os testes no PR** (opcional, recomendado). Hoje nada roda sozinho: os testes só rodam no computador de quem desenvolve. A proposta está em `docs/design/monitor-horas/ci-proposta.yml`. Para ativar, abra um PR que copia o arquivo para `.github/workflows/testes.yml`. Quando ele passar uma vez, inclua em *Require status checks to pass*, na regra do `main`, os três nomes: "Testes de banco (Postgres 16)", "Testes das funções e do leitor" e "Testes de tela (Playwright, Supabase simulado)". Motivo: assim nenhum PR entra com teste vermelho. Custo: zero, porque o repositório é público (ver `descricao-pr.md`).
3. **Revisor obrigatório para a lista de agentes (BL-032).** Crie `.github/CODEOWNERS` com a linha `/time_agentes/catalogo_agentes.sql` seguida do seu login no GitHub e ligue, na regra do `main`, "Require review from Code Owners". Motivo: o banco não sabe distinguir uma área de um nome de pessoa, e quem barra um nome de pessoa no campo dono é a revisão do PR.
