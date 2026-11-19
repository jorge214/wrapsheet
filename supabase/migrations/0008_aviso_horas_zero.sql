-- 0008 — Email único às contas com horas pagas a 0 € (erro antigo das taxas
-- semeadas a 0,00 €; ver src/storage/taxasZero.ts). ADITIVO: uma tabela nova
-- e uma função; nada mexe nas folhas.
--
-- As 11 folhas vêm da análise de 18/11/2026 (id em md5, 8 primeiros
-- carateres) com o valor que o aviso da app mostrava nesse dia. No envio a
-- função volta a confirmar cada folha: só entra se continuar por apagar, com
-- a taxa ainda a 0 e sem a resposta "Está certo assim" (tabela.zeroOk).
--
--   select * from public.aviso_horas_zero();                       -- só conta (nada é enviado; sem emails nem nomes)
--   select * from public.aviso_horas_zero(false, 'eu@x.com', 'pt'); -- exemplo para um endereço de teste
--   select * from public.aviso_horas_zero(true);                    -- ENVIA (uma vez por conta)

create table if not exists public.avisos_horas_zero (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pedido_id bigint,
  enviado_em timestamptz not null default now()
);
alter table public.avisos_horas_zero enable row level security;

create or replace function public.aviso_horas_zero(
  p_enviar boolean default false,
  p_teste_email text default null,
  p_teste_lang text default 'pt'
)
returns table(conta text, lang text, folhas int, total numeric, pedido bigint)
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_key text;
  r record;
  f record;
  v_pt boolean;
  v_subject text;
  v_html text;
  v_text text;
  v_lista_html text;
  v_lista_text text;
  v_paga boolean;
  v_req bigint;
  v_valor text;
  v_nome text;
