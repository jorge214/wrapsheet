-- 0015 — WrapSheet Produção: apagar uma produção fechada que não tenha provas.
--
-- Até aqui, uma só folha enviada impedia de apagar a produção para sempre (um
-- teste, ou uma produção que não chegou a acontecer, ficava na lista). Agora
-- apaga-se se estiver FECHADA e nenhuma folha tiver sido aprovada ou paga nem
-- houver recibo nenhum. Nos outros casos arquiva-se (0014): o recibo e a
-- aprovação são a prova do técnico tanto como da produtora.
--
-- ADITIVO: só substitui o corpo de producao_apagar (a assinatura e as
-- permissões ficam). A web antiga nunca mostra o botão numa produção com
-- folhas, por isso pode correr antes ou depois de ela mudar.
-- A mesma regra está em src/producao/estados.ts (podeApagarProducao).

create or replace function public.producao_apagar(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.producoes; l record;
begin
  v := public.producao_minha(p_id, false); -- já a tranca: ninguém envia nada enquanto se decide
  if exists (select 1 from public.producao_envios e where e.producao_id = p_id)
     and (v.fechada_em is null
       or exists (select 1 from public.producao_lugares x where x.producao_id = p_id and x.estado in ('aprovada', 'paga'))
       or exists (select 1 from public.producao_recibos r where r.producao_id = p_id)) then
    perform public.producao_erro('ja_tem_folhas');
  end if;
  -- Quem já aceitou (ou já enviou a folha) fica a saber, como ao cancelar
  for l in select x.id, x.tecnico, x.folha_id from public.producao_lugares x where x.producao_id = p_id and x.tecnico is not null loop
    perform public.producao_avisar(l.id, 'convite_cancelado', null, l.tecnico, l.folha_id);
  end loop;
  update public.producao_codigos set anulado_em = now() where producao_id = p_id and anulado_em is null;
  delete from public.producoes where id = p_id;
end $$;
