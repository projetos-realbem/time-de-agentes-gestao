# Time de agentes: gestão

Backlog central dos projetos (fase 1) e, depois, a atividade dos agentes (fase 2), no projeto Supabase `labdame`, em schemas próprios (`time_agentes`, fechado, e `time_agentes_api`, só funções). Nada aqui muda o Lab Dame nem o My Notes.

- Como funciona, como testar e o que fazer antes de aplicar: [`time_agentes/LEIAME.md`](time_agentes/LEIAME.md)
- Migrations: `supabase/migrations/`; função de recebimento da cópia do backlog: `supabase/functions/ta-backlog/`
- Leitor do `docs/backlog.md` (copiado em cada repositório de projeto): `time_agentes/leitor/`
- Testes de banco: `supabase/tests/time_agentes/rodar.sh` (Docker local)

Mudanças só por PR na `main`. Nenhum segredo, chave ou dado pessoal neste repositório.
