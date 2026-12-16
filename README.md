# Time de agentes: gestão

Backlog central dos projetos (fase 1) e, depois, a atividade dos agentes (fase 2), no projeto Supabase `labdame`, em schemas próprios (`time_agentes`, fechado, e `time_agentes_api`, só funções). Nada aqui muda o Lab Dame nem o My Notes.

- Como funciona, como testar e o que fazer antes de aplicar: [`time_agentes/LEIAME.md`](time_agentes/LEIAME.md)
- Migrations: `supabase/migrations/`; função de recebimento da cópia do backlog: `supabase/functions/ta-backlog/`
- Leitor do `docs/backlog.md` (copiado em cada repositório de projeto): `time_agentes/leitor/`
- Testes de banco: `supabase/tests/time_agentes/rodar.sh` (Docker local)
- Página de gestão (backlog central, fase 1): `docs/`, publicada pelo GitHub Pages a partir da pasta `docs/` da `main` em https://projetos-realbem.github.io/time-de-agentes-gestao/ (só depois do gate de segurança da tela, G7)
- Testes de tela da página: `testes-tela/` (`npm ci && npx playwright test`; usa o Chrome instalado; o Supabase é simulado e nada sai para a rede)

## Página de gestão: regras que não mudam sem o agente de Segurança

- `docs/index.html`, `docs/app.css`, `docs/app.js` e `docs/config.js`, sem script nem estilo no HTML. A política de conteúdo (CSP) está na primeira linha do `<head>` e aponta para cada arquivo pelo endereço completo; arquivo novo de script ou estilo precisa entrar nela.
- Imagens: só `data:` (QR do autenticador) e as duas logos da Realbem (`docs/marca/realbem-claro.png` e `realbem-escuro.png`), liberadas em `img-src` pelo endereço exato, nunca `'self'` (a origem é dividida com o Lab Dame).
- Sessão só nesta aba (decisão de 16/12/2026): `persistSession: true` com o `sessionStorage` da aba, numa chave só (`storageKey: 'ta-gestao'`), só com a sessão do Supabase. Sobrevive ao F5 e acaba quando a aba é fechada. Nada em `localStorage`, cookies, IndexedDB, Cache Storage ou service worker, e nada além da sessão no `sessionStorage` (filtros, rota e projeto ficam na memória).
  - Depois do F5, a sessão guardada passa pela mesma decisão de depois da senha, conferida no servidor (`listFactors` consulta o login): só `aal2` volta direto à rota; `aal1` pede o código; vencida ou recusada volta à entrada e apaga a chave; sem conexão, mostra "Tentar de novo" e "Sair". O banco continua recusando `aal1` de todo jeito.
  - A chave é apagada em "Sair" (mesmo sem internet), na janela "A sua sessão terminou", em erro de sessão, em "Voltar" e "Cancelar o cadastro". Em acesso negado (na entrada ou no meio do uso), no bloqueio por mais de um autenticador e em "Apagar o autenticador e cadastrar outro", a sessão sai da aba e fica só na memória: as ações daquela tela seguem funcionando, mas o F5 pede entrada.
  - O `BroadcastChannel` que o supabase-js abre com `persistSession` é fechado logo depois de criar o cliente: a sessão não é enviada a outras abas da mesma origem (dividida com o Lab Dame).
  - Os testes de tela conferem as regras acima e a ausência de violação da CSP em todo teste (`testes-tela/sessao-f5.spec.js` para o F5).
- `docs/config.js` tem o endereço do projeto e a chave pública (anon). Nunca a chave secreta.
- supabase-js servido do próprio repositório, versão fixa: `docs/vendor/supabase-js-2.120.0.js` (cópia de `@supabase/supabase-js@2.120.0/dist/umd/supabase.js`, igual à do npm e à do jsDelivr), com SRI `sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV`, conferido em 15/12/2026. Atualizar a versão é PR próprio: trocar o arquivo, o nome no `index.html` e na CSP, e o resumo (`openssl dgst -sha384 -binary arquivo | openssl base64 -A`).

Mudanças só por PR na `main`. Nenhum segredo, chave ou dado pessoal neste repositório.
