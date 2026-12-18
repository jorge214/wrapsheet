-- 0011 — WrapSheet Produção: as funções (tudo o que se escreve passa por aqui).
--
-- ADITIVO: só funções novas.
--
-- Como ler este ficheiro:
--   • as funções da PRODUTORA confirmam primeiro que a produção é dela
--     (producao_minha / producao_lugar_da_dona);
--   • as do TÉCNICO confirmam primeiro que o lugar é dele
--     (producao_lugar_do_tecnico);
--   • o que a produtora LÊ (producao_lista, producao_ver, producao_envio_ver,
--     producao_equipa) corre com as permissões dela (SECURITY INVOKER): quem
--     decide o que ela vê são as políticas RLS da 0009, não estas funções;
--   • o que o técnico lê vem de producao_minhas, que só devolve lugares dele e
--     nunca traz orçamentos, outros lugares nem outras pessoas.
--
-- Trancas, sempre pela mesma ordem (produção, depois lugar), para duas pessoas
-- a mexer ao mesmo tempo nunca ficarem à espera uma da outra.
--
-- Os erros saem como 'producao:<código>'; a app traduz o código para uma frase.

-- ─── Ajudas internas ──────────────────────────────────────────────────────────

create or replace function public.producao_erro(p_codigo text)
returns void language plpgsql volatile set search_path = ''
as $$ begin raise exception 'producao:%', p_codigo using errcode = 'P0001'; end $$;

create or replace function public.producao_uid()
returns uuid language plpgsql stable set search_path = ''
as $$
begin
  if auth.uid() is null then perform public.producao_erro('sem_sessao'); end if;
  return auth.uid();
end $$;

-- Uma linha de texto: sem quebras nem espaços a mais; vazio = null
create or replace function public.producao_texto(p text, p_max integer)
returns text language sql immutable set search_path = ''
as $$ select nullif(btrim(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), p_max)), '') $$;

-- Uma nota: pode ter várias linhas
create or replace function public.producao_nota(p text, p_max integer)
returns text language sql immutable set search_path = ''
as $$ select nullif(btrim(left(btrim(regexp_replace(replace(coalesce(p, ''), E'\r', ''), '[\x01-\x08\x0B-\x1F\x7F]', '', 'g')), p_max)), '') $$;

-- Só os logótipos que a app sabe fazer: PNG/JPEG/WebP em data URI, já
-- reduzidos. Outra coisa recusa-se (calar-se dava um logótipo que desaparecia).
create or replace function public.producao_logos(p jsonb)
returns jsonb language plpgsql volatile set search_path = ''
as $$
declare r record; v jsonb := '{}'::jsonb;
begin
  for r in select x.k, x.v from jsonb_each_text(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) as x(k, v) loop
    if r.v is null then continue; end if;
    if r.k not in ('produtora', 'agencia', 'cliente') or length(r.v) > 320000
       or r.v !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then
      perform public.producao_erro('logotipo_invalido');
    end if;
    v := v || jsonb_build_object(r.k, r.v);
  end loop;
  return v;
end $$;

/* Código de convite novo: 6 letras, sem I, L e O (confundem-se com 1 e 0 ao
   ditar). 23^6 = 148 milhões. Os bytes acima de 229 deitam-se fora para todas
   as letras saírem com a mesma probabilidade. */
create or replace function public.producao_codigo_novo()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  c_letras constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ';
  b bytea;
  v text;
begin
  loop
    b := extensions.gen_random_bytes(24);
    v := '';
    for i in 0..23 loop
      exit when length(v) = 6;
      if get_byte(b, i) < 230 then
        v := v || substr(c_letras, 1 + get_byte(b, i) % 23, 1);
      end if;
    end loop;
    if length(v) = 6 and not exists (select 1 from public.producao_codigos c where c.codigo = v) then
      return v;
    end if;
  end loop;
end $$;

-- A produção, se for de quem chama (e tranca-a até ao fim da operação)
create or replace function public.producao_minha(p_id uuid, p_aberta boolean default true)
returns public.producoes
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes;
begin
  select * into v from public.producoes p where p.id = p_id and p.dono = public.producao_uid() for update;
  if not found then perform public.producao_erro('nao_encontrada'); end if;
  if p_aberta and v.fechada_em is not null then perform public.producao_erro('fechada'); end if;
  return v;
end $$;

-- O lugar, se a produção for de quem chama
create or replace function public.producao_lugar_da_dona(p_lugar uuid, p_aberta boolean default true)
returns public.producao_lugares
language plpgsql security definer set search_path = ''
as $$
declare v_prod uuid; v public.producao_lugares;
begin
  select l.producao_id into v_prod from public.producao_lugares l where l.id = p_lugar;
  if v_prod is null then perform public.producao_erro('nao_encontrada'); end if;
  perform public.producao_minha(v_prod, p_aberta);
  select * into v from public.producao_lugares l where l.id = p_lugar for update;
  if not found then perform public.producao_erro('nao_encontrada'); end if;
  return v;
end $$;

-- O lugar, se o técnico for quem chama
create or replace function public.producao_lugar_do_tecnico(p_lugar uuid, p_aberta boolean default true)
returns public.producao_lugares
language plpgsql security definer set search_path = ''
as $$
declare v_prod uuid; v_fechada timestamptz; v public.producao_lugares; v_uid uuid := public.producao_uid();
begin
  select l.producao_id into v_prod from public.producao_lugares l where l.id = p_lugar and l.tecnico = v_uid;
  if v_prod is null then perform public.producao_erro('nao_encontrada'); end if;
  select p.fechada_em into v_fechada from public.producoes p where p.id = v_prod for share;
  if p_aberta and v_fechada is not null then perform public.producao_erro('fechada'); end if;
  select * into v from public.producao_lugares l where l.id = p_lugar and l.tecnico = v_uid for update;
  if not found then perform public.producao_erro('nao_encontrada'); end if;
  return v;
end $$;

create or replace function public.producao_ultima_versao(p_lugar uuid)
returns integer language sql stable security definer set search_path = ''
as $$ select coalesce(max(e.versao), 0) from public.producao_envios e where e.lugar_id = p_lugar $$;

create or replace function public.producao_registar(
  p_producao uuid, p_lugar uuid, p_autor text, p_tipo text, p_versao integer default null, p_nota text default null)
returns void language sql security definer set search_path = ''
as $$
  insert into public.producao_eventos (producao_id, lugar_id, autor, tipo, versao, nota)
  values (p_producao, p_lugar, p_autor, p_tipo, p_versao, p_nota)
$$;

