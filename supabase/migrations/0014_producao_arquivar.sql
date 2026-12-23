-- 0014 — WrapSheet Produção: arquivar produções.
--
-- Uma produção com folhas enviadas não se apaga: levava atrás os recibos e a
-- prova das aprovações. Arquivar só a tira da frente na lista; nada se perde, e
-- o prazo dos dados fiscais (0012) corre na mesma.
--
-- ADITIVO: uma coluna nova (vazia em tudo o que já existe), uma função nova, e
-- as duas leituras da 0013 com mais um campo ('arquivadaEm'). A web antiga
-- ignora-o e continua a mostrar tudo.
-- Correr ANTES de publicar a web que a usa.

alter table public.producoes add column if not exists arquivada_em timestamptz;
grant select (arquivada_em) on public.producoes to authenticated;

-- Só uma produção fechada: numa aberta ainda podiam chegar folhas sem ninguém dar por elas
create or replace function public.producao_arquivar(p_id uuid, p_sim boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes;
begin
  v := public.producao_minha(p_id, false);
  if p_sim is null or (p_sim and v.fechada_em is null) then perform public.producao_erro('estado_diferente'); end if;
  update public.producoes set arquivada_em = case when p_sim then coalesce(v.arquivada_em, now()) end where id = p_id;
end $$;

-- Reabrir tira do arquivo
create or replace function public.producao_reaberta_desarquiva()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.arquivada_em := null;
  return new;
end $$;
create or replace trigger producao_reaberta_desarquiva before update of fechada_em on public.producoes
  for each row when (new.fechada_em is null and new.arquivada_em is not null)
  execute function public.producao_reaberta_desarquiva();

-- ─── Ler ──────────────────────────────────────────────────────────────────────

create or replace function public.producao_ver(p_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'produtora', p.produtora, 'nif', p.nif,
    'inicio', p.inicio, 'fim', p.fim, 'agencia', p.agencia, 'cliente', p.cliente, 'logos', p.logos,
    'regras', jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso),
    'criadaEm', p.criada_em, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em, 'arquivadaEm', p.arquivada_em,
    'departamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nome', d.nome, 'orcamento', d.orcamento,
        'lugares', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', l.id, 'nome', l.nome, 'aceitePor', l.aceite_por, 'funcao', l.funcao, 'estado', l.estado,
            'conviteFechado', l.convite_fechado, 'aceiteEm', l.aceite_em, 'nota', l.nota_devolucao,
            'aprovadaEm', l.aprovada_em, 'aprovadaVersao', l.aprovada_versao,
            'pagaEm', l.paga_em, 'pagaRef', l.paga_ref,
            'codigo', (select c.codigo from public.producao_codigos c where c.lugar_id = l.id and c.anulado_em is null limit 1),
            'envio', (
              select jsonb_build_object(
                'versao', e.versao, 'enviadoEm', e.enviado_em, 'ficha', e.ficha, 'despesas', e.despesas,
                'totais', e.totais, 'regras', e.regras, 'mensagem', e.mensagem,
                'folha', jsonb_build_object(
                  'formato', e.folha->'formato',
                  'perfil', jsonb_build_object('nome', e.folha#>'{perfil,nome}', 'funcao', e.folha#>'{perfil,funcao}',
                                               'departamento', e.folha#>'{perfil,departamento}'),
                  'projeto', e.folha->'projeto', 'dias', e.folha->'dias',
                  'tabela', e.folha->'tabela', 'fiscal', e.folha->'fiscal'))
              from public.producao_envios e where e.lugar_id = l.id order by e.versao desc limit 1),
            'versoes', coalesce((
              select jsonb_agg(jsonb_build_object('versao', v.versao, 'enviadoEm', v.enviado_em, 'mensagem', v.mensagem) order by v.versao)
              from public.producao_envios v where v.lugar_id = l.id), '[]'::jsonb),
            'recibo', (
              select jsonb_build_object(
                'versao', r.versao, 'numero', r.numero, 'base', r.base, 'iva', r.iva, 'retencao', r.retencao,
                'total', r.total, 'enviadoEm', r.enviado_em,
                'documento', case when o.id is null then null else
                  jsonb_build_object('id', o.id, 'nome', o.nome, 'mime', o.mime, 'caminho', o.caminho) end)
              from public.producao_recibos r
              left join public.producao_documentos o on o.id = r.documento_id
              where r.lugar_id = l.id and r.substituido_em is null)
          ) order by l.ordem, l.criado_em, l.id)
          from public.producao_lugares l where l.departamento_id = d.id), '[]'::jsonb)
      ) order by d.ordem, d.nome)
      from public.producao_departamentos d where d.producao_id = p.id), '[]'::jsonb)
  )
  from public.producoes p where p.id = p_id