begin
  if p_enviar or p_teste_email is not null then
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
    if v_key is null then raise exception 'sem chave resend_api_key no vault'; end if;
  end if;

  create temp table if not exists _zero_folhas (user_id uuid, nome text, mes text, dif numeric, paga boolean) on commit drop;
  truncate _zero_folhas;

  if p_teste_email is not null then
    insert into _zero_folhas values
      (null, 'Exemplo', '10/2026', 214.76, false),
      (null, 'Outro exemplo', '9/2026', 817.21, true);
  else
    insert into _zero_folhas
    select p.user_id,
           nullif(btrim(coalesce(nullif(btrim(p.data->'projeto'->>'titulo'), ''), p.data->'projeto'->>'filme', '')), ''),
           (p.data->'projeto'->>'mes') || '/' || (p.data->'projeto'->>'ano'),
           a.dif,
           coalesce(p.data->>'pago', 'false') = 'true'
    from (values
      ('9fd20c2b','rateHR',964.50),('c0c4f8c1','rateHR',817.21),('90182881','rateHEA+rateHR',681.88),
      ('267bc0a3','rateHR',500.00),('6b460018','rateHEA+rateHR',481.25),('980b97fe','rateHR',214.76),
      ('264a61a0','rateHR',214.76),('e170bfa0','rateHEA',157.52),('fcddd277','rateHR',81.27),
      ('d607afa8','rateHEA',50.46),('38b20f25','rateHR',42.04)
    ) as a(h, aviso, dif)
    join public.projects p on substr(md5(p.id::text), 1, 8) = a.h
    where coalesce(p.data->>'deleted', 'false') <> 'true'
      -- alguma das taxas do aviso continua a 0 e sem "Está certo assim"
      and exists (
        select 1 from unnest(string_to_array(a.aviso, '+')) k
        where p.data->'tabela'->k = '0'::jsonb
          and not coalesce(p.data->'tabela'->'zeroOk' ? k, false)
      )
      and not exists (select 1 from public.avisos_horas_zero e where e.user_id = p.user_id);
  end if;

  for r in
    select z.user_id, coalesce(max(u.email::text), p_teste_email) as email,
           coalesce(max(u.raw_user_meta_data->>'lang'), p_teste_lang, 'pt') as lang,
           count(*)::int as n, sum(z.dif) as soma, bool_or(z.paga) as alguma_paga
    from _zero_folhas z left join auth.users u on u.id = z.user_id
    group by z.user_id
  loop
    v_pt := r.lang like 'pt%';
    conta := case when r.user_id is null then 'teste' else substr(md5(r.user_id::text), 1, 8) end;
    lang := r.lang; folhas := r.n; total := r.soma; pedido := null;

    if p_enviar or p_teste_email is not null then
      v_lista_html := ''; v_lista_text := '';
      for f in select * from _zero_folhas z where z.user_id is not distinct from r.user_id order by z.dif desc loop
        v_valor := case when v_pt then replace(to_char(f.dif, 'FM999990.00'), '.', ',') || ' €'
                        else '€' || to_char(f.dif, 'FM999990.00') end;
        v_nome := coalesce(f.nome, case when v_pt then 'Folha sem nome' else 'Untitled sheet' end);
        v_lista_html := v_lista_html || '<li><b>'
          || replace(replace(replace(v_nome, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
          || '</b> (' || f.mes || ') — '
          || case when v_pt then 'cerca de ' || v_valor || ' a menos' else 'about ' || v_valor || ' short' end
          || case when f.paga then case when v_pt then ' · <i>marcada como paga</i>' else ' · <i>marked as paid</i>' end else '' end
          || '</li>';
        v_lista_text := v_lista_text || E'\n  • ' || v_nome || ' (' || f.mes || ') — '
          || case when v_pt then 'cerca de ' || v_valor || ' a menos' else 'about ' || v_valor || ' short' end
          || case when f.paga then case when v_pt then ' (marcada como paga)' else ' (marked as paid)' end else '' end;
      end loop;

      if v_pt then
        v_subject := 'Confirma as horas extra da tua folha na WrapSheet';
        v_text := E'Olá!\n\nEncontrámos um erro na WrapSheet que afetou a tua conta e queremos avisar-te diretamente.\n\n'
          || E'Em algumas folhas, a taxa das horas extra ou da recuperação ficou gravada a 0,00 € (acontecia ao abrir a folha antes de escrever o salário, ou ao apagar a taxa). As horas aparecem na folha, mas são pagas a 0 €.\n\n'
          || 'Na tua conta:' || v_lista_text || E'\n\n'
          || case when r.alguma_paga then E'Se já faturaste uma destas folhas com estes valores, pode haver um valor por receber.\n\n' else '' end
          || E'Para corrigir: abre a folha na app. Vais ver um aviso laranja com o valor exato. Carrega em "Usar a taxa automática", ou em "Está certo assim" se nesse trabalho as horas extra eram mesmo a 0 €.\n\n'
          || E'O erro já está corrigido nas folhas novas. Pedimos desculpa.\n\nQualquer dúvida, responde a este email.\nWrapSheet\n\nhttps://wrapsheet-app.com';
        v_html := '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">'
          || '<p>Olá!</p>'
          || '<p>Encontrámos um erro na <b>WrapSheet</b> que afetou a tua conta e queremos avisar-te diretamente.</p>'
          || '<p>Em algumas folhas, a taxa das <b>horas extra</b> ou da <b>recuperação</b> ficou gravada a 0,00 € (acontecia ao abrir a folha antes de escrever o salário, ou ao apagar a taxa). As horas aparecem na folha, mas são pagas a 0 €.</p>'
          || '<p>Na tua conta:</p><ul>' || v_lista_html || '</ul>'
          || case when r.alguma_paga then '<p>Se já faturaste uma destas folhas com estes valores, pode haver um valor por receber.</p>' else '' end
          || '<p>Para corrigir: abre a folha na app. Vais ver um aviso laranja com o valor exato. Carrega em <b>Usar a taxa automática</b>, ou em <b>Está certo assim</b> se nesse trabalho as horas extra eram mesmo a 0 €.</p>'
          || '<p style="margin:28px 0"><a href="https://wrapsheet-app.com" style="background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700">Abrir a WrapSheet</a></p>'
          || '<p>O erro já está corrigido nas folhas novas. Pedimos desculpa.</p>'
          || '<p style="color:#555">Qualquer dúvida, responde a este email.</p>'
          || '<p>WrapSheet</p></div>';
      else
        v_subject := 'Please check the overtime on your WrapSheet timesheet';
        v_text := E'Hi!\n\nWe found a bug in WrapSheet that affected your account, and we wanted to tell you directly.\n\n'
          || E'On some sheets, the overtime or turnaround rate was saved as €0.00 (it happened when the sheet was opened before the salary was entered, or when the rate was cleared). The hours show on the sheet, but they are paid at €0.\n\n'
          || 'On your account:' || v_lista_text || E'\n\n'
          || case when r.alguma_paga then E'If you already invoiced one of these sheets with these figures, you may be owed the difference.\n\n' else '' end
          || E'To fix it, open the sheet in the app. You''ll see an orange warning with the exact amount. Tap "Use the automatic rate", or "That''s correct" if overtime on that job really was €0.\n\n'
          || E'The bug is already fixed for new sheets. We''re sorry about this.\n\nAny questions, just reply to this email.\nWrapSheet\n\nhttps://wrapsheet-app.com';
        v_html := '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">'
          || '<p>Hi!</p>'
          || '<p>We found a bug in <b>WrapSheet</b> that affected your account, and we wanted to tell you directly.</p>'
          || '<p>On some sheets, the <b>overtime</b> or <b>turnaround</b> rate was saved as €0.00 (it happened when the sheet was opened before the salary was entered, or when the rate was cleared). The hours show on the sheet, but they are paid at €0.</p>'
          || '<p>On your account:</p><ul>' || v_lista_html || '</ul>'
          || case when r.alguma_paga then '<p>If you already invoiced one of these sheets with these figures, you may be owed the difference.</p>' else '' end
          || '<p>To fix it, open the sheet in the app. You''ll see an orange warning with the exact amount. Tap <b>Use the automatic rate</b>, or <b>That''s correct</b> if overtime on that job really was €0.</p>'
          || '<p style="margin:28px 0"><a href="https://wrapsheet-app.com" style="background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700">Open WrapSheet</a></p>'
          || '<p>The bug is already fixed for new sheets. We''re sorry about this.</p>'
          || '<p style="color:#555">Any questions, just reply to this email.</p>'
          || '<p>WrapSheet</p></div>';
      end if;

      select net.http_post(
        url := 'https://api.resend.com/emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
        body := jsonb_build_object(
          'from', 'WrapSheet <noreply@wrapsheet-app.com>',
          'to', jsonb_build_array(r.email),
          'reply_to', 'getwrapsheet@gmail.com',
          'subject', v_subject,
          'html', v_html,
          'text', v_text)
      ) into v_req;
      pedido := v_req;

      if r.user_id is not null then
        insert into public.avisos_horas_zero(user_id, pedido_id) values (r.user_id, v_req)
          on conflict (user_id) do nothing;
      end if;
    end if;

    return next;
  end loop;
end;
$function$;

revoke all on function public.aviso_horas_zero(boolean, text, text) from public, anon, authenticated;
