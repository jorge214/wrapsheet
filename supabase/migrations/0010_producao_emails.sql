-- 0010 — WrapSheet Produção: o email ao técnico em cada mudança de estado.
--
-- Cada decisão da produtora (aprovar, devolver, reabrir, marcar como paga…)
-- avisa o técnico por email, pela Resend, como os emails que já existem
-- (delete_user, lembrete da primeira folha). Regras:
--   • um email que falha NUNCA desfaz a decisão: qualquer erro é engolido e
--     fica registado em producao_emails;
--   • há um limite de emails de produção por dia (c_max_dia): o plano grátis da
--     Resend dá 100 por dia e é partilhado com os emails de conta (confirmar o
--     registo, repor a palavra-passe) — uma produção grande não pode impedir
--     alguém de entrar na conta;
--   • o email não leva NIF, IBAN nem valores: só a produção, o estado e a nota;
--   • sem chave no vault ou sem pg_net (é o caso da base de testes) só regista.
--
-- ADITIVO: só funções novas.

-- Texto que veio de uma pessoa, pronto a entrar em HTML
create or replace function public.producao_html(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(replace(replace(coalesce(p, ''),
    '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), E'\n', '<br>')
$$;

/* O assunto e o corpo (HTML e texto simples) de cada aviso, em português ou
   inglês. Está separado do envio para se poder ver sem enviar nada:
     select public.producao_email_texto('devolvida', true, 'Ana', 'Doce Lua',
       'Maré Alta', 1, 'Falta a refeição de dia 25.', null, null, '123'); */
create or replace function public.producao_email_texto(
  p_tipo text, p_pt boolean, p_pessoa text, p_producao text, p_produtora text,
  p_versao integer, p_nota text, p_data date, p_ref text, p_folha text
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_site constant text := 'https://wrapsheet-app.com';
  v_assunto text;
  v_linhas text[];       -- parágrafos, já sem HTML
  v_botao text;
  v_link text := c_site;
  v_ola text;
  v_fim text;
  v_folha_txt text;
  v_html text;
  v_texto text;
  v_l text;
begin
  if p_pt then
    v_ola := case when p_pessoa is null then 'Olá!' else 'Olá, ' || p_pessoa || '!' end;
    v_folha_txt := 'a tua folha' || case when p_versao is null then '' else ' (v' || p_versao || ')' end || ' da produção ' || p_producao;
    v_botao := 'Abrir a folha';
    v_fim := 'Dúvidas sobre a folha ou o pagamento: fala diretamente com a produtora. A WrapSheet não faz pagamentos nem decide valores.';
    case p_tipo
      when 'aprovada' then
        v_assunto := 'Folha aprovada: ' || p_producao;
        v_linhas := array[p_produtora || ' aprovou ' || v_folha_txt || '. A folha fica fechada.',
                          'Já podes emitir o recibo. Os valores exatos e a descrição estão na app, em "Pronto a faturar".'];
        v_botao := 'Ver os valores do recibo';
      when 'devolvida' then
        v_assunto := 'Corrige a tua folha: ' || p_producao;
        v_linhas := array[p_produtora || ' devolveu ' || v_folha_txt || ' para corrigires.',
                          'Corrige a folha na app e volta a enviá-la.'];
      when 'devolucao_retirada' then
        v_assunto := 'A tua folha já não precisa de correção: ' || p_producao;
        v_linhas := array[p_produtora || ' retirou o pedido de correção: ' || v_folha_txt || ' volta a contar como enviada.',
                          'Não precisas de fazer nada.'];
      when 'reaberta' then
        v_assunto := 'Folha reaberta: ' || p_producao;
        v_linhas := array[p_produtora || ' reabriu ' || v_folha_txt || ', que estava aprovada. Já podes corrigi-la e enviar uma nova versão.',
                          'Se já emitiste o recibo, fala com a produtora antes de mexer nele.'];
      when 'paga' then
        v_assunto := 'Folha marcada como paga: ' || p_producao;
        v_linhas := array[p_produtora || ' marcou ' || v_folha_txt || ' como paga'
                          || case when p_data is null then '' else ' em ' || to_char(p_data, 'DD/MM/YYYY') end || '.'
                          || case when p_ref is null then '' else ' Referência: ' || p_ref || '.' end,
                          'Confirma na tua conta bancária.'];
      when 'pagamento_anulado' then
        v_assunto := 'Pagamento por confirmar: ' || p_producao;
        v_linhas := array[p_produtora || ' retirou a marca de paga de ' || v_folha_txt || '. A folha continua aprovada.'];
      when 'convite_cancelado' then
        v_assunto := 'Convite cancelado: ' || p_producao;
        v_linhas := array[p_produtora || ' cancelou o teu convite para a produção ' || p_producao || '.',
                          'A folha fica na tua conta, mas já não a podes enviar a esta produção.'];
      else
        return null;
    end case;
  else
    v_ola := case when p_pessoa is null then 'Hi!' else 'Hi ' || p_pessoa || '!' end;
    v_folha_txt := 'your timesheet' || case when p_versao is null then '' else ' (v' || p_versao || ')' end || ' for ' || p_producao;
    v_botao := 'Open the timesheet';
    v_fim := 'Questions about the timesheet or the payment? Please talk to the production company directly. WrapSheet does not make payments or set rates.';
    case p_tipo
      when 'aprovada' then
        v_assunto := 'Timesheet approved: ' || p_producao;
        v_linhas := array[p_produtora || ' approved ' || v_folha_txt || '. The timesheet is now closed.',
                          'You can issue your invoice now. The exact amounts and the description are in the app, under "Ready to invoice".'];
        v_botao := 'See the invoice amounts';
      when 'devolvida' then
        v_assunto := 'Please correct your timesheet: ' || p_producao;
        v_linhas := array[p_produtora || ' returned ' || v_folha_txt || ' for you to correct.',
                          'Correct it in the app and send it again.'];
      when 'devolucao_retirada' then
        v_assunto := 'No correction needed: ' || p_producao;
        v_linhas := array[p_produtora || ' withdrew the correction request: ' || v_folha_txt || ' counts as sent again.',
                          'There is nothing you need to do.'];
      when 'reaberta' then
        v_assunto := 'Timesheet reopened: ' || p_producao;
        v_linhas := array[p_produtora || ' reopened ' || v_folha_txt || ', which was approved. You can now correct it and send a new version.',
                          'If you already issued the invoice, talk to the production company before changing it.'];
      when 'paga' then
        v_assunto := 'Timesheet marked as paid: ' || p_producao;
        v_linhas := array[p_produtora || ' marked ' || v_folha_txt || ' as paid'
                          || case when p_data is null then '' else ' on ' || to_char(p_data, 'DD/MM/YYYY') end || '.'
                          || case when p_ref is null then '' else ' Reference: ' || p_ref || '.' end,
                          'Please check your bank account.'];
      when 'pagamento_anulado' then
        v_assunto := 'Payment to be confirmed: ' || p_producao;
        v_linhas := array[p_produtora || ' removed the paid mark from ' || v_folha_txt || '. The timesheet is still approved.'];
      when 'convite_cancelado' then
        v_assunto := 'Invitation cancelled: ' || p_producao;
        v_linhas := array[p_produtora || ' cancelled your invitation to ' || p_producao || '.',
                          'The timesheet stays in your account, but you can no longer send it to this production.'];
      else
        return null;
    end case;
  end if;

  -- O id da folha é da app (letras, números, - e _); outra coisa não entra no link
  if p_folha ~ '^[A-Za-z0-9_-]{1,64}$' then
    v_link := c_site || case when p_tipo in ('aprovada', 'paga', 'pagamento_anulado') then '/faturar?id=' else '/projects/' end || p_folha;
  end if;

  v_html := '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">'
    || '<p>' || public.producao_html(v_ola) || '</p>';
  foreach v_l in array v_linhas loop
    v_html := v_html || '<p>' || public.producao_html(v_l) || '</p>';
  end loop;
  if nullif(btrim(p_nota), '') is not null then
    v_html := v_html || '<div style="border-left:4px solid #d97706;background:#fff7e8;padding:10px 14px;border-radius:6px"><b>'
      || case when p_pt then 'Nota da produtora' else 'Note from the production company' end || '</b><br>'
      || public.producao_html(p_nota) || '</div>';
  end if;
  v_html := v_html
    || '<p style="margin:28px 0"><a href="' || v_link || '" style="background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700">'
    || v_botao || '</a></p>'
    || '<p style="color:#555;font-size:14px">' || public.producao_html(v_fim) || '</p>'
    || '<p>WrapSheet</p></div>';

  v_texto := v_ola || E'\n\n' || array_to_string(v_linhas, E'\n\n')
    || case when nullif(btrim(p_nota), '') is null then '' else E'\n\n'
         || case when p_pt then 'Nota da produtora: ' else 'Note from the production company: ' end || p_nota end
    || E'\n\n' || v_botao || ': ' || v_link || E'\n\n' || v_fim || E'\n\nWrapSheet';

  return jsonb_build_object('assunto', v_assunto, 'html', v_html, 'texto', v_texto);
end $$;

/* Avisa o técnico de um lugar. `p_tecnico` e `p_folha` só se passam quando o
   lugar já foi libertado (convite cancelado). Nunca rebenta. */
create or replace function public.producao_avisar(
  p_lugar uuid, p_tipo text, p_nota text default null,
  p_tecnico uuid default null, p_folha text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- A Resend grátis dá 100/dia para TODOS os emails da app; estes ficam abaixo
  c_max_dia constant integer := 60;
  v_prod uuid;
  v_producao text;
  v_produtora text;
  v_tecnico uuid;
  v_folha text;
  v_versao integer;
  v_data date;
  v_ref text;
  v_pessoa text;
  v_email text;
  v_lang text;
  v_key text;
  v_msg jsonb;
  v_pedido bigint;
  v_res text;
begin
  select l.producao_id, p.nome, p.produtora, coalesce(p_tecnico, l.tecnico), coalesce(p_folha, l.folha_id), l.paga_em, l.paga_ref
    into v_prod, v_producao, v_produtora, v_tecnico, v_folha, v_data, v_ref
    from public.producao_lugares l join public.producoes p on p.id = l.producao_id
   where l.id = p_lugar;
  if v_prod is null or v_tecnico is null then return; end if;

  select u.email::text, coalesce(u.raw_user_meta_data->>'lang', 'pt') into v_email, v_lang
    from auth.users u where u.id = v_tecnico;

  select e.versao, nullif(split_part(btrim(e.folha#>>'{perfil,nome}'), ' ', 1), '') into v_versao, v_pessoa
    from public.producao_envios e where e.lugar_id = p_lugar order by e.versao desc limit 1;

  if v_email is null then
    v_res := 'sem_email';
  elsif (select count(*) from public.producao_emails m
          where m.em > now() - interval '24 hours' and m.resultado = 'enviado') >= c_max_dia then
    v_res := 'limite';
  else
    select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'resend_api_key' limit 1;
    if v_key is null or to_regnamespace('net') is null then
      v_res := 'sem_chave';
    else
      v_msg := public.producao_email_texto(p_tipo, v_lang like 'pt%', v_pessoa, v_producao, v_produtora,
                                           v_versao, p_nota,
                                           case when p_tipo = 'paga' then v_data end,
                                           case when p_tipo = 'paga' then v_ref end, v_folha);
      if v_msg is null then return; end if;
      select net.http_post(
        url := 'https://api.resend.com/emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
        body := jsonb_build_object(
          'from', 'WrapSheet <noreply@wrapsheet-app.com>',
          'to', jsonb_build_array(v_email),
          'reply_to', 'getwrapsheet@gmail.com',
          'subject', v_msg->>'assunto', 'html', v_msg->>'html', 'text', v_msg->>'texto')
      ) into v_pedido;
      v_res := 'enviado';
    end if;
  end if;

  insert into public.producao_emails (producao_id, lugar_id, tipo, resultado, pedido_id)
  values (v_prod, p_lugar, p_tipo, v_res, v_pedido);
exception when others then
  -- A decisão da produtora vale mais do que o aviso: fica só o registo
  begin
    insert into public.producao_emails (producao_id, lugar_id, tipo, resultado) values (v_prod, p_lugar, p_tipo, 'erro');
  exception when others then
    null;
  end;
end $$;

-- A Supabase dá EXECUTE a toda a gente em cada função nova. Nenhuma destas se
-- chama de fora.
revoke all on function public.producao_html(text) from public, anon, authenticated;
revoke all on function public.producao_email_texto(text, boolean, text, text, text, integer, text, date, text, text) from public, anon, authenticated;
revoke all on function public.producao_avisar(uuid, text, text, uuid, text) from public, anon, authenticated;
