-- 0013 — WrapSheet Produção: correções de 23/12/2026.
--
-- ADITIVO: uma coluna nova (vazia em tudo o que já existe), uma função nova e
-- três funções lidas de outra maneira — as respostas só ganham campos:
--   • producao_convite   diz a quem o convite se destina, mas só com sessão;
--   • producao_aceitar   com um 3.º argumento, o nome de quem aceita (a de dois
--                        continua a servir as apps que ainda não o mandam);
--   • producao_ver       'aceitePor', para a produtora ver que aceitou outra pessoa;
--   • producao_lista     'regras' (para a produção seguinte as repetir) e
--                        'recibosPorConfirmar'.
-- Correr ANTES de publicar a app que as usa.

-- O nome do perfil com que o convite foi aceite. É o que a pessoa tem na app: a
-- produtora já o ia ver na folha enviada; assim vê-o antes.
alter table public.producao_lugares add column if not exists aceite_por text check (char_length(aceite_por) <= 80);
grant select (aceite_por) on public.producao_lugares to authenticated;

-- Quem sai do lugar (desistiu, ou a produtora trocou a pessoa) leva o nome
create or replace function public.producao_lugar_sem_nome()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.aceite_por := null;
  return new;
end $$;
drop trigger if exists producao_lugar_sem_nome on public.producao_lugares;
create trigger producao_lugar_sem_nome before update of tecnico on public.producao_lugares
  for each row when (new.tecnico is distinct from old.tecnico)
  execute function public.producao_lugar_sem_nome();

-- ─── Convite ──────────────────────────────────────────────────────────────────

-- Como em 0011, mais o 'nome' de quem se espera — nunca sem sessão
create or replace function public.producao_convite(p_codigo text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z]', '', 'g'));
  v_uid uuid := auth.uid();
  v_quem text := public.producao_quem_tenta();
  c public.producao_codigos;
  l public.producao_lugares;
  p public.producoes;
begin
  if (select count(*) from public.producao_tentativas t where t.chave = v_quem and t.em > now() - interval '15 minutes') >= 20 then
    return jsonb_build_object('estado', 'muitas');
  end if;
  select * into c from public.producao_codigos x where x.codigo = v_codigo;
  if not found then
    insert into public.producao_tentativas (chave) values (v_quem);
    return jsonb_build_object('estado', 'desconhecido');
  end if;
  if c.anulado_em is not null or c.lugar_id is null then return jsonb_build_object('estado', 'anulado'); end if;
  select * into l from public.producao_lugares x where x.id = c.lugar_id;
  if l.tecnico is not null and l.tecnico = v_uid then
    return jsonb_build_object('estado', 'meu', 'codigo', c.codigo, 'ligacao', public.producao_ligacao(l.id));
  end if;
  if l.estado <> 'convidado' then return jsonb_build_object('estado', 'usado'); end if;
  select * into p from public.producoes x where x.id = l.producao_id;
  if p.fechada_em is not null then return jsonb_build_object('estado', 'fechada'); end if;
  return jsonb_build_object(
    'estado', 'livre', 'codigo', c.codigo,
    'producao', jsonb_build_object(
      'nome', p.nome, 'produtora', p.produtora, 'inicio', p.inicio, 'fim', p.fim,
      'regras', jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso)),
    'departamento', (select d.nome from public.producao_departamentos d where d.id = l.departamento_id),
    'funcao', l.funcao)
    -- A quem a produtora o destinou: só para quem já entrou na conta
    || case when v_uid is not null then jsonb_build_object('nome', l.nome) else '{}'::jsonb end;
end $$;

/* Aceitar dizendo quem se é. Sem valor por omissão no 3.º argumento, de
   propósito: com ele, um pedido de dois argumentos servia às duas funções e a
   API recusava-o. */
create or replace function public.producao_aceitar(p_codigo text, p_folha text, p_nome text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v jsonb;
begin
  v := public.producao_aceitar(p_codigo, p_folha);
  if v->>'estado' = 'meu' then
    update public.producao_lugares
       set aceite_por = public.producao_texto(p_nome, 80)
     where id = (v#>>'{ligacao,lugarId}')::uuid and tecnico = auth.uid() and folha_id = p_folha and estado = 'aceite';
  end if;
  return v;
end $$;

-- ─── Produtora: ler ───────────────────────────────────────────────────────────

create or replace function public.producao_ver(p_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'produtora', p.produtora, 'nif', p.nif,
    'inicio', p.inicio, 'fim', p.fim, 'agencia', p.agencia, 'cliente', p.cliente, 'logos', p.logos,
    'regras', jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso),
    'criadaEm', p.criada_em, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em,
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
    'criadaEm', p.criada_em, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em,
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
-- (create or replace mantém as das funções que já existiam)

revoke all on function public.producao_lugar_sem_nome() from public, anon, authenticated;
revoke all on function public.producao_aceitar(text, text, text) from public, anon, authenticated;
grant execute on function public.producao_aceitar(text, text, text) to authenticated;
