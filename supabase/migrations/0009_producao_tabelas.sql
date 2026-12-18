-- 0009 — WrapSheet Produção: as tabelas (16/12/2026).
--
-- A produtora cria uma produção com departamentos e lugares; cada lugar tem um
-- convite (código de 6 letras). O técnico aceita, preenche a folha na conta
-- DELE e envia. A produtora só vê cópias: cada envio é uma fotografia da folha
-- naquele momento (v1, v2…), que ninguém volta a mexer.
--
-- ADITIVO: só tabelas novas. Nada toca em projects, profiles, entitlements nem
-- em pdf_exports, e uma versão antiga da app não sabe que isto existe.
--
-- Quem vê o quê (é a regra mais importante deste ficheiro):
--   • a produtora (producoes.dono) lê as produções dela e as folhas ENVIADAS;
--   • o técnico lê só o que é dele, pelas funções da 0011 — nunca os lugares
--     dos outros, nem os orçamentos, nem os nomes;
--   • ninguém escreve diretamente numa tabela: só há SELECT nas políticas, e
--     todas as mudanças passam pelas funções da 0011, que validam o estado.
-- A Supabase dá TUDO ao anon e ao authenticated em cada tabela nova; por isso
-- há um `revoke all` explícito antes de abrir o que é preciso.
--
-- Todas as ligações a auth.users são `cascade` ou `set null`: apagar a conta
-- (RPC delete_user) tem de continuar a funcionar.

-- ─── Produções ────────────────────────────────────────────────────────────────

create table if not exists public.producoes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120),
  produtora text not null check (char_length(produtora) between 1 and 120),
  nif text not null default '' check (char_length(nif) <= 30),
  inicio date not null,
  fim date not null,
  agencia text check (char_length(agencia) <= 120),
  cliente text check (char_length(cliente) <= 120),
  -- {produtora|agencia|cliente: "data:image/png;base64,…"} já reduzidos na app
  logos jsonb not null default '{}'::jsonb
    check (jsonb_typeof(logos) = 'object' and pg_column_size(logos) <= 1000000),
  -- O acordo de horas DESTA produção. he_a = "a partir da 12.ª hora", como no
  -- perfil da app (o limiar do motor é he_a - 1). Só horas: nunca valores em €.
  he_a numeric(4,1) not null default 12 check (he_a between 2 and 25),
  he_b numeric(4,1) not null default 19,
  descanso numeric(4,1) not null default 10 check (descanso between 0 and 24),
  criada_em timestamptz not null default now(),
  -- Fechada = só leitura, para os dois lados
  fechada_em timestamptz,
  -- Os dados fiscais já foram apagados (ver producao_manutencao, 0012)
  dados_apagados_em timestamptz,
  constraint producoes_datas_ok check (fim >= inicio and fim - inicio <= 366),
  constraint producoes_horas_ok check (he_b > he_a and he_b <= 25)
);
create index if not exists producoes_dono_idx on public.producoes (dono, inicio desc);

create table if not exists public.producao_departamentos (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  ordem integer not null default 0,
  -- Escrito pela produtora. A app nunca sugere um valor.
  orcamento numeric(12,2) check (orcamento is null or orcamento >= 0)
);
create unique index if not exists producao_departamentos_nome_idx
  on public.producao_departamentos (producao_id, lower(nome));

-- ─── Lugares e convites ───────────────────────────────────────────────────────

create table if not exists public.producao_lugares (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  departamento_id uuid not null references public.producao_departamentos(id) on delete cascade,
  -- Com vírgula: um lugar novo entra logo a seguir a outro sem renumerar tudo
  ordem double precision not null default 0,
  -- Indicativos (quem a produtora espera). Depois de enviada, valem os da folha.
  nome text check (char_length(nome) <= 80),
  funcao text check (char_length(funcao) <= 80),
  estado text not null default 'convidado'
    check (estado in ('convidado', 'aceite', 'enviada', 'devolvida', 'aprovada', 'paga')),
  -- Pessoa trocada ou convite cancelado DEPOIS de enviar: a folha fica, mas já
  -- não se envia nada por este lugar
  convite_fechado boolean not null default false,
  tecnico uuid references auth.users(id) on delete set null,
  -- O id da folha na conta do técnico (projects.id). Nunca mostrado à produtora.
  folha_id text check (char_length(folha_id) <= 64),
  aceite_em timestamptz,
  nota_devolucao text check (char_length(nota_devolucao) <= 1000),
  aprovada_em timestamptz,
  aprovada_versao integer,
  paga_em date,
  paga_ref text check (char_length(paga_ref) <= 80),
  criado_em timestamptz not null default now()
);
create index if not exists producao_lugares_producao_idx on public.producao_lugares (producao_id);
create index if not exists producao_lugares_departamento_idx on public.producao_lugares (departamento_id);
-- Uma folha do técnico serve um lugar só
create unique index if not exists producao_lugares_folha_idx
  on public.producao_lugares (tecnico, folha_id) where tecnico is not null and folha_id is not null;

