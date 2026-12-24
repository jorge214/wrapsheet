-- 0016 — WrapSheet Produção: a produtora passa a existir por si (24/12/2026).
--
-- Até aqui uma produção pertencia à CONTA que a criou (producoes.dono). Passa a
-- pertencer a uma produtora (producao_empresas), e a conta é membro dela
-- (producao_membros). Por agora cada produtora tem uma conta; a estrutura já
-- aguenta várias, mas ainda não há ecrãs nem funções para convidar ninguém.
--
-- O que NÃO muda: o nome, o NIF e o logótipo continuam COPIADOS em cada
-- produção. Mudar a ficha da produtora só vale para as produções seguintes: as
-- que já existem (e as folhas já faturadas) ficam como estavam.
--
-- Apagar a conta:
--   • a produtora ainda tem outra conta → as produções ficam;
--   • era a única → sai tudo, como antes (os técnicos ficam com as suas folhas).
--
-- ADITIVO: duas tabelas novas, uma coluna nova (preenchida aqui para o que já
-- existe e por um gatilho daí em diante, para a web antiga continuar a criar
-- produções sem saber disto) e funções novas. `dono` fica, só como "quem criou".
-- As políticas da 0009 passam a perguntar pela produtora em vez da conta; para
-- quem já tinha produções o resultado é o mesmo.
-- Correr ANTES de publicar a web que a usa.

-- ─── Tabelas ──────────────────────────────────────────────────────────────────

create table if not exists public.producao_empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 120),
  nif text not null default '' check (char_length(nif) <= 30),
  -- data URI já reduzido na app, como em producoes.logos
  logo text check (char_length(logo) <= 320000),
  criada_em timestamptz not null default now(),
  mudada_em timestamptz not null default now()
);

create table if not exists public.producao_membros (
  empresa_id uuid not null references public.producao_empresas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null default 'dona' check (papel in ('dona', 'membro')),
  criado_em timestamptz not null default now(),
  primary key (empresa_id, user_id)
);
create index if not exists producao_membros_user_idx on public.producao_membros (user_id);

alter table public.producao_empresas enable row level security;
alter table public.producao_membros enable row level security;
revoke all on public.producao_empresas, public.producao_membros from public, anon, authenticated;

alter table public.producoes add column if not exists empresa_id uuid references public.producao_empresas(id) on delete cascade;
create index if not exists producoes_empresa_idx on public.producoes (empresa_id, inicio desc);

-- `dono` = quem criou. Apagar essa conta já não leva a produção atrás: quem
-- decide isso é producao_membro_saiu, mais abaixo.
alter table public.producoes alter column dono drop not null;
alter table public.producoes drop constraint if exists producoes_dono_fkey;
alter table public.producoes add constraint producoes_dono_fkey
  foreign key (dono) references auth.users(id) on delete set null;

-- ─── Quem sou eu ──────────────────────────────────────────────────────────────

-- As produtoras de que a conta com sessão faz parte. Corre com os direitos do
-- dono para as políticas a poderem usar sem se chamarem umas às outras.
create or replace function public.producao_minhas_empresas()
returns setof uuid
language sql stable security definer set search_path = ''
as $$ select m.empresa_id from public.producao_membros m where m.user_id = auth.uid() $$;
revoke all on function public.producao_minhas_empresas() from public, anon, authenticated;
grant execute on function public.producao_minhas_empresas() to authenticated;

