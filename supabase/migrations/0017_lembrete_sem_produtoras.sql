-- 0017 — O email "a tua primeira folha" não vai para as produtoras.
--
-- lembrete_primeira_folha (só existe na base de produção; ver o cron
-- 'lembrete-primeira-folha') escreve a quem se registou e não fez nenhuma
-- folha. Uma produtora nunca faz folhas: recebia um email que não é para ela.
--
-- Não copia a função para aqui: junta-lhe uma condição ao texto que está na
-- base. Sem a função (base de testes), ou já com a condição, não faz nada.
do $$
declare
  c_antes constant text := 'and not exists (select 1 from public.lembretes_email l where l.user_id = u.id)';
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'lembrete_primeira_folha';
  if v_def is null or v_def like '%producao_membros%' then return; end if;
  if length(v_def) - length(replace(v_def, c_antes, '')) <> length(c_antes) then
    raise exception 'lembrete_primeira_folha mudou: rever esta migração à mão';
  end if;
  execute replace(v_def, c_antes, c_antes || '
      -- as produtoras não fazem folhas (0017)
      and coalesce(u.raw_user_meta_data->>''area'', '''') <> ''produtora''
      and not exists (select 1 from public.producao_membros m where m.user_id = u.id)');
end $$;