-- Os códigos NUNCA se apagam: um código cancelado não pode voltar a sair para
-- outra pessoa, e quem o tem recebe "este convite foi cancelado" em vez de
-- "código errado".
create table if not exists public.producao_codigos (
  codigo text primary key check (codigo ~ '^[A-Z]{6}$'),
  producao_id uuid references public.producoes(id) on delete set null,
  lugar_id uuid references public.producao_lugares(id) on delete set null,
  criado_em timestamptz not null default now(),
  usado_em timestamptz,
  anulado_em timestamptz,
  -- Quem o usou: é assim que a app dele sabe que o convite foi cancelado
  tecnico uuid references auth.users(id) on delete set null,
  folha_id text check (char_length(folha_id) <= 64)
);
create index if not exists producao_codigos_producao_idx on public.producao_codigos (producao_id);
create index if not exists producao_codigos_tecnico_idx on public.producao_codigos (tecnico) where tecnico is not null;
-- Um lugar tem um convite válido de cada vez
create unique index if not exists producao_codigos_ativo_idx
  on public.producao_codigos (lugar_id) where anulado_em is null and lugar_id is not null;

-- ─── Envios (fotografias da folha) ────────────────────────────────────────────

create table if not exists public.producao_envios (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  lugar_id uuid not null references public.producao_lugares(id) on delete cascade,
  versao integer not null check (versao >= 1),
  enviado_em timestamptz not null default now(),
  folha jsonb not null check (jsonb_typeof(folha) = 'object'),
  -- Ficha de faturação no momento do envio (NIF, nome fiscal, morada, IBAN…)
  ficha jsonb not null default '{}'::jsonb check (jsonb_typeof(ficha) = 'object'),
  despesas jsonb not null default '[]'::jsonb check (jsonb_typeof(despesas) = 'array'),
  -- Os totais que o técnico viu ao enviar (a app confirma-os com o motor)
  totais jsonb not null default '{}'::jsonb check (jsonb_typeof(totais) = 'object'),
  -- O acordo de horas em vigor quando a folha foi enviada
  regras jsonb not null default '{}'::jsonb,
  -- Recado do técnico com este envio (opcional)
  mensagem text check (char_length(mensagem) <= 2000),
  constraint producao_envios_versao_unica unique (lugar_id, versao)
);
create index if not exists producao_envios_producao_idx on public.producao_envios (producao_id);

-- ─── Despesas, documentos e recibos ───────────────────────────────────────────

