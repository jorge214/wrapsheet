-- 0012 — WrapSheet Produção: os ficheiros (fotografias das despesas e PDF dos
-- recibos) e o prazo para apagar os dados fiscais.
--
-- ADITIVO: um bucket privado novo, duas políticas no Storage só para esse
-- bucket, e funções novas.
--
-- O ficheiro só entra e só sai com a linha dele em producao_documentos:
--   • enviar: só para um caminho que producao_documento_novo acabou de dar a
--     esta conta — não há como escrever na pasta de outra pessoa;
--   • abrir: o técnico os dele; a produtora só os que já foram num envio dela;
--   • ninguém apaga nem troca um ficheiro pela app: um documento enviado é a
--     prova do que foi enviado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('producao', 'producao', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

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
           or (d.enviado and exists (select 1 from public.producoes p where p.id = d.producao_id and p.dono = auth.uid()))
         else false end)
$$;
revoke all on function public.producao_ficheiro_pode(text, text) from public, anon, authenticated;
-- As políticas correm com as permissões de quem pede: precisa de a poder chamar
grant execute on function public.producao_ficheiro_pode(text, text) to authenticated;

drop policy if exists producao_subir on storage.objects;
create policy producao_subir on storage.objects
  for insert to authenticated
  with check (bucket_id = 'producao' and public.producao_ficheiro_pode(name, 'subir'));

drop policy if exists producao_ler on storage.objects;
create policy producao_ler on storage.objects
  for select to authenticated
  using (bucket_id = 'producao' and public.producao_ficheiro_pode(name, 'ler'));

-- ─── Prazo dos dados fiscais (RGPD) ───────────────────────────────────────────

/* Apaga os dados fiscais de UMA produção. Sai: NIF, nome fiscal, morada e IBAN
   dos técnicos, emails, telefones, condições e notas das folhas, fotografias,
   recibos, notas e referências de pagamento. Fica: nomes, funções, dias, horas
   e totais — o histórico de custos da produtora. */
create or replace function public.producao_apagar_dados(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.producao_recibos where producao_id = p_id;
  delete from public.producao_despesas where producao_id = p_id;
  delete from public.producao_documentos where producao_id = p_id; -- e o ficheiro vai para a lista de limpeza
  update public.producao_envios e set
    folha = jsonb_build_object(
      'formato', e.folha->'formato',
      'perfil', jsonb_build_object('nome', e.folha#>'{perfil,nome}', 'funcao', e.folha#>'{perfil,funcao}',
                                   'departamento', e.folha#>'{perfil,departamento}'),
      'projeto', e.folha->'projeto', 'dias', e.folha->'dias', 'tabela', e.folha->'tabela', 'fiscal', e.folha->'fiscal'),
    -- Só o regime, que é o que faz os totais baterem certo
    ficha = jsonb_strip_nulls(jsonb_build_object('isento53', e.ficha->'isento53', 'dispensaRetencao', e.ficha->'dispensaRetencao',
                                                 'taxaRetencao', e.ficha->'taxaRetencao', 'taxaIva', e.ficha->'taxaIva')),
    despesas = (select coalesce(jsonb_agg(jsonb_build_object('tipo', x.v->'tipo', 'data', x.v->'data', 'valor', x.v->'valor', 'descricao', '')), '[]'::jsonb)
                  from jsonb_array_elements(e.despesas) as x(v)),
    mensagem = null
  where e.producao_id = p_id;
  update public.producao_lugares set nota_devolucao = null, paga_ref = null where producao_id = p_id;
  update public.producao_eventos set nota = null where producao_id = p_id;
  update public.producoes set dados_apagados_em = now(), fechada_em = coalesce(fechada_em, now()) where id = p_id;
  perform public.producao_registar(p_id, null, 'sistema', 'dados_apagados');
end $$;

/* Corre todos os dias (pg_cron). O prazo está aqui (c_prazo) e em
   src/producao/retencao.ts, que o mostra à produtora; um teste confirma que
   dizem o mesmo. */
create or replace function public.producao_manutencao()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c_prazo constant interval := interval '12 months';
  r record;
  v_fechadas integer := 0;
  v_apagadas integer := 0;
  v_cfg jsonb;
begin
  -- 1. Uma produção esquecida fecha-se sozinha: acabou há mais de 12 meses e
  --    ninguém lhe mexe há 12 meses. Sem isto os dados ficavam para sempre.
  for r in
    select p.id from public.producoes p
     where p.fechada_em is null and p.fim < current_date - c_prazo and p.criada_em < now() - c_prazo
       and not exists (select 1 from public.producao_eventos e where e.producao_id = p.id and e.em > now() - c_prazo)
     for update
  loop
    update public.producoes set fechada_em = now() where id = r.id;
    perform public.producao_registar(r.id, null, 'sistema', 'fechada');
    v_fechadas := v_fechadas + 1;
  end loop;

  -- 2. Fechadas há 12 meses: apagam-se os dados fiscais
  for r in
    select p.id from public.producoes p
     where p.dados_apagados_em is null and p.fechada_em < now() - c_prazo for update
  loop
    perform public.producao_apagar_dados(r.id);
    v_apagadas := v_apagadas + 1;
  end loop;

  -- 3. Ficheiros que nunca foram enviados: de contas apagadas, ou esquecidos
  delete from public.producao_documentos d
   where not d.enviado
     and (d.tecnico is null
          or (d.criado_em < now() - interval '2 days'
              and not exists (select 1 from public.producao_despesas x where x.documento_id = d.id)));

  -- 4. Registos que já não servem
  delete from public.producao_tentativas where em < now() - interval '1 day';
  delete from public.producao_emails where em < now() - c_prazo;

  -- 5. Há ficheiros por apagar do Storage? Chama a Edge Function
  --    producao-limpeza. O endereço e a chave (a pública, anon) estão no vault
  --    com o nome producao_limpeza: {"url": "https://…/functions/v1/producao-limpeza", "chave": "…"}
  if exists (select 1 from public.producao_ficheiros_apagar) and to_regnamespace('net') is not null then
    begin
      select s.decrypted_secret::jsonb into v_cfg from vault.decrypted_secrets s where s.name = 'producao_limpeza' limit 1;
      if v_cfg is not null then
        perform net.http_post(
          url := v_cfg->>'url',
          headers := jsonb_build_object('Authorization', 'Bearer ' || (v_cfg->>'chave'), 'Content-Type', 'application/json'),
          body := '{}'::jsonb);
      end if;
    exception when others then
      null; -- amanhã tenta outra vez
    end;
  end if;

  return jsonb_build_object('fechadas', v_fechadas, 'apagadas', v_apagadas,
    'ficheiros', (select count(*) from public.producao_ficheiros_apagar));
end $$;

revoke all on function public.producao_apagar_dados(uuid) from public, anon, authenticated;
revoke all on function public.producao_manutencao() from public, anon, authenticated;

-- 04:30 em Lisboa no verão, 03:30 no inverno. A base de testes não tem pg_cron.
do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule('producao_manutencao', '30 3 * * *', 'select public.producao_manutencao()');
  end if;
end $$;

-- A Edge Function producao-limpeza entra com a service_role: lê a lista dos
-- ficheiros por apagar, confirma que já não têm dono e tira-os da lista. O
-- Supabase costuma dar-lhe isto por omissão; fica escrito para não depender disso.
grant select, delete on public.producao_ficheiros_apagar to service_role;
grant select on public.producao_documentos to service_role;
