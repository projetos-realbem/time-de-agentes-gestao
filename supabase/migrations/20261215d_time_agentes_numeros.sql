-- =====================================================================
-- Time de agentes, fase 1: números da visão geral (adendo v2 da tela da
-- gestão, painel-gestao-tela-spec-v2.md, seção 5.2; decisões do dono do
-- painel de 15/12/2026, itens 1 e 4).
--
-- Depois de 20261215a, b e c (já aplicadas no projeto labdame). Só funções:
-- nenhuma tabela, nenhum dado muda. Aplicável por cima (e reaplicável).
--   1. time_agentes._numeros(projeto, ve_seguranca)  nova, interna.
--   2. meus_projetos()  ganha 'numeros' em cada projeto. Sem função nova na
--      janela e sem linha extra em acessos (continua uma por chamada).
-- Mesmo padrão das anteriores: SECURITY DEFINER, search_path vazio,
-- _fechar() no fim e liberações repetidas uma a uma.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Números de um projeto, contando SÓ o que a pessoa pode ver: a mesma
-- regra do backlog() (classe = 'normal' or p_seg). Quem não lê segurança
-- recebe números sem os itens de segurança; nenhum campo conta segurança à
-- parte, então nada permite deduzir quantos existem.
--   abertos             aberto, andamento ou aguardando ("vigiar" fica fora:
--                       risco acompanhado, não trabalho; igual à vitrine)
--   prioridade_1        dos abertos, prioridade 1
--   andamento           situação andamento
--   concluidos_30_dias  itens que passaram para concluído numa cópia
--                       recebida nos últimos 30 dias (backlog_historico,
--                       campo situacao; a data é a da cópia, não o texto
--                       "concluído em" do arquivo). Item que já entrou
--                       concluído (campo novo) não conta; reaberto e
--                       concluído de novo conta uma vez; só se continua
--                       concluído hoje.
-- Itens que sumiram do arquivo ficam fora de tudo. Nulo se o projeto nunca
-- teve cópia aceita (a tela mostra "Ainda sem cópia").
-- ---------------------------------------------------------------------
create or replace function time_agentes._numeros(p_projeto text, p_seg boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from time_agentes.backlog_sincronizacoes s
                            where s.projeto_id = p_projeto and s.resultado = 'aceita')
    then (select jsonb_build_object(
            'abertos',      count(*) filter (where i.situacao in ('aberto', 'andamento', 'aguardando')),
            'prioridade_1', count(*) filter (where i.situacao in ('aberto', 'andamento', 'aguardando') and i.prioridade = 1),
            'andamento',    count(*) filter (where i.situacao = 'andamento'),
            'concluidos_30_dias', (
               select count(distinct h.item_id)
                 from time_agentes.backlog_historico h
                 join time_agentes.backlog_itens c on c.projeto_id = h.projeto_id and c.item_id = h.item_id
                where h.projeto_id = p_projeto and h.campo = 'situacao' and h.novo = 'concluido'
                  and h.em >= now() - interval '30 days'
                  and c.situacao = 'concluido' and not c.sumiu
                  and (c.classe = 'normal' or p_seg)))
            from time_agentes.backlog_itens i
           where i.projeto_id = p_projeto and not i.sumiu and (i.classe = 'normal' or p_seg))
  end
$$;

-- ---------------------------------------------------------------------
-- 2. meus_projetos(): igual à 20261215c, mais 'numeros' em cada projeto.
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.meus_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_admin boolean; v_res jsonb;
begin
  perform time_agentes._limpar();
  v_uid := time_agentes._gate('meus_projetos');
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select m.admin_painel into v_admin from time_agentes.membros m where m.user_id = v_uid;
  v_res := jsonb_build_object(
    'admin_painel', v_admin,
    'projetos', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'vitrine_publica', x.vitrine_publica,
                                          've_seguranca', x.seg,
                                          'copia', time_agentes._situacao_copia(x.id, x.seg),
                                          'numeros', time_agentes._numeros(x.id, x.seg))
                         order by x.nome)
        from (select p.id, p.nome, p.vitrine_publica, time_agentes._ve_seguranca(v_uid, p.id) as seg
                from time_agentes.projetos p
               where (v_admin or (p.ativo and exists (select 1 from time_agentes.membro_projeto mp
                                                       where mp.user_id = v_uid and mp.projeto_id = p.id)))) x),
      '[]'::jsonb));
  if v_admin then
    v_res := v_res || jsonb_build_object('alerta_autenticador', time_agentes._alerta_autenticador());
  end if;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2). Mesma lista da 20261215c.
-- ---------------------------------------------------------------------
select time_agentes._fechar();

grant execute on function time_agentes_api.vitrine() to anon, authenticated;

grant execute on function
  time_agentes_api.meus_projetos(),
  time_agentes_api.backlog(text, boolean),
  time_agentes_api.historico_item(text, text),
  time_agentes_api.sincronizacoes(text),
  time_agentes_api.adm_projetos(),
  time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean),
  time_agentes_api.adm_vitrine(text, boolean),
  time_agentes_api.adm_membro_incluir(text, boolean, boolean),
  time_agentes_api.adm_membro_ativar(uuid),
  time_agentes_api.adm_membro_desativar(uuid),
  time_agentes_api.adm_membro_resetar_autenticador(uuid),
  time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean),
  time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;

commit;
