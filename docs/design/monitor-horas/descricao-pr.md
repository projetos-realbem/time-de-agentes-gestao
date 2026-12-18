# Monitor: catálogo de agentes, faixa "Últimos 30 dias", 10 posições na TV e aviso de agente não cadastrado

> **Não fazer o merge antes dos passos 1 a 5 do [roteiro de publicação](https://github.com/projetos-realbem/time-de-agentes-gestao/blob/claude/agent-monitor-info-ed3cdf/docs/design/monitor-horas/roteiro-publicacao.md).** O merge publica as páginas na hora (GitHub Pages, `main:/docs`), e as páginas novas ficam na tela de erro com o banco antigo.

## O que muda

**Banco** (`supabase/migrations/20261215f_time_agentes_catalogo.sql`, migration nova, uma transação só)
- A lista dos agentes sai do código (`_agentes()`, `validar.ts`, `monitor.js` e `app.js`) e passa a ficar num catálogo: a tabela fechada `time_agentes.agentes`. A fonte única é o arquivo `time_agentes/catalogo_agentes.sql`, que só muda por PR (ADR 0001). Campos de governança: ciclo (`piloto`, `aprovado`, `aposentado`), dono (área) e versão. Nenhum deles sai na vitrine pública.
- Um agente que ainda não está no catálogo deixa de ser recusado: o banco guarda a execução como **pendente**, no máximo 5 ao mesmo tempo, conta nos totais e a gestão avisa (ADR 0002). Para descartar um pendente, o administrador roda `_pendente_descartar` no SQL Editor.
- A estimativa de horas de squad humana passa a ser calculada no banco (ADR 0003). Agente sem fator fica fora da estimativa (ADR 0004).
- `vitrine()` ganha `catalogo`, `outros`, `periodo_30d` e `ordem_30d`. Os números de 30 dias vêm de uma **foto**, que só avança na hora cheia e só se pelo menos 3 execuções terminaram com duração desde a foto anterior.
- `ta-aviso` (`validar.ts`): deixa de usar a lista fixa e passa a conferir o formato do código, com a mesma expressão do banco. Um teste compara as duas.

**Páginas** (`docs/monitor.*`, `docs/app.*`)
- TV: faixa "Últimos 30 dias" com cinco números, grade com 10 posições fixas, "● N rodando fora da tela", total do time e rodapé em duas linhas quando há agente fora do catálogo.
- Gestão: estimativa que vem pronta do banco, faixa e cartão de agente não cadastrado, comando de descarte com botão "Copiar" (só para o administrador) e texto para papel sem fator.

**Documentos:** ADRs 0001 a 0004, `docs/design/monitor-horas/` (requisitos, contrato, mockups, pareceres, roteiro, proposta de CI), LEIAME (passo 14 e a seção do catálogo), README (o texto do que a vitrine publica) e backlog.

## Evidências de teste

Todos rodados localmente. Nada rodou contra produção, e **o repositório ainda não tem CI** (ver "CI" abaixo).

| Suíte | QA, reconferência de 18/12/2026 | DevOps, nova rodada em 18/12/2026 |
|---|---|---|
| Banco: `supabase/tests/time_agentes/rodar.sh` (postgres:16 descartável) | 14 arquivos, **518 casos, todos passaram** (97: 73; 98: 12) | 518 de 518 (Postgres 16.16) |
| `node --test supabase/functions/ta-aviso/` | **35 de 35** | 35 de 35 (Node 26.14.0) |
| `node --test supabase/functions/ta-backlog/` | (não mudou) | 34 de 34 |
| Leitor: `python3 -m unittest discover -s time_agentes/leitor` | (não mudou) | 31 de 31 |
| Playwright (`testes-tela/`, Supabase simulado) | **213 passaram**, 0 falhas, nenhum `test.fail` | 213 passaram (Playwright 1.66.0, Chrome) |

Também da revisão do QA: sabotagens de propósito no banco descartável e no CSS (os testes acusaram), prova manual com duas sessões da trava do limite de 5 pendentes e da corrida "descarte durante um início" e capturas de pior caso em 1920×1080 e 1366×768, nos temas claro e escuro. Segurança e LGPD: gate OWASP Top 10:2025 aprovado com ressalvas, sem achado crítico, alto ou médio.

Pareceres: [QA](https://github.com/projetos-realbem/time-de-agentes-gestao/blob/claude/agent-monitor-info-ed3cdf/docs/design/monitor-horas/parecer-qa.md) (aprovado com ressalvas, sem bloqueio, ver "Reconferência") e [Segurança e LGPD](https://github.com/projetos-realbem/time-de-agentes-gestao/blob/claude/agent-monitor-info-ed3cdf/docs/design/monitor-horas/parecer-seguranca-codigo.md) (aprovado com ressalvas).

## Riscos aceitos e pendências conhecidas

- **B1, aceito pelo dono em 18/12/2026 (BL-030).** Quem tem a chave de envio pode mandar duas execuções falsas para completar as 3 da foto e isolar, na TV, a duração e o resultado da execução de outra pessoa. A Segurança classificou o risco como baixo: exige a chave, intenção e a hora certa, e deixa rastro por 90 dias. O dono **aceitou o risco e decidiu ligar a atividade na vitrine já nesta publicação** (roteiro, passo 7). Falta registrar a decisão com a data no ADR 0003, que é a condição 2 do parecer de Segurança (Arquiteto).
- A duração de uma execução continua dedutível por quem observa a TV (quem está rodando agora), como antes desta entrega. O README diz isso.
- B2: a recusa do sexto pendente soma nos contadores de volume. É o comportamento mais seguro; só a documentação muda.
- B3: o descarte de um pendente não deixa registro no banco (BL-031).
- B4: "dono é área, não pessoa" depende só da revisão do PR (BL-032; lista abaixo).
- B5: a corrida "descarte durante um início" foi provada só à mão, pelo QA (evidência no parecer).
- QA: D2-resíduo (uma frase de recusa sem a vírgula na data; decisão do PO) e D4 (número sem separador de milhar no rodapé da TV, acima de 999; Dev Frontend). Os dois são baixos.
- O texto da janela "Ligar a atividade na vitrine pública?" na gestão ainda descreve só "rodando agora" e "execuções de hoje", sem os números de 30 dias (PO e Dev Frontend avaliam).
- Não verificado: o Supabase real (agrupamento, API), TV e leitor de tela reais, e o gancho do plugin, que está em outro repositório e pode mandar agentes como `general-purpose`, ocupando os 5 lugares de pendente.
- Pendências anteriores que esta entrega não resolve: região e DPA do Supabase (C3/N5) e o inventário de dados pessoais.

## Ordem de publicação

Passo a passo, com a forma de verificar e de voltar atrás em cada etapa: **[roteiro-publicacao.md](https://github.com/projetos-realbem/time-de-agentes-gestao/blob/claude/agent-monitor-info-ed3cdf/docs/design/monitor-horas/roteiro-publicacao.md)**. Resumo (contrato 6.3; LEIAME, passo 14):

1. Bloco 9 de `time_agentes/conferir_labdame.sql` (só leitura; o 9a precisa dar 0 linhas).
2. Migration `f` no SQL Editor.
3. `time_agentes/catalogo_agentes.sql` no SQL Editor (anotar o resumo).
4. Bloco 10 (10a com o mesmo resumo; 10c com 0 linhas).
5. `supabase functions deploy ta-aviso --project-ref gcdrjkqexfbuenpkvovo`.
6. Comentar neste PR que os passos 1 a 5 foram feitos (data, hora e resumo) e **só então** fazer o merge, à mão.
7. Ligar a atividade na vitrine (Administração › Projetos e vitrine) e recarregar a TV.

**Para voltar atrás:** reverter este PR basta, porque o banco novo serve as páginas antigas. A migration `f` não precisa ser desfeita.

- [ ] Passos 1 a 5 feitos em produção (data, hora e resumo do catálogo no comentário)
- [ ] Decisão do B1 registrada no ADR 0003, com a data

## CI

O repositório ainda não roda testes no PR. O único fluxo do GitHub Actions é o `pages-build-deployment`, que publica `docs/`. Há uma proposta, **não ativada**, em `docs/design/monitor-horas/ci-proposta.yml`: três jobs em paralelo (banco, funções e tela) chamando os mesmos comandos do LEIAME, sem segredo e só com permissão de leitura. Para um repositório público, o custo é zero.

## Lista de revisão de PR que muda `time_agentes/catalogo_agentes.sql`

Vale para este PR e para todo PR futuro do catálogo (B4/BL-032). Quem revisa é o dono do painel.

- [ ] **O campo `dono` é uma ÁREA** (por exemplo "Produto", "Tecnologia"), **nunca o nome de uma pessoa**. O repositório é público, e um nome que entre fica no histórico do Git mesmo depois de corrigido, o que passa a exigir avaliação do encarregado de dados.
- [ ] Nenhum agente que já está no banco saiu da lista. Para tirar um agente das telas, use `"ciclo": "aposentado"`.
- [ ] `ciclo` é `piloto`, `aprovado` ou `aposentado`. `versao` segue o formato `1.2.3` ou é `null`.
- [ ] `fator` foi definido pelo Cientista de dados ou é `null` (fica sem estimativa). Valor maior que 0 e até 1000, com até 2 casas.
- [ ] `nome` tem até 24 caracteres, sem palavra com mais de 14; `apoio` tem até 30 (orientação para a TV).
- [ ] `codigo` em minúsculas, com hífen, de 2 a 40 caracteres. Se o código já aparece como pendente (bloco 10c ou faixa "Agente ainda não cadastrado"), confira a data e a quantidade de execuções. Se não baterem com o lançamento do agente, descarte o pendente **antes** de aplicar.
- [ ] A posição na lista é a ordem do fluxo nas telas.
- [ ] Depois do merge: aplicar o arquivo no SQL Editor e conferir o bloco 10a (o resumo muda só se a lista mudou).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