-- A produtora de uma conta (a primeira de que fez parte); null = nenhuma
create or replace function public.producao_empresa_de(p_uid uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$ select m.empresa_id from public.producao_membros m where m.user_id = p_uid order by m.criado_em, m.empresa_id limit 1 $$;
revoke all on function public.producao_empresa_de(uuid) from public, anon, authenticated;

create or replace function public.producao_empresa_nova(p_uid uuid, p_nome text, p_nif text, p_logo text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v uuid;
begin
  insert into public.producao_empresas (nome, nif, logo) values (p_nome, coalesce(p_nif, ''), p_logo) returning id into v;
  insert into public.producao_membros (empresa_id, user_id, papel) values (v, p_uid, 'dona');
  return v;
end $$;
revoke all on function public.producao_empresa_nova(uuid, text, text, text) from public, anon, authenticated;

-- ─── O que já existe ──────────────────────────────────────────────────────────

-- Cada conta com produções fica com a sua produtora, com os dados da última
do $$
declare r record; v uuid;
begin
  for r in
    select distinct on (p.dono) p.dono, p.produtora, p.nif, p.logos->>'produtora' as logo
      from public.producoes p where p.empresa_id is null and p.dono is not null
     order by p.dono, p.criada_em desc
  loop
    v := coalesce(public.producao_empresa_de(r.dono), public.producao_empresa_nova(r.dono, r.produtora, r.nif, r.logo));
    update public.producoes set empresa_id = v where dono = r.dono and empresa_id is null;
  end loop;
end $$;

-- E daqui para a frente: uma produção sem produtora fica na da conta que a
-- cria. Uma web antiga (ou uma conta que saltou a ficha) ganha-a neste momento.
create or replace function public.producao_por_empresa()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('producao_empresa:' || new.dono::text, 0));
  new.empresa_id := coalesce(public.producao_empresa_de(new.dono),
    public.producao_empresa_nova(new.dono, new.produtora, new.nif, new.logos->>'produtora'));
  return new;
end $$;
revoke all on function public.producao_por_empresa() from public, anon, authenticated;
create or replace trigger producao_por_empresa before insert on public.producoes
  for each row when (new.empresa_id is null and new.dono is not null) execute function public.producao_por_empresa();

alter table public.producoes alter column empresa_id set not null;

-- A última conta saiu (apagou-se): a produtora vai com ela, e com ela as produções
create or replace function public.producao_membro_saiu()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.producao_empresas e where e.id = old.empresa_id for update;
  delete from public.producao_empresas e where e.id = old.empresa_id
     and not exists (select 1 from public.producao_membros m where m.empresa_id = old.empresa_id);
  return null;
end $$;
revoke all on function public.producao_membro_saiu() from public, anon, authenticated;
create or replace trigger producao_membro_saiu after delete on public.producao_membros
  for each row execute function public.producao_membro_saiu();

-- ─── Quem vê o quê ────────────────────────────────────────────────────────────

drop policy if exists producao_empresas_ler on public.producao_empresas;
create policy producao_empresas_ler on public.producao_empresas
  for select to authenticated using (id in (select public.producao_minhas_empresas()));

-- Cada um só vê que ELE é membro; a lista da equipa virá com os ecrãs dela
drop policy if exists producao_membros_ler on public.producao_membros;
create policy producao_membros_ler on public.producao_membros
  for select to authenticated using (user_id = (select auth.uid()));

grant select on public.producao_empresas, public.producao_membros to authenticated;

drop policy if exists producoes_ler on public.producoes;
create policy producoes_ler on public.producoes
  for select to authenticated using (empresa_id in (select public.producao_minhas_empresas()));

drop policy if exists producao_departamentos_ler on public.producao_departamentos;
create policy producao_departamentos_ler on public.producao_departamentos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_lugares_ler on public.producao_lugares;
create policy producao_lugares_ler on public.producao_lugares
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_codigos_ler on public.producao_codigos;
create policy producao_codigos_ler on public.producao_codigos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_envios_ler on public.producao_envios;
create policy producao_envios_ler on public.producao_envios
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_recibos_ler on public.producao_recibos;
create policy producao_recibos_ler on public.producao_recibos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_eventos_ler on public.producao_eventos;
create policy producao_eventos_ler on public.producao_eventos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())));

drop policy if exists producao_documentos_ler on public.producao_documentos;
create policy producao_documentos_ler on public.producao_documentos
  for select to authenticated
  using (
    tecnico = (select auth.uid())
    or (enviado and producao_id in (select p.id from public.producoes p where p.empresa_id in (select public.producao_minhas_empresas())))
  );

