# Time de agentes: gestão

Backlog central dos projetos (fase 1) e, depois, a atividade dos agentes (fase 2), no projeto Supabase `labdame`, em schemas próprios (`time_agentes`, fechado, e `time_agentes_api`, só funções). Nada aqui muda o Lab Dame nem o My Notes.

- Como funciona, como testar e o que fazer antes de aplicar: [`time_agentes/LEIAME.md`](time_agentes/LEIAME.md)
- Migrations: `supabase/migrations/`; função de recebimento da cópia do backlog: `supabase/functions/ta-backlog/`
- Leitor do `docs/backlog.md` (copiado em cada repositório de projeto): `time_agentes/leitor/`
- Testes de banco: `supabase/tests/time_agentes/rodar.sh` (Docker local)
- Página de gestão (backlog central, fase 1; atividade dos agentes, fase 2): `docs/`, publicada pelo GitHub Pages a partir da pasta `docs/` da `main` em https://projetos-realbem.github.io/time-de-agentes-gestao/ (só depois do gate de segurança da tela, G7)
- Testes de tela da página: `testes-tela/` (`npm ci && npx playwright test`; usa o Chrome instalado; o Supabase é simulado e nada sai para a rede)

## Página de gestão: atividade dos agentes (fase 2)

Para quem tem o papel "Gestor da ferramenta" (`ve_atividade`) e para o administrador do painel, a visão geral ganha as abas **Backlog · Fluxo · Registro**. Para os demais nada muda: as abas não aparecem e `#/fluxo` e `#/registro` levam à visão geral. Quem não tem projeto, só o papel de gestor, abre direto no Fluxo.

- **Fluxo:** quem está rodando agora, os dez agentes em cartões na ordem do fluxo de trabalho (o cartão leva ao Registro filtrado pelo agente), números por projeto, alertas de envio (limite de volume por hora, teto diário de execuções novas com texto próprio, dias sem aviso; nunca dizem quem) e totais por mês (só ao clicar). Atualiza sozinho a cada 30 segundos enquanto a aba está aberta e visível (`atividade_resumo` com `p_atualizacao = true`); para com a aba do navegador escondida e ao sair do Fluxo. Depois de 15 minutos sem interação na página (tecla, clique ou toque, roda do mouse, foco), pausa e mostra "Atualização automática pausada por inatividade" com o botão "Retomar"; qualquer interação também retoma. O botão "Atualizar" e a troca de período consultam na hora, pausado ou não.
- **Horas de uma squad humana (estimativa):** duração das execuções concluídas × fator do papel (Product Owner 22, QA 31, Dev Backend 36, Dev Frontend 52, Segurança/LGPD 60, Arquiteto 63, DevOps 75, UX/UI 80, Go-to-market 115; Cientista de dados sem fator, fora da soma). Estimativa, não medição; serve para dimensionar o uso da ferramenta, não para avaliar pessoas. Os fatores ficam em `AGENTES` no `docs/app.js`. Nunca é calculada por apelido.
- **Registro:** cada execução, da mais recente para a mais antiga, 100 por vez ("Mostrar mais 100"), com filtros de período, agente, projeto, situação e apelido. Sem o filtro de apelido, a lista não tem a coluna "Apelido" (o banco não manda o apelido e a página não mostraria nem se viesse). O apelido é digitado e comparado exato (sem diferença de maiúsculas); com ele, aparece a coluna "Apelido", a página é sempre de 100 e não há nenhuma contagem. A lista de projetos do filtro vem da própria resposta das execuções (`projetos_90_dias`), então funciona também para quem abre `#/registro` direto. O administrador apaga as execuções de um apelido, a pedido do titular, redigitando o apelido. Não há exportação.
- **Nenhuma visão por pessoa:** nenhum total, taxa, ordenação ou gráfico por apelido. O apelido só aparece no campo de filtro e, com o filtro aplicado, na coluna "Apelido" do Registro; nunca no endereço, no título da aba ou no console. Aviso fixo nas duas abas: os registros vêm das máquinas sem prova de autoria.
- **Administração:** papel "Gestor da ferramenta" nos papéis do membro (com confirmação ao ligar), "Pastas do projeto" no cadastro do projeto (uma por linha; uma pasta só pode estar em um projeto) e o liga/desliga da atividade na vitrine pública em "Projetos e vitrine" (o estado vem de `adm_projetos().vitrine_atividade`; sem o campo, a página consulta a `vitrine()` pública).
- Sem nenhuma execução ainda, as abas explicam como ligar o envio (ligar na configuração do plugin, colar a chave de envio recebida de um administrador e escolher um apelido; o endereço vai fixo no gancho) e apontam para a seção "Painel de atividade" do README do plugin `time-de-produto`.

## Página de gestão: regras que não mudam sem o agente de Segurança

- `docs/index.html`, `docs/app.css`, `docs/app.js` e `docs/config.js`, sem script nem estilo no HTML. A política de conteúdo (CSP) está na primeira linha do `<head>` e aponta para cada arquivo pelo endereço completo; arquivo novo de script ou estilo precisa entrar nela.
- Imagens: só `data:` (QR do autenticador) e as duas logos da Realbem (`docs/marca/realbem-claro.png` e `realbem-escuro.png`), liberadas em `img-src` pelo endereço exato, nunca `'self'` (a origem é dividida com o Lab Dame).
- Sessão só na memória da aba (`persistSession: false`, `storageKey: 'ta-gestao'`); nada em `localStorage`, `sessionStorage`, IndexedDB ou cookies. Os testes de tela conferem isso e a ausência de violação da CSP em todo teste.
- `docs/config.js` tem o endereço do projeto e a chave pública (anon). Nunca a chave secreta.
- supabase-js servido do próprio repositório, versão fixa: `docs/vendor/supabase-js-2.120.0.js` (cópia de `@supabase/supabase-js@2.120.0/dist/umd/supabase.js`, igual à do npm e à do jsDelivr), com SRI `sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV`, conferido em 15/12/2026. Atualizar a versão é PR próprio: trocar o arquivo, o nome no `index.html` e na CSP, e o resumo (`openssl dgst -sha384 -binary arquivo | openssl base64 -A`).

Mudanças só por PR na `main`. Nenhum segredo, chave ou dado pessoal neste repositório.