-- Um lugar novo com o seu convite
create or replace function public.producao_lugar_novo(
  p_producao uuid, p_departamento uuid, p_nome text, p_funcao text, p_ordem double precision default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_codigo text; v_ordem double precision := p_ordem;
begin
  if (select count(*) from public.producao_lugares l where l.producao_id = p_producao) >= 300 then
    perform public.producao_erro('limite');
  end if;
  if v_ordem is null then
    select coalesce(max(l.ordem), 0) + 1 into v_ordem from public.producao_lugares l where l.departamento_id = p_departamento;
  end if;
  insert into public.producao_lugares (producao_id, departamento_id, ordem, nome, funcao)
  values (p_producao, p_departamento, v_ordem, public.producao_texto(p_nome, 80), public.producao_texto(p_funcao, 80))
  returning id into v_id;
  v_codigo := public.producao_codigo_novo();
  insert into public.producao_codigos (codigo, producao_id, lugar_id) values (v_codigo, p_producao, v_id);
  return jsonb_build_object('id', v_id, 'codigo', v_codigo);
end $$;

-- Um departamento novo, com os lugares dele
create or replace function public.producao_departamento_novo(p_producao uuid, p jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := public.producao_texto(p->>'nome', 60); l jsonb;
begin
  if v_nome is null then perform public.producao_erro('dados_invalidos'); end if;
  if exists (select 1 from public.producao_departamentos d where d.producao_id = p_producao and lower(d.nome) = lower(v_nome)) then
    perform public.producao_erro('departamento_repetido');
  end if;
  if (select count(*) from public.producao_departamentos d where d.producao_id = p_producao) >= 40 then
    perform public.producao_erro('limite');
  end if;
  insert into public.producao_departamentos (producao_id, nome, ordem, orcamento)
  values (p_producao, v_nome,
          (select coalesce(max(d.ordem), 0) + 1 from public.producao_departamentos d where d.producao_id = p_producao),
          (p->>'orcamento')::numeric)
  returning id into v_id;
  if jsonb_typeof(p->'lugares') = 'array' then
    for l in select value from jsonb_array_elements(p->'lugares') loop
      perform public.producao_lugar_novo(p_producao, v_id, l->>'nome', l->>'funcao');
    end loop;
  end if;
  return v_id;
end $$;

-- ─── Produtora: criar e editar ────────────────────────────────────────────────

/* {nome, produtora, nif, inicio, fim, agencia, cliente, logos,
    regras: {heA, heB, descanso},
    departamentos: [{nome, orcamento, lugares: [{nome, funcao}]}]} → id */
create or replace function public.producao_criar(p jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := public.producao_uid(); v_id uuid; d jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then perform public.producao_erro('dados_invalidos'); end if;
  if (select count(*) from public.producoes x where x.dono = v_uid) >= 300 then perform public.producao_erro('limite'); end if;
  insert into public.producoes (dono, nome, produtora, nif, inicio, fim, agencia, cliente, logos, he_a, he_b, descanso)
  values (
    v_uid, public.producao_texto(p->>'nome', 120), public.producao_texto(p->>'produtora', 120),
    coalesce(public.producao_texto(p->>'nif', 30), ''), (p->>'inicio')::date, (p->>'fim')::date,
    public.producao_texto(p->>'agencia', 120), public.producao_texto(p->>'cliente', 120),
    public.producao_logos(p->'logos'),
    coalesce((p#>>'{regras,heA}')::numeric, 12), coalesce((p#>>'{regras,heB}')::numeric, 19),
    coalesce((p#>>'{regras,descanso}')::numeric, 10))
  returning id into v_id;
  if jsonb_typeof(p->'departamentos') = 'array' then
    for d in select value from jsonb_array_elements(p->'departamentos') loop
      perform public.producao_departamento_novo(v_id, d);
    end loop;
  end if;
  perform public.producao_registar(v_id, null, 'produtora', 'criada');
  return v_id;
exception
  when not_null_violation or check_violation or invalid_text_representation or invalid_datetime_format
    or datetime_field_overflow or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

/* Muda só as chaves que vierem. O filme, a produtora, o NIF e as horas já
   estão escritos nas folhas enviadas: com folhas por decidir ou aprovadas não
   se mudam (devolve-se primeiro). Datas, agência, cliente e logótipos, sempre. */
create or replace function public.producao_editar(p_id uuid, p jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes; n public.producoes;
begin
  v := public.producao_minha(p_id);
  n := v;
  if p ? 'nome' then n.nome := public.producao_texto(p->>'nome', 120); end if;
  if p ? 'produtora' then n.produtora := public.producao_texto(p->>'produtora', 120); end if;
  if p ? 'nif' then n.nif := coalesce(public.producao_texto(p->>'nif', 30), ''); end if;
  if p ? 'inicio' then n.inicio := (p->>'inicio')::date; end if;
  if p ? 'fim' then n.fim := (p->>'fim')::date; end if;
  if p ? 'agencia' then n.agencia := public.producao_texto(p->>'agencia', 120); end if;
  if p ? 'cliente' then n.cliente := public.producao_texto(p->>'cliente', 120); end if;
  if p ? 'logos' then n.logos := public.producao_logos(p->'logos'); end if;
  if jsonb_typeof(p->'regras') = 'object' then
    n.he_a := coalesce((p#>>'{regras,heA}')::numeric, n.he_a);
    n.he_b := coalesce((p#>>'{regras,heB}')::numeric, n.he_b);
    n.descanso := coalesce((p#>>'{regras,descanso}')::numeric, n.descanso);
  end if;
  if (n.nome, n.produtora, n.nif, n.he_a, n.he_b, n.descanso) is distinct from (v.nome, v.produtora, v.nif, v.he_a, v.he_b, v.descanso)
     and exists (select 1 from public.producao_lugares l where l.producao_id = p_id and l.estado in ('enviada', 'aprovada', 'paga')) then
    perform public.producao_erro('ja_tem_folhas');
  end if;
  update public.producoes set nome = n.nome, produtora = n.produtora, nif = n.nif, inicio = n.inicio, fim = n.fim,
    agencia = n.agencia, cliente = n.cliente, logos = n.logos, he_a = n.he_a, he_b = n.he_b, descanso = n.descanso
  where id = p_id;
  if (n.he_a, n.he_b, n.descanso) is distinct from (v.he_a, v.he_b, v.descanso) then
    perform public.producao_registar(p_id, null, 'produtora', 'acordo_mudado', null,
      'HE A ' || n.he_a || ' · HE B ' || n.he_b || ' · descanso ' || n.descanso);
  end if;
exception
  when not_null_violation or check_violation or invalid_text_representation or invalid_datetime_format
    or datetime_field_overflow or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
end $$;

/* Acrescenta lugares: num departamento que já existe (p_departamento) ou num
   novo (p_novo = {nome, orcamento}). Devolve [{id, codigo}]. */
create or replace function public.producao_lugares_juntar(p_id uuid, p_departamento uuid, p_novo jsonb, p_quem jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_dep uuid := p_departamento; q jsonb; v_out jsonb := '[]'::jsonb; n integer;
begin
  perform public.producao_minha(p_id);
  if jsonb_typeof(p_quem) is distinct from 'array' then perform public.producao_erro('dados_invalidos'); end if;
  n := jsonb_array_length(p_quem);
  if n > 100 then perform public.producao_erro('limite'); end if;
  if v_dep is null then
    v_dep := public.producao_departamento_novo(p_id, p_novo - 'lugares');
  elsif n = 0 or not exists (select 1 from public.producao_departamentos d where d.id = v_dep and d.producao_id = p_id) then
    perform public.producao_erro('nao_encontrada');
  end if;
  for q in select value from jsonb_array_elements(p_quem) loop
    v_out := v_out || public.producao_lugar_novo(p_id, v_dep, q->>'nome', q->>'funcao');
  end loop;
  return v_out;
exception
  when not_null_violation or check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

-- O nome e o orçamento de um departamento ({nome?, orcamento?}; null = sem orçamento)
create or replace function public.producao_departamento_editar(p_departamento uuid, p jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare d public.producao_departamentos; v_nome text;
begin
  select * into d from public.producao_departamentos x where x.id = p_departamento;
  if not found then perform public.producao_erro('nao_encontrada'); end if;
  perform public.producao_minha(d.producao_id);
  if p ? 'nome' then
    v_nome := public.producao_texto(p->>'nome', 60);
    if v_nome is null then perform public.producao_erro('dados_invalidos'); end if;
    if exists (select 1 from public.producao_departamentos x
                where x.producao_id = d.producao_id and x.id <> d.id and lower(x.nome) = lower(v_nome)) then
      perform public.producao_erro('departamento_repetido');
    end if;
    update public.producao_departamentos set nome = v_nome where id = d.id;
  end if;
  if p ? 'orcamento' then
    update public.producao_departamentos set orcamento = (p->>'orcamento')::numeric where id = d.id;
  end if;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
end $$;

-- Só um departamento sem lugares
create or replace function public.producao_departamento_tirar(p_departamento uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_prod uuid;
begin
  select x.producao_id into v_prod from public.producao_departamentos x where x.id = p_departamento;
  if v_prod is null then perform public.producao_erro('nao_encontrada'); end if;
  perform public.producao_minha(v_prod);
  if exists (select 1 from public.producao_lugares l where l.departamento_id = p_departamento) then
    perform public.producao_erro('departamento_com_lugares');
  end if;
  delete from public.producao_departamentos where id = p_departamento;
end $$;

-- Quem a produtora espera no lugar. Com folha enviada valem os nomes da folha.
create or replace function public.producao_lugar_editar(p_lugar uuid, p_nome text, p_funcao text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares;
begin
  l := public.producao_lugar_da_dona(p_lugar);
  if public.producao_ultima_versao(l.id) > 0 then perform public.producao_erro('ja_tem_folhas'); end if;
  update public.producao_lugares
     set nome = public.producao_texto(p_nome, 80), funcao = public.producao_texto(p_funcao, 80)
   where id = l.id;
end $$;

-- Tira um lugar que ninguém aceitou. O departamento sai também se ficar vazio
-- e não tiver orçamento.
create or replace function public.producao_lugar_tirar(p_lugar uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares;
begin
  l := public.producao_lugar_da_dona(p_lugar);
  if l.estado <> 'convidado' or public.producao_ultima_versao(l.id) > 0 then
    perform public.producao_erro('lugar_ocupado');
  end if;
  update public.producao_codigos set anulado_em = now() where lugar_id = l.id and anulado_em is null;
  delete from public.producao_lugares where id = l.id;
  delete from public.producao_departamentos d
   where d.id = l.departamento_id and d.orcamento is null
     and not exists (select 1 from public.producao_lugares x where x.departamento_id = d.id);
end $$;

-- ─── Produtora: convites ──────────────────────────────────────────────────────

/* Trocar a pessoa ou cancelar o convite: o código antigo deixa de funcionar e
   sai um novo. Sem folha enviada é o mesmo lugar, outra vez por aceitar. Com
   folha enviada, essa folha é trabalho feito e fica na produção (com o convite
   fechado); a pessoa nova entra num lugar novo, logo a seguir.
   → {lugarId, codigo} */
create or replace function public.producao_convite_renovar(p_lugar uuid, p_nome text default null, p_funcao text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  l public.producao_lugares;
  v_codigo text;
  v_seguinte double precision;
  v_novo jsonb;
begin
  l := public.producao_lugar_da_dona(p_lugar);
  if l.convite_fechado then perform public.producao_erro('convite_fechado'); end if;

  update public.producao_codigos set anulado_em = now() where lugar_id = l.id and anulado_em is null;

  if public.producao_ultima_versao(l.id) > 0 then
    update public.producao_lugares set convite_fechado = true where id = l.id;
    select min(x.ordem) into v_seguinte from public.producao_lugares x
     where x.departamento_id = l.departamento_id and x.ordem > l.ordem;
    v_novo := public.producao_lugar_novo(l.producao_id, l.departamento_id, p_nome, p_funcao,
                                         (l.ordem + coalesce(v_seguinte, l.ordem + 2)) / 2);
    perform public.producao_registar(l.producao_id, l.id, 'produtora', 'convite_cancelado');
    -- Com a folha aprovada ou paga, nada muda para o técnico: não se incomoda
    if l.estado in ('enviada', 'devolvida') then perform public.producao_avisar(l.id, 'convite_cancelado'); end if;
    return jsonb_build_object('lugarId', v_novo->>'id', 'codigo', v_novo->>'codigo');
  end if;

  if l.tecnico is not null then
    -- O que o técnico tinha por enviar neste lugar (despesas e fotos) apaga-se
    perform public.producao_avisar(l.id, 'convite_cancelado', null, l.tecnico, l.folha_id);
    delete from public.producao_despesas where lugar_id = l.id;
    delete from public.producao_documentos where lugar_id = l.id and not enviado;
  end if;
  update public.producao_lugares
     set estado = 'convidado', tecnico = null, folha_id = null, aceite_em = null,
         nome = public.producao_texto(p_nome, 80), funcao = public.producao_texto(p_funcao, 80)
   where id = l.id;
  v_codigo := public.producao_codigo_novo();
  insert into public.producao_codigos (codigo, producao_id, lugar_id) values (v_codigo, l.producao_id, l.id);
  perform public.producao_registar(l.producao_id, l.id, 'produtora', 'convite_renovado');
  return jsonb_build_object('lugarId', l.id, 'codigo', v_codigo);
end $$;

-- ─── Produtora: decidir ───────────────────────────────────────────────────────

/* As decisões da produtora sobre uma folha. `p_versao` é a versão que ela tinha
   no ecrã: se entretanto chegou outra, recusa-se (ninguém aprova o que não viu).

     aprovar             enviada   → aprovada   (fica fechada)
     devolver            enviada   → devolvida  (com nota, obrigatória)
     retirar_devolucao   devolvida → enviada
     reabrir             aprovada  → enviada    (só a produtora)
     pagar               aprovada  → paga       (data e referência opcional)
     anular_pagamento    paga      → aprovada

   O técnico recebe um email em cada uma. Esta tabela está repetida em
   src/producao/estados.ts (para a app mostrar só o que é possível). */
create or replace function public.producao_decidir(
  p_lugar uuid, p_acao text, p_versao integer,
  p_nota text default null, p_data date default null, p_ref text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l public.producao_lugares;
  v_nota text := public.producao_nota(p_nota, 1000);
  v_de text; v_para text; v_evento text;
begin
  l := public.producao_lugar_da_dona(p_lugar);
  case p_acao
    when 'aprovar' then v_de := 'enviada'; v_para := 'aprovada'; v_evento := 'aprovada';
    when 'devolver' then v_de := 'enviada'; v_para := 'devolvida'; v_evento := 'devolvida';
    when 'retirar_devolucao' then v_de := 'devolvida'; v_para := 'enviada'; v_evento := 'devolucao_retirada';
    when 'reabrir' then v_de := 'aprovada'; v_para := 'enviada'; v_evento := 'reaberta';
    when 'pagar' then v_de := 'aprovada'; v_para := 'paga'; v_evento := 'paga';
    when 'anular_pagamento' then v_de := 'paga'; v_para := 'aprovada'; v_evento := 'pagamento_anulado';
    else perform public.producao_erro('dados_invalidos');
  end case;
  if p_versao is distinct from public.producao_ultima_versao(l.id) then perform public.producao_erro('versao_diferente'); end if;
  if l.estado <> v_de then perform public.producao_erro('estado_diferente'); end if;
  -- Com o convite cancelado o técnico já não consegue corrigir nem reenviar
  if l.convite_fechado and p_acao in ('devolver', 'reabrir') then perform public.producao_erro('convite_fechado'); end if;
  if p_acao = 'devolver' and v_nota is null then perform public.producao_erro('falta_nota'); end if;
  if p_acao = 'pagar' and (p_data is null or p_data > current_date + 1 or p_data < current_date - 1500) then
    perform public.producao_erro('data_invalida');
  end if;

  update public.producao_lugares set
    estado = v_para,
    nota_devolucao = case when p_acao = 'devolver' then v_nota end,
    aprovada_em = case p_acao when 'aprovar' then now() when 'reabrir' then null else aprovada_em end,
    aprovada_versao = case p_acao when 'aprovar' then p_versao when 'reabrir' then null else aprovada_versao end,
    paga_em = case p_acao when 'pagar' then p_data when 'anular_pagamento' then null else paga_em end,
    paga_ref = case p_acao when 'pagar' then public.producao_texto(p_ref, 80) when 'anular_pagamento' then null else paga_ref end
  where id = l.id;

  perform public.producao_registar(l.producao_id, l.id, 'produtora', v_evento, p_versao,
    case when p_acao in ('devolver', 'reabrir') then v_nota end);
  perform public.producao_avisar(l.id, v_evento, case when p_acao in ('devolver', 'reabrir') then v_nota end);
end $$;

-- ─── Produtora: fechar, reabrir e apagar a produção ───────────────────────────

-- Fechada = só leitura para toda a gente. É a partir daqui que conta o prazo
-- para apagar os dados fiscais (producao_manutencao, 0012).
create or replace function public.producao_fechar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.producao_minha(p_id);
  update public.producoes set fechada_em = now() where id = p_id;
  perform public.producao_registar(p_id, null, 'produtora', 'fechada');
end $$;

create or replace function public.producao_reabrir(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes;
begin
  v := public.producao_minha(p_id, false);
  if v.fechada_em is null then return; end if;
  if v.dados_apagados_em is not null then perform public.producao_erro('dados_apagados'); end if;
  update public.producoes set fechada_em = null where id = p_id;
  perform public.producao_registar(p_id, null, 'produtora', 'reaberta');
end $$;

-- Só uma produção sem nenhuma folha enviada (criada por engano)
create or replace function public.producao_apagar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l record;
begin
  perform public.producao_minha(p_id, false);
  if exists (select 1 from public.producao_envios e where e.producao_id = p_id) then
    perform public.producao_erro('ja_tem_folhas');
  end if;
  -- Quem já aceitou e está a preencher a folha fica a saber, como ao cancelar
  for l in select x.id, x.tecnico, x.folha_id from public.producao_lugares x where x.producao_id = p_id and x.tecnico is not null loop
    perform public.producao_avisar(l.id, 'convite_cancelado', null, l.tecnico, l.folha_id);
  end loop;
  update public.producao_codigos set anulado_em = now() where producao_id = p_id and anulado_em is null;
  delete from public.producoes where id = p_id;
end $$;

-- ─── Produtora: ler (com as permissões dela: quem filtra é a RLS) ─────────────

-- A lista, com os totais das folhas que contam (as devolvidas ficam à parte)
create or replace function public.producao_lista()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'produtora', p.produtora, 'nif', p.nif,
    'inicio', p.inicio, 'fim', p.fim, 'agencia', p.agencia, 'cliente', p.cliente,
    'criadaEm', p.criada_em, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em,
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
$$;

/* Uma produção inteira: departamentos, lugares, o último envio de cada um (a
   folha sem as condições de trabalho, que só pesam), as versões e o recibo.
   null = não existe ou não é de quem chama. */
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
            'id', l.id, 'nome', l.nome, 'funcao', l.funcao, 'estado', l.estado,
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

-- Quem já trabalhou nas produções desta conta (para a "equipa habitual"). Só
-- nomes, funções e departamentos: nunca salários nem valores de outros trabalhos.
create or replace function public.producao_equipa()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'nome', x.nome, 'funcao', x.funcao, 'departamento', x.departamento,
    'producao', x.producao, 'produtora', x.produtora, 'nif', x.nif, 'fim', x.fim) order by x.fim desc), '[]'::jsonb)
  from (
    select coalesce(nullif(btrim(e.folha#>>'{perfil,nome}'), ''), l.nome) as nome,
           coalesce(nullif(btrim(e.folha#>>'{perfil,funcao}'), ''), l.funcao) as funcao,
           d.nome as departamento, p.nome as producao, p.produtora, p.nif, p.fim
      from public.producao_lugares l
      join public.producao_departamentos d on d.id = l.departamento_id
      join public.producoes p on p.id = l.producao_id
      left join lateral (
        select y.folha from public.producao_envios y where y.lugar_id = l.id order by y.versao desc limit 1
      ) e on true
     where coalesce(nullif(btrim(e.folha#>>'{perfil,nome}'), ''), l.nome) is not null
     order by p.fim desc
     limit 1000
  ) x
$$;

-- ─── Os dois lados: ver um envio inteiro ──────────────────────────────────────

/* Um envio tal como saiu (p_versao null = o último). Para a produtora da
   produção e para o técnico que o enviou; para mais ninguém. */
create or replace function public.producao_envio_ver(p_lugar uuid, p_versao integer default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := public.producao_uid(); v jsonb;
begin
  if not exists (
    select 1 from public.producao_lugares l join public.producoes p on p.id = l.producao_id
     where l.id = p_lugar and (l.tecnico = v_uid or p.dono = v_uid)
  ) then
    perform public.producao_erro('nao_encontrada');
  end if;
  select jsonb_build_object('versao', e.versao, 'enviadoEm', e.enviado_em, 'folha', e.folha, 'ficha', e.ficha,
                            'despesas', e.despesas, 'totais', e.totais, 'regras', e.regras, 'mensagem', e.mensagem)
    into v
    from public.producao_envios e
   where e.lugar_id = p_lugar and (p_versao is null or e.versao = p_versao)
   order by e.versao desc limit 1;
  if v is null then perform public.producao_erro('nao_encontrada'); end if;
  return v;
end $$;

-- ─── Convite: abrir e aceitar ─────────────────────────────────────────────────

-- Quem está a tentar códigos: a conta ou, sem sessão, o endereço (em md5)
create or replace function public.producao_quem_tenta()
returns text language sql stable set search_path = ''
as $$
  select case when auth.uid() is not null then 'u:' || md5(auth.uid()::text)
    else 'i:' || md5(coalesce(
      h.j->>'cf-connecting-ip', h.j->>'x-real-ip', btrim(split_part(h.j->>'x-forwarded-for', ',', 1)), 'sem')) end
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json as j) h
$$;

-- O que o técnico vê de um lugar DELE. Sem orçamento, sem outras pessoas.
create or replace function public.producao_ligacao(p_lugar uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'lugarId', l.id, 'folhaId', l.folha_id, 'estado', l.estado, 'conviteFechado', l.convite_fechado,
    'aceiteEm', l.aceite_em, 'nota', l.nota_devolucao,
    'aprovadaEm', l.aprovada_em, 'aprovadaVersao', l.aprovada_versao, 'pagaEm', l.paga_em, 'pagaRef', l.paga_ref,
    'departamento', d.nome, 'funcao', l.funcao,
    'producao', jsonb_build_object(
      'nome', p.nome, 'produtora', p.produtora, 'nif', p.nif, 'inicio', p.inicio, 'fim', p.fim,
      'agencia', p.agencia, 'cliente', p.cliente, 'fechadaEm', p.fechada_em, 'dadosApagadosEm', p.dados_apagados_em,
      'regras', jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso)),
    'versoes', coalesce((
      select jsonb_agg(jsonb_build_object('versao', e.versao, 'enviadoEm', e.enviado_em, 'totais', e.totais, 'mensagem', e.mensagem) order by e.versao)
      from public.producao_envios e where e.lugar_id = l.id), '[]'::jsonb),
    'recibo', (
      select jsonb_build_object(
        'versao', r.versao, 'numero', r.numero, 'base', r.base, 'iva', r.iva, 'retencao', r.retencao,
        'total', r.total, 'enviadoEm', r.enviado_em,
        'documento', case when o.id is null then null else
          jsonb_build_object('id', o.id, 'nome', o.nome, 'mime', o.mime, 'caminho', o.caminho) end)
      from public.producao_recibos r left join public.producao_documentos o on o.id = r.documento_id
      where r.lugar_id = l.id and r.substituido_em is null),
    'despesas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'tipo', x.tipo, 'descricao', x.descricao, 'data', x.data, 'valor', x.valor,
        'documento', case when o.id is null then null else
          jsonb_build_object('id', o.id, 'nome', o.nome, 'mime', o.mime, 'caminho', o.caminho) end)
        order by x.data, x.criada_em, x.id)
      from public.producao_despesas x left join public.producao_documentos o on o.id = x.documento_id
      where x.lugar_id = l.id and x.tecnico = l.tecnico), '[]'::jsonb)
  )
  from public.producao_lugares l
  join public.producoes p on p.id = l.producao_id
  join public.producao_departamentos d on d.id = l.departamento_id
  where l.id = p_lugar
$$;

/* Abrir um convite (com ou sem sessão). Devolve {estado, …}:
     livre        pode aceitar: vem a produção, o departamento e o acordo
     meu          já aceite por esta conta: vem a ligação inteira
     usado        já aceite por outra pessoa
     anulado      cancelado pela produtora
     fechada      a produção já fechou
     desconhecido não existe (conta como tentativa falhada)
     muitas       tentativas a mais; esperar um quarto de hora
   Sem sessão não sai o nome de ninguém nem o NIF. */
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
    'funcao', l.funcao);
end $$;

/* Aceitar: liga o lugar a uma folha (o id que a app vai usar) da conta de quem
   chama. Responde como producao_convite — 'meu' quando ficou aceite. Repetir o
   pedido (rede falhou a meio) dá a mesma resposta. */
create or replace function public.producao_aceitar(p_codigo text, p_folha text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := public.producao_uid();
  v jsonb;
  c public.producao_codigos;
  l public.producao_lugares;
  v_fechada timestamptz;
begin
  if p_folha is null or p_folha !~ '^[A-Za-z0-9_-]{1,64}$' then perform public.producao_erro('dados_invalidos'); end if;
  v := public.producao_convite(p_codigo);
  if v->>'estado' <> 'livre' then return v; end if;

  -- Outra vez, agora com as trancas postas: dois telemóveis ao mesmo tempo
  select * into c from public.producao_codigos x where x.codigo = v->>'codigo';
  select p.fechada_em into v_fechada from public.producoes p where p.id = c.producao_id for share;
  select * into l from public.producao_lugares x where x.id = c.lugar_id for update;
  select * into c from public.producao_codigos x where x.codigo = v->>'codigo' for update;
  if l.id is null or c.anulado_em is not null then return jsonb_build_object('estado', 'anulado'); end if;
  if v_fechada is not null then return jsonb_build_object('estado', 'fechada'); end if;
  if l.estado <> 'convidado' then return public.producao_convite(p_codigo); end if;
  if exists (select 1 from public.producao_lugares x where x.tecnico = v_uid and x.folha_id = p_folha) then
    perform public.producao_erro('folha_ja_ligada');
  end if;

  update public.producao_lugares set estado = 'aceite', tecnico = v_uid, folha_id = p_folha, aceite_em = now() where id = l.id;
  update public.producao_codigos set usado_em = now(), tecnico = v_uid, folha_id = p_folha where codigo = c.codigo;
  perform public.producao_registar(l.producao_id, l.id, 'tecnico', 'aceite');
  return jsonb_build_object('estado', 'meu', 'codigo', c.codigo, 'ligacao', public.producao_ligacao(l.id));
end $$;

-- ─── Técnico ──────────────────────────────────────────────────────────────────

/* Tudo o que liga as folhas desta conta a produções: os lugares dele e as
   folhas cujo convite foi cancelado (para a app as soltar). */
create or replace function public.producao_minhas()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := public.producao_uid();
begin
  return jsonb_build_object(
    'ligacoes', coalesce((
      select jsonb_agg(public.producao_ligacao(x.id) order by x.aceite_em desc)
      from (select l.id, l.aceite_em from public.producao_lugares l where l.tecnico = v_uid order by l.aceite_em desc limit 500) x), '[]'::jsonb),
    'canceladas', coalesce((
      select jsonb_agg(jsonb_build_object('folhaId', c.folha_id, 'em', c.anulado_em, 'producao', p.nome, 'produtora', p.produtora))
      from public.producao_codigos c
      left join public.producoes p on p.id = c.producao_id
      where c.tecnico = v_uid and c.folha_id is not null and c.anulado_em is not null
        and not exists (select 1 from public.producao_lugares l where l.tecnico = v_uid and l.folha_id = c.folha_id)), '[]'::jsonb));
end $$;

-- A folha foi apagada (ou nunca chegou a ser criada): liga o lugar a outra
create or replace function public.producao_religar(p_lugar uuid, p_folha text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if p_folha is null or p_folha !~ '^[A-Za-z0-9_-]{1,64}$' then perform public.producao_erro('dados_invalidos'); end if;
  if l.convite_fechado then perform public.producao_erro('convite_fechado'); end if;
  if l.estado in ('aprovada', 'paga') then perform public.producao_erro('estado_diferente'); end if;
  if exists (select 1 from public.producao_lugares x where x.tecnico = l.tecnico and x.folha_id = p_folha and x.id <> l.id) then
    perform public.producao_erro('folha_ja_ligada');
  end if;
  update public.producao_lugares set folha_id = p_folha where id = l.id;
  update public.producao_codigos set folha_id = p_folha where lugar_id = l.id and anulado_em is null;
  return public.producao_ligacao(l.id);
end $$;

-- Sair de um lugar aceite por engano (só antes do 1.º envio). O código volta a servir.
create or replace function public.producao_desistir(p_lugar uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if l.estado <> 'aceite' or public.producao_ultima_versao(l.id) > 0 then perform public.producao_erro('ja_tem_folhas'); end if;
  delete from public.producao_despesas where lugar_id = l.id;
  delete from public.producao_documentos where lugar_id = l.id and not enviado;
  update public.producao_lugares set estado = 'convidado', tecnico = null, folha_id = null, aceite_em = null where id = l.id;
  update public.producao_codigos set usado_em = null, tecnico = null, folha_id = null where lugar_id = l.id and anulado_em is null;
  perform public.producao_registar(l.producao_id, l.id, 'tecnico', 'desistiu');
end $$;

/* Regista um ficheiro ANTES de o enviar e diz onde o pôr: o Storage só aceita
   caminhos que saíram daqui (política producao_subir, 0012). → {id, caminho} */
create or replace function public.producao_documento_novo(
  p_lugar uuid, p_tipo text, p_nome text, p_mime text, p_tamanho integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares; v_id uuid := gen_random_uuid(); v_caminho text; v_ext text;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if p_tipo = 'despesa' then
    if l.convite_fechado then perform public.producao_erro('convite_fechado'); end if;
    if l.estado not in ('aceite', 'enviada', 'devolvida') then perform public.producao_erro('estado_diferente'); end if;
  elsif p_tipo = 'recibo' then
    if l.estado not in ('aprovada', 'paga') then perform public.producao_erro('estado_diferente'); end if;
  else
    perform public.producao_erro('dados_invalidos');
  end if;
  v_ext := case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end;
  if v_ext is null or (p_tipo = 'recibo' and v_ext <> 'pdf') then perform public.producao_erro('ficheiro_tipo'); end if;
  if p_tamanho is null or p_tamanho < 1 or p_tamanho > 10485760 then perform public.producao_erro('ficheiro_tamanho'); end if;
  if (select count(*) from public.producao_documentos d where d.lugar_id = l.id) >= 200 then perform public.producao_erro('limite'); end if;
  -- Teto por conta (200 MB): o Storage é de toda a app, e uma conta sozinha não
  -- o pode encher. Conta o tamanho que o ficheiro tem mesmo no Storage, não só o
  -- que se declarou ao pedir o caminho.
  if (select coalesce(sum(greatest(d.tamanho, coalesce((
        select (o.metadata->>'size')::bigint from storage.objects o where o.bucket_id = 'producao' and o.name = d.caminho), 0))), 0)
        from public.producao_documentos d where d.tecnico = l.tecnico) + p_tamanho > 209715200 then
    perform public.producao_erro('limite');
  end if;
  v_caminho := l.producao_id || '/' || l.id || '/' || v_id || '.' || v_ext;
  insert into public.producao_documentos (id, producao_id, lugar_id, tecnico, tipo, caminho, nome, mime, tamanho)
  values (v_id, l.producao_id, l.id, l.tecnico, p_tipo, v_caminho, coalesce(public.producao_texto(p_nome, 160), ''), p_mime, p_tamanho);
  return jsonb_build_object('id', v_id, 'caminho', v_caminho);
end $$;

-- Só um documento que ainda não foi enviado
create or replace function public.producao_documento_apagar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.producao_documentos d where d.id = p_id and d.tecnico = public.producao_uid() and not d.enviado;
end $$;

-- {id?, tipo, descricao, data, valor, documentoId?} → id
create or replace function public.producao_despesa_gravar(p_lugar uuid, p jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  l public.producao_lugares;
  v_id uuid := (p->>'id')::uuid;
  v_doc uuid := (p->>'documentoId')::uuid;
  v_doc_antigo uuid;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if l.convite_fechado then perform public.producao_erro('convite_fechado'); end if;
  if l.estado not in ('aceite', 'enviada', 'devolvida') then perform public.producao_erro('estado_diferente'); end if;
  if v_doc is not null and not exists (
    select 1 from public.producao_documentos d where d.id = v_doc and d.lugar_id = l.id and d.tecnico = l.tecnico and d.tipo = 'despesa') then
    perform public.producao_erro('documento_em_falta');
  end if;
  if v_id is null then
    if (select count(*) from public.producao_despesas x where x.lugar_id = l.id) >= 100 then perform public.producao_erro('limite'); end if;
    insert into public.producao_despesas (producao_id, lugar_id, tecnico, tipo, descricao, data, valor, documento_id)
    values (l.producao_id, l.id, l.tecnico, p->>'tipo', public.producao_texto(p->>'descricao', 200),
            (p->>'data')::date, (p->>'valor')::numeric, v_doc)
    returning id into v_id;
  else
    select x.documento_id into v_doc_antigo from public.producao_despesas x
     where x.id = v_id and x.lugar_id = l.id and x.tecnico = l.tecnico for update;
    if not found then perform public.producao_erro('nao_encontrada'); end if;
    update public.producao_despesas set
      tipo = p->>'tipo', descricao = public.producao_texto(p->>'descricao', 200),
      data = (p->>'data')::date, valor = (p->>'valor')::numeric, documento_id = v_doc
    where id = v_id;
    -- A fotografia trocada só se apaga se nunca foi enviada
    if v_doc_antigo is distinct from v_doc then
      delete from public.producao_documentos d where d.id = v_doc_antigo and not d.enviado;
    end if;
  end if;
  return v_id;
exception
  when not_null_violation or check_violation or invalid_text_representation or invalid_datetime_format
    or datetime_field_overflow or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

create or replace function public.producao_despesa_apagar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare x public.producao_despesas; l public.producao_lugares;
begin
  select * into x from public.producao_despesas d where d.id = p_id and d.tecnico = public.producao_uid();
  if not found then return; end if;
  l := public.producao_lugar_do_tecnico(x.lugar_id);
  if l.estado not in ('aceite', 'enviada', 'devolvida') then perform public.producao_erro('estado_diferente'); end if;
  delete from public.producao_despesas where id = x.id;
  delete from public.producao_documentos d where d.id = x.documento_id and not d.enviado;
end $$;

/* Enviar a folha à produção: uma versão nova, que ninguém volta a mexer.
   `p_versao_anterior` = a última que a app conhece (0 = nenhuma): se outro
   aparelho já enviou, recusa-se em vez de numerar por cima.
   O filme, a produtora e o NIF da folha são SEMPRE os da produção; as despesas
   são as que estão gravadas aqui, não as que a app disser. */
create or replace function public.producao_enviar(
  p_lugar uuid, p_versao_anterior integer, p_folha jsonb, p_ficha jsonb, p_totais jsonb, p_mensagem text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  l public.producao_lugares;
  p public.producoes;
  v_versao integer;
  v_ficha jsonb;
  v_desp jsonb;
  v_faturadas numeric;
  v_reemb numeric;
  v_falta boolean;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if l.convite_fechado then perform public.producao_erro('convite_fechado'); end if;
  if l.estado not in ('aceite', 'enviada', 'devolvida') then perform public.producao_erro('estado_diferente'); end if;
  v_versao := public.producao_ultima_versao(l.id);
  if coalesce(p_versao_anterior, 0) <> v_versao then perform public.producao_erro('versao_diferente'); end if;
  if v_versao >= 100 then perform public.producao_erro('limite'); end if;
  select * into p from public.producoes x where x.id = l.producao_id;

  -- A folha
  if jsonb_typeof(p_folha) is distinct from 'object' or p_folha->>'formato' is distinct from 'publicidade'
     or jsonb_typeof(p_folha->'dias') is distinct from 'array' or jsonb_typeof(p_folha->'tabela') is distinct from 'object'
     or jsonb_typeof(p_folha->'perfil') is distinct from 'object' or jsonb_typeof(p_folha->'projeto') is distinct from 'object' then
    perform public.producao_erro('dados_invalidos');
  end if;
  if jsonb_array_length(p_folha->'dias') not between 1 and 100 then perform public.producao_erro('dados_invalidos'); end if;
  if octet_length(p_folha::text) > 1500000 then perform public.producao_erro('folha_grande'); end if;
  if public.producao_texto(p_folha#>>'{perfil,nome}', 120) is null then perform public.producao_erro('falta_nome'); end if;

  -- A ficha de faturação: completa, ou não segue
  v_ficha := jsonb_build_object(
    'nomeFiscal', public.producao_texto(p_ficha->>'nomeFiscal', 120),
    'nif', upper(regexp_replace(coalesce(p_ficha->>'nif', ''), '[^A-Za-z0-9]', '', 'g')),
    'morada', public.producao_texto(p_ficha->>'morada', 250),
    'iban', upper(regexp_replace(coalesce(p_ficha->>'iban', ''), '[^A-Za-z0-9]', '', 'g')),
    'isento53', (p_ficha->>'isento53')::boolean,
    'dispensaRetencao', (p_ficha->>'dispensaRetencao')::boolean,
    'taxaRetencao', (p_ficha->>'taxaRetencao')::numeric,
    'taxaIva', (p_ficha->>'taxaIva')::numeric);
  if v_ficha->>'nomeFiscal' is null or v_ficha->>'morada' is null
     or v_ficha->>'nif' !~ '^[A-Z0-9]{5,20}$' or v_ficha->>'iban' !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$'
     or v_ficha->>'isento53' is null or v_ficha->>'dispensaRetencao' is null
     or v_ficha->>'taxaRetencao' is null or (v_ficha->>'taxaRetencao')::numeric not between 0 and 100
     or v_ficha->>'taxaIva' is null or (v_ficha->>'taxaIva')::numeric not between 0 and 100 then
    perform public.producao_erro('ficha_incompleta');
  end if;

  -- As despesas, todas com o documento já no Storage
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'tipo', x.tipo, 'descricao', x.descricao, 'data', x.data, 'valor', x.valor,
           'documento', jsonb_build_object('id', d.id, 'nome', d.nome, 'mime', d.mime, 'caminho', d.caminho))
           order by x.data, x.criada_em, x.id), '[]'::jsonb),
         coalesce(sum(x.valor) filter (where x.tipo = 'faturada'), 0),
         coalesce(sum(x.valor) filter (where x.tipo = 'reembolso'), 0),
         coalesce(bool_or(d.id is null or not exists (
           select 1 from storage.objects o where o.bucket_id = 'producao' and o.name = d.caminho)), false)
    into v_desp, v_faturadas, v_reemb, v_falta
    from public.producao_despesas x
    left join public.producao_documentos d on d.id = x.documento_id
   where x.lugar_id = l.id and x.tecnico = l.tecnico;
  if v_falta then perform public.producao_erro('documento_em_falta'); end if;

  -- Os totais: só números, a conta tem de fechar e as despesas têm de ser estas
  if jsonb_typeof(p_totais) is distinct from 'object'
     or exists (select 1 from jsonb_each(p_totais) t(k, v) where jsonb_typeof(t.v) <> 'number' or abs((t.v)::text::numeric) > 1e9)
     or not (p_totais ?& array['base', 'iva', 'retencao', 'liquido', 'despesas', 'reembolsos', 'transferir']) then
    perform public.producao_erro('dados_invalidos');
  end if;
  if abs((p_totais->>'base')::numeric + (p_totais->>'iva')::numeric - (p_totais->>'retencao')::numeric - (p_totais->>'liquido')::numeric) > 0.02
     or abs((p_totais->>'liquido')::numeric + (p_totais->>'reembolsos')::numeric - (p_totais->>'transferir')::numeric) > 0.02 then
    perform public.producao_erro('dados_invalidos');
  end if;
  -- O que entra no recibo e o que é reembolso decide-o a app (REGRAS_FISCAIS,
  -- que um contabilista vai rever): aqui só se confirma que as despesas são
  -- estas, todas, uma vez — sem repetir a regra de cada tipo.
  if abs((p_totais->>'despesas')::numeric + (p_totais->>'reembolsos')::numeric - (v_faturadas + v_reemb)) > 0.02
     or (p_totais->>'despesas')::numeric < -0.005 or (p_totais->>'reembolsos')::numeric < -0.005 then
    perform public.producao_erro('despesas_diferentes');
  end if;

  insert into public.producao_envios (producao_id, lugar_id, versao, folha, ficha, despesas, totais, regras, mensagem)
  values (l.producao_id, l.id, v_versao + 1,
    jsonb_set(p_folha, '{projeto}', (p_folha->'projeto') || jsonb_build_object('filme', p.nome, 'produtora', p.produtora, 'nifProdutora', p.nif)),
    v_ficha, v_desp, p_totais,
    jsonb_build_object('heA', p.he_a, 'heB', p.he_b, 'descanso', p.descanso),
    public.producao_nota(p_mensagem, 2000));
  update public.producao_documentos d set enviado = true
   where d.id in (select x.documento_id from public.producao_despesas x where x.lugar_id = l.id and x.tecnico = l.tecnico);
  update public.producao_lugares set estado = 'enviada', nota_devolucao = null, aprovada_em = null, aprovada_versao = null where id = l.id;
  perform public.producao_registar(l.producao_id, l.id, 'tecnico', 'enviada', v_versao + 1);
  return public.producao_ligacao(l.id);
exception
  when invalid_text_representation or numeric_value_out_of_range or check_violation then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

/* O recibo emitido (o PDF e os valores que lá estão). Só depois de aprovada.
   Enviar outro substitui o anterior, que fica no histórico. */
create or replace function public.producao_recibo_gravar(p_lugar uuid, p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare l public.producao_lugares; v_doc uuid := (p->>'documentoId')::uuid; v_caminho text;
begin
  l := public.producao_lugar_do_tecnico(p_lugar);
  if l.estado not in ('aprovada', 'paga') then perform public.producao_erro('estado_diferente'); end if;
  select d.caminho into v_caminho from public.producao_documentos d
   where d.id = v_doc and d.lugar_id = l.id and d.tecnico = l.tecnico and d.tipo = 'recibo';
  if v_caminho is null or not exists (select 1 from storage.objects o where o.bucket_id = 'producao' and o.name = v_caminho) then
    perform public.producao_erro('documento_em_falta');
  end if;
  update public.producao_recibos set substituido_em = now() where lugar_id = l.id and substituido_em is null;
  insert into public.producao_recibos (producao_id, lugar_id, versao, numero, base, iva, retencao, total, documento_id)
  values (l.producao_id, l.id, coalesce(l.aprovada_versao, public.producao_ultima_versao(l.id)), public.producao_texto(p->>'numero', 60),
          (p->>'base')::numeric, coalesce((p->>'iva')::numeric, 0), coalesce((p->>'retencao')::numeric, 0),
          round((p->>'base')::numeric, 2) + round(coalesce((p->>'iva')::numeric, 0), 2) - round(coalesce((p->>'retencao')::numeric, 0), 2), v_doc);
  update public.producao_documentos set enviado = true where id = v_doc;
  perform public.producao_registar(l.producao_id, l.id, 'tecnico', 'recibo', l.aprovada_versao);
  return public.producao_ligacao(l.id);
exception
  when not_null_violation or check_violation or invalid_text_representation or numeric_value_out_of_range then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

-- ─── Permissões ───────────────────────────────────────────────────────────────
-- A Supabase dá EXECUTE ao anon e ao authenticated em cada função nova. Fecha-se
-- tudo o que se chama producao_* e abre-se uma a uma.

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as nome from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'producao\_%'
      -- a da 0012, que as políticas do Storage chamam com as permissões de quem
      -- pede: correr esta migração outra vez não lhe pode tirar o EXECUTE
      and p.proname <> 'producao_ficheiro_pode'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nome);
  end loop;
end $$;

-- Produtora
grant execute on function
  public.producao_criar(jsonb), public.producao_editar(uuid, jsonb),
  public.producao_lugares_juntar(uuid, uuid, jsonb, jsonb),
  public.producao_departamento_editar(uuid, jsonb), public.producao_departamento_tirar(uuid),
  public.producao_lugar_editar(uuid, text, text), public.producao_lugar_tirar(uuid),
  public.producao_convite_renovar(uuid, text, text),
  public.producao_decidir(uuid, text, integer, text, date, text),
  public.producao_fechar(uuid), public.producao_reabrir(uuid), public.producao_apagar(uuid),
  public.producao_lista(), public.producao_ver(uuid), public.producao_equipa()
to authenticated;

-- Técnico
grant execute on function
  public.producao_aceitar(text, text), public.producao_minhas(), public.producao_religar(uuid, text),
  public.producao_desistir(uuid),
  public.producao_documento_novo(uuid, text, text, text, integer), public.producao_documento_apagar(uuid),
  public.producao_despesa_gravar(uuid, jsonb), public.producao_despesa_apagar(uuid),
  public.producao_enviar(uuid, integer, jsonb, jsonb, jsonb, text),
  public.producao_recibo_gravar(uuid, jsonb)
to authenticated;

-- Os dois
grant execute on function public.producao_envio_ver(uuid, integer) to authenticated;

-- O convite abre-se antes de ter conta
grant execute on function public.producao_convite(text) to anon, authenticated;