$$;

create or replace function public.producao_lista()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'produtora', p.produtora, 'nif', p.nif,
    'inicio', p.inicio, 'fim', p.fim, 'agencia', p.agencia, 'cliente', p.cliente,
    'criadaEm', p.criada_em, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em, 'arquivadaEm', p.arquivada_em,
    'regras', jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso),
    'recibosPorConfirmar', r.por_confirmar,
    'orcamento', o.orcamento, 'lugares', s.lugares, 'comFolha', s.com_folha,
    'porEstado', jsonb_build_object('convidado', s.convidado, 'aceite', s.aceite, 'enviada', s.enviada,
                                    'devolvida', s.devolvida, 'aprovada', s.aprovada, 'paga', s.paga),
    'totais', jsonb_build_object('contadas', s.contadas, 'base', s.base, 'iva', s.iva, 'retencao', s.retencao,
                                 'liquido', s.liquido, 'reembolsos', s.reembolsos, 'transferir', s.transferir),
    'porCorrigir', jsonb_build_object('folhas', s.fora, 'base', s.fora_base)
  ) order by p.inicio desc, p.criada_em desc), '[]'::jsonb)
  from public.producoes p
  left join lateral (
    select sum(d.orcamento) as orcamento from public.producao_departamentos d where d.producao_id = p.id
  ) o on true
  left join lateral (
    select count(*)::int as lugares,
      count(*) filter (where l.estado = 'convidado')::int as convidado,
      count(*) filter (where l.estado = 'aceite')::int as aceite,
      count(*) filter (where l.estado = 'enviada')::int as enviada,
      count(*) filter (where l.estado = 'devolvida')::int as devolvida,
      count(*) filter (where l.estado = 'aprovada')::int as aprovada,
      count(*) filter (where l.estado = 'paga')::int as paga,
      count(e.totais)::int as com_folha,
      count(e.totais) filter (where l.estado <> 'devolvida')::int as contadas,
      count(e.totais) filter (where l.estado = 'devolvida')::int as fora,
      coalesce(sum((e.totais->>'base')::numeric) filter (where l.estado <> 'devolvida'), 0) as base,
      coalesce(sum((e.totais->>'iva')::numeric) filter (where l.estado <> 'devolvida'), 0) as iva,
      coalesce(sum((e.totais->>'retencao')::numeric) filter (where l.estado <> 'devolvida'), 0) as retencao,
      coalesce(sum((e.totais->>'liquido')::numeric) filter (where l.estado <> 'devolvida'), 0) as liquido,
      coalesce(sum((e.totais->>'reembolsos')::numeric) filter (where l.estado <> 'devolvida'), 0) as reembolsos,
      coalesce(sum((e.totais->>'transferir')::numeric) filter (where l.estado <> 'devolvida'), 0) as transferir,
      coalesce(sum((e.totais->>'base')::numeric) filter (where l.estado = 'devolvida'), 0) as fora_base
    from public.producao_lugares l
    left join lateral (
      select x.totais from public.producao_envios x where x.lugar_id = l.id order by x.versao desc limit 1
    ) e on true
    where l.producao_id = p.id
  ) s on true
  left join lateral (
    -- O recibo é de outra versão, ou diz valores diferentes dos que o técnico
    -- enviou na aprovada (a tolerância é a de src/producao/faturar.ts)
    select count(*)::int as por_confirmar
      from public.producao_lugares l
      join public.producao_recibos x on x.lugar_id = l.id and x.substituido_em is null
      left join public.producao_envios e on e.lugar_id = l.id and e.versao = l.aprovada_versao
     where l.producao_id = p.id and l.aprovada_versao is not null
       and (x.versao <> l.aprovada_versao
         or abs(x.base - (e.totais->>'base')::numeric) >= 0.015
         or abs(x.iva - (e.totais->>'iva')::numeric) >= 0.015
         or abs(x.retencao - (e.totais->>'retencao')::numeric) >= 0.015
         or abs(x.total - (e.totais->>'liquido')::numeric) >= 0.015)
  ) r on true
$$;

-- ─── Permissões ───────────────────────────────────────────────────────────────
-- (create or replace mantém as das duas leituras)

revoke all on function public.producao_reaberta_desarquiva() from public, anon, authenticated;
revoke all on function public.producao_arquivar(uuid, boolean) from public, anon, authenticated;
grant execute on function public.producao_arquivar(uuid, boolean) to authenticated;