create table if not exists public.producao_documentos (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  lugar_id uuid not null references public.producao_lugares(id) on delete cascade,
  tecnico uuid references auth.users(id) on delete set null,
  tipo text not null check (tipo in ('despesa', 'recibo')),
  -- Caminho do ficheiro no bucket privado "producao" (ver 0012)
  caminho text not null unique check (char_length(caminho) <= 200),
  nome text not null default '' check (char_length(nome) <= 160),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  tamanho integer not null check (tamanho between 1 and 10485760),
  -- Só depois de ir num envio (ou num recibo) é que a produtora o pode abrir
  enviado boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists producao_documentos_lugar_idx on public.producao_documentos (lugar_id);
create index if not exists producao_documentos_producao_idx on public.producao_documentos (producao_id);
create index if not exists producao_documentos_tecnico_idx on public.producao_documentos (tecnico);

-- As despesas que o técnico está a juntar. A produtora NÃO as lê daqui: só as
-- vê dentro de um envio, como estavam nesse momento.
create table if not exists public.producao_despesas (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  lugar_id uuid not null references public.producao_lugares(id) on delete cascade,
  tecnico uuid not null references auth.users(id) on delete cascade,
  -- faturada  = o técnico fatura-a no recibo dele (com IVA e IRS)
  -- reembolso = fatura em nome da produtora (sem IVA nem IRS)
  tipo text not null check (tipo in ('faturada', 'reembolso')),
  descricao text not null check (char_length(descricao) between 1 and 200),
  data date not null,
  valor numeric(12,2) not null check (valor > 0 and valor <= 1000000),
  documento_id uuid references public.producao_documentos(id) on delete set null,
  criada_em timestamptz not null default now()
);
create index if not exists producao_despesas_lugar_idx on public.producao_despesas (lugar_id);
create index if not exists producao_despesas_tecnico_idx on public.producao_despesas (tecnico);
create index if not exists producao_despesas_producao_idx on public.producao_despesas (producao_id);
create index if not exists producao_despesas_documento_idx on public.producao_despesas (documento_id);

create table if not exists public.producao_recibos (
  id uuid primary key default gen_random_uuid(),
  producao_id uuid not null references public.producoes(id) on delete cascade,
  lugar_id uuid not null references public.producao_lugares(id) on delete cascade,
  -- A versão aprovada a que o recibo diz respeito
  versao integer not null,
  numero text check (char_length(numero) <= 60),
  base numeric(12,2) not null check (base >= 0),
  iva numeric(12,2) not null default 0 check (iva >= 0),
  retencao numeric(12,2) not null default 0 check (retencao >= 0),
  total numeric(12,2) not null,
  documento_id uuid references public.producao_documentos(id) on delete set null,
  enviado_em timestamptz not null default now(),
  -- Trocado por outro: fica o rasto, mas só o último conta
  substituido_em timestamptz
);
create index if not exists producao_recibos_producao_idx on public.producao_recibos (producao_id);
create index if not exists producao_recibos_documento_idx on public.producao_recibos (documento_id);
create unique index if not exists producao_recibos_atual_idx
  on public.producao_recibos (lugar_id) where substituido_em is null;

-- ─── Histórico, emails e limpeza ──────────────────────────────────────────────

create table if not exists public.producao_eventos (
  id bigint generated always as identity primary key,
  producao_id uuid not null references public.producoes(id) on delete cascade,
  lugar_id uuid references public.producao_lugares(id) on delete cascade,
  em timestamptz not null default now(),
  autor text not null check (autor in ('produtora', 'tecnico', 'sistema')),
  tipo text not null check (char_length(tipo) <= 40),
  versao integer,
  nota text check (char_length(nota) <= 1000)
);
create index if not exists producao_eventos_lugar_idx on public.producao_eventos (lugar_id, em);
create index if not exists producao_eventos_producao_idx on public.producao_eventos (producao_id, em);

-- O registo dos emails (sem o endereço nem o texto): serve o limite diário e
-- saber se um aviso saiu
create table if not exists public.producao_emails (
  id bigint generated always as identity primary key,
  producao_id uuid references public.producoes(id) on delete cascade,
  lugar_id uuid references public.producao_lugares(id) on delete set null,
  tipo text not null check (char_length(tipo) <= 40),
  em timestamptz not null default now(),
  -- enviado | sem_chave | limite | sem_email | erro
  resultado text not null check (char_length(resultado) <= 40),
  pedido_id bigint
);
create index if not exists producao_emails_em_idx on public.producao_emails (em);
create index if not exists producao_emails_producao_idx on public.producao_emails (producao_id);
create index if not exists producao_emails_lugar_idx on public.producao_emails (lugar_id);

-- Códigos errados por pessoa/endereço (guardado em md5), para travar quem
-- esteja a adivinhar convites. Limpa-se todos os dias.
create table if not exists public.producao_tentativas (
  id bigint generated always as identity primary key,
  chave text not null check (char_length(chave) <= 64),
  em timestamptz not null default now()
);
create index if not exists producao_tentativas_idx on public.producao_tentativas (chave, em);

-- Ficheiros por apagar do Storage. Apagar a linha de storage.objects por SQL
-- deixava o ficheiro lá; quem o apaga a sério é a Edge Function
-- producao-limpeza, que lê esta lista.
create table if not exists public.producao_ficheiros_apagar (
  caminho text primary key,
  desde timestamptz not null default now()
);

-- ─── RLS: tudo fechado, e depois só o que é preciso ───────────────────────────

alter table public.producoes enable row level security;
alter table public.producao_departamentos enable row level security;
alter table public.producao_lugares enable row level security;
alter table public.producao_codigos enable row level security;
alter table public.producao_envios enable row level security;
alter table public.producao_documentos enable row level security;
alter table public.producao_despesas enable row level security;
alter table public.producao_recibos enable row level security;
alter table public.producao_eventos enable row level security;
alter table public.producao_emails enable row level security;
alter table public.producao_tentativas enable row level security;
alter table public.producao_ficheiros_apagar enable row level security;

revoke all on
  public.producoes, public.producao_departamentos, public.producao_lugares,
  public.producao_codigos, public.producao_envios, public.producao_documentos,
  public.producao_despesas, public.producao_recibos, public.producao_eventos,
  public.producao_emails, public.producao_tentativas, public.producao_ficheiros_apagar
from public, anon, authenticated;

-- A produtora: as produções dela…
drop policy if exists producoes_ler on public.producoes;
create policy producoes_ler on public.producoes
  for select to authenticated using (dono = (select auth.uid()));

-- …e o que está dentro delas
drop policy if exists producao_departamentos_ler on public.producao_departamentos;
create policy producao_departamentos_ler on public.producao_departamentos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

drop policy if exists producao_lugares_ler on public.producao_lugares;
create policy producao_lugares_ler on public.producao_lugares
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

drop policy if exists producao_codigos_ler on public.producao_codigos;
create policy producao_codigos_ler on public.producao_codigos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

drop policy if exists producao_envios_ler on public.producao_envios;
create policy producao_envios_ler on public.producao_envios
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

drop policy if exists producao_recibos_ler on public.producao_recibos;
create policy producao_recibos_ler on public.producao_recibos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

drop policy if exists producao_eventos_ler on public.producao_eventos;
create policy producao_eventos_ler on public.producao_eventos
  for select to authenticated
  using (producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())));