-- As três funções que perguntavam pela conta. Tudo o resto passa por elas.

create or replace function public.producao_minha(p_id uuid, p_aberta boolean default true)
returns public.producoes
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes;
begin
  perform public.producao_uid(); -- sem sessão, o erro é outro
  select * into v from public.producoes p
   where p.id = p_id and p.empresa_id in (select public.producao_minhas_empresas()) for update;
  if not found then perform public.producao_erro('nao_encontrada'); end if;
  if p_aberta and v.fechada_em is not null then perform public.producao_erro('fechada'); end if;
  return v;
end $$;

create or replace function public.producao_envio_ver(p_lugar uuid, p_versao integer default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := public.producao_uid(); v jsonb;
begin
  if not exists (
    select 1 from public.producao_lugares l join public.producoes p on p.id = l.producao_id
     where l.id = p_lugar and (l.tecnico = v_uid or p.empresa_id in (select public.producao_minhas_empresas()))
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

create or replace function public.producao_ficheiro_pode(p_caminho text, p_acao text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.producao_documentos d
     where d.caminho = p_caminho
       and case p_acao
         when 'subir' then d.tecnico = auth.uid() and not d.enviado and d.criado_em > now() - interval '1 day'
         when 'ler' then d.tecnico = auth.uid()
           or (d.enviado and exists (select 1 from public.producoes p
                where p.id = d.producao_id and p.empresa_id in (select public.producao_minhas_empresas())))
         else false end)
$$;

-- ─── A ficha da produtora ─────────────────────────────────────────────────────

-- null = esta conta ainda não tem produtora. `sozinha` = apagar esta conta
-- apaga também a produtora e as produções dela (a app avisa antes).
create or replace function public.producao_empresa()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', e.id, 'nome', e.nome, 'nif', e.nif, 'logo', e.logo,
      'producoes', (select count(*) from public.producoes p where p.empresa_id = e.id)::int,
      'sozinha', (select count(*) from public.producao_membros m where m.empresa_id = e.id) = 1)
    from public.producao_empresas e where e.id = public.producao_empresa_de(public.producao_uid())
$$;

/* {nome, nif, logo}: cria a ficha, ou muda só as chaves que vierem (logo null =
   tirar). As produções que já existem não mudam. */
create or replace function public.producao_empresa_gravar(p jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := public.producao_uid(); v_id uuid; v_logo text;
begin
  if jsonb_typeof(p) is distinct from 'object' then perform public.producao_erro('dados_invalidos'); end if;
  v_logo := public.producao_logos(jsonb_build_object('produtora', p->'logo'))->>'produtora';
  perform pg_advisory_xact_lock(hashtextextended('producao_empresa:' || v_uid::text, 0));
  v_id := public.producao_empresa_de(v_uid);
  if v_id is null then
    perform public.producao_empresa_nova(v_uid, public.producao_texto(p->>'nome', 120), public.producao_texto(p->>'nif', 30), v_logo);
  else
    if not exists (select 1 from public.producao_membros m where m.empresa_id = v_id and m.user_id = v_uid and m.papel = 'dona') then
      perform public.producao_erro('nao_encontrada');
    end if;
    update public.producao_empresas e set
      nome = case when p ? 'nome' then public.producao_texto(p->>'nome', 120) else e.nome end,
      nif = case when p ? 'nif' then coalesce(public.producao_texto(p->>'nif', 30), '') else e.nif end,
      logo = case when p ? 'logo' then v_logo else e.logo end,
      mudada_em = now()
    where e.id = v_id;
  end if;
  return public.producao_empresa();
exception
  when not_null_violation or check_violation then
    perform public.producao_erro('dados_invalidos');
    return null;
end $$;

revoke all on function public.producao_empresa(), public.producao_empresa_gravar(jsonb) from public, anon, authenticated;
grant execute on function public.producao_empresa(), public.producao_empresa_gravar(jsonb) to authenticated;