-- Documentos: o técnico os dele; a produtora só os que já lhe foram enviados
drop policy if exists producao_documentos_ler on public.producao_documentos;
create policy producao_documentos_ler on public.producao_documentos
  for select to authenticated
  using (
    tecnico = (select auth.uid())
    or (enviado and producao_id in (select p.id from public.producoes p where p.dono = (select auth.uid())))
  );

-- Despesas por enviar: só o técnico
drop policy if exists producao_despesas_ler on public.producao_despesas;
create policy producao_despesas_ler on public.producao_despesas
  for select to authenticated using (tecnico = (select auth.uid()));

-- producao_emails, producao_tentativas e producao_ficheiros_apagar não têm
-- política nenhuma: só as funções do servidor lhes tocam.

grant select on
  public.producoes, public.producao_departamentos, public.producao_envios,
  public.producao_recibos, public.producao_eventos
to authenticated;

-- Sem a conta do técnico nem o id da folha dele
grant select (
  id, producao_id, departamento_id, ordem, nome, funcao, estado, convite_fechado,
  aceite_em, nota_devolucao, aprovada_em, aprovada_versao, paga_em, paga_ref, criado_em
) on public.producao_lugares to authenticated;
grant select (codigo, producao_id, lugar_id, criado_em, usado_em, anulado_em)
  on public.producao_codigos to authenticated;
grant select (id, producao_id, lugar_id, tipo, caminho, nome, mime, tamanho, enviado, criado_em)
  on public.producao_documentos to authenticated;
grant select (id, producao_id, lugar_id, tipo, descricao, data, valor, documento_id, criada_em)
  on public.producao_despesas to authenticated;

-- ─── Ficheiros: apagar a linha põe o ficheiro na lista de limpeza ─────────────

create or replace function public.producao_documento_apagado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.producao_ficheiros_apagar (caminho) values (old.caminho)
  on conflict (caminho) do nothing;
  return old;
end $$;
revoke all on function public.producao_documento_apagado() from public, anon, authenticated;

drop trigger if exists producao_documento_apagado on public.producao_documentos;
create trigger producao_documento_apagado
  after delete on public.producao_documentos
  for each row execute function public.producao_documento_apagado();
