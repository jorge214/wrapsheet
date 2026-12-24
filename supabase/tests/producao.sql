-- Teste da base de dados da WrapSheet Produção (migrações 0009–0016).
--
-- Corre SÓ na base de TESTES (wrapsheet-dev), no editor de SQL ou pela API.
-- Cria duas produtoras (P1, P2) e dois técnicos (T1, T2) inventados, faz o
-- percurso inteiro com as permissões de cada um e, no fim, dá SEMPRE um erro de
-- propósito com o relatório — é o que desfaz tudo:
--     "RELATORIO: 99 certos, 0 errados"        tudo bem
--     "RELATORIO: 97 certos, 2 errados | ERRADO: …"
--
-- O que prova: cada um só vê o que é dele, ninguém escreve diretamente nas
-- tabelas, e cada decisão só é aceite no estado certo.

-- ─── Ferramentas do teste ─────────────────────────────────────────────────────

select set_config('t.certos', '0', true), set_config('t.errados', '0', true), set_config('t.log', '', true);

create function pg_temp.ok(p_certo boolean, p_nome text) returns void language plpgsql as $$
begin
  if coalesce(p_certo, false) then
    perform set_config('t.certos', (current_setting('t.certos')::int + 1)::text, true);
  else
    perform set_config('t.errados', (current_setting('t.errados')::int + 1)::text, true);
    perform set_config('t.log', current_setting('t.log') || ' | ERRADO: ' || p_nome, true);
  end if;
end $$;

-- Passa a ser esta pessoa (null = sem sessão)
create function pg_temp.sou(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  if p_id is null then
    perform set_config('request.jwt.claims', '', true);
    perform set_config('role', 'anon', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end $$;

create function pg_temp.servidor() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); end $$;

-- Corre um comando e devolve o erro ('' = correu bem)
create function pg_temp.erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return '';
exception when others then
  return case when sqlstate = '42501' then 'sem_permissao' else replace(sqlerrm, 'producao:', '') end;
end $$;

create function pg_temp.conta(p_sql text) returns integer language plpgsql as $$
declare n integer;
begin execute 'select count(*) from (' || p_sql || ') x' into n; return n; end $$;

-- ─── O percurso ───────────────────────────────────────────────────────────────

do $teste$
declare
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid();
  prod uuid; outra uuid; emp uuid; soc uuid := gen_random_uuid(); j jsonb; v jsonb; tab text; e text;
  l1 uuid; l2 uuid; l3 uuid; c1 text; c2 text; c3 text; novo text;
  dep uuid; doc jsonb; desp uuid; i integer;
  folha jsonb := '{"formato":"publicidade","perfil":{"nome":"Ana Ribeiro","funcao":"Assistente","email":"ana@exemplo.pt","telefone":"910000001","nif":"200000001","iban":"PT50","condBoxes":[{"titulo":"x","texto":"y"}]},"projeto":{"filme":"FALSO","produtora":"FALSA","nifProdutora":"1","mes":11,"ano":2026},"dias":[{"data":"2026-11-23","inicio":"08:00","fim":"18:00"}],"tabela":{"salarioDia":300,"H_dia":11},"fiscal":{"IRS_percent":23,"IVA_percent":23},"notas":"segredo"}';
  ficha jsonb := '{"nomeFiscal":"Ana Ribeiro Lda","nif":"200 000 001","morada":"Rua Inventada 1, Lisboa","iban":"PT50 0000 0000 0000 0000 0001 0","isento53":false,"dispensaRetencao":false,"taxaRetencao":23,"taxaIva":23}';
  totais jsonb := '{"base":300,"iva":69,"retencao":69,"liquido":300,"despesas":0,"reembolsos":0,"transferir":300}';
begin
  insert into auth.users (id, aud, role, email, raw_user_meta_data) values
    (p1, 'authenticated', 'authenticated', 'teste-p1@exemplo.invalid', '{"lang":"pt"}'),
    (p2, 'authenticated', 'authenticated', 'teste-p2@exemplo.invalid', '{"lang":"pt"}'),
    (t1, 'authenticated', 'authenticated', 'teste-t1@exemplo.invalid', '{"lang":"pt"}'),
    (t2, 'authenticated', 'authenticated', 'teste-t2@exemplo.invalid', '{"lang":"en"}');

  -- ── A. A produtora cria ──
  perform pg_temp.sou(p1);
  prod := public.producao_criar('{"nome":"  Doce   Lua ","produtora":"Maré Alta","nif":"500000000","inicio":"2026-11-23","fim":"2026-11-27","agencia":"","regras":{"heA":11,"heB":15,"descanso":11},
    "departamentos":[{"nome":"Imagem","orcamento":1000.5,"lugares":[{"nome":"Ana","funcao":"Assistente"},{"nome":"Miguel Segredo","funcao":"Operador"}]},{"nome":"Som","lugares":[{}]}]}');
  j := public.producao_ver(prod);
  perform pg_temp.ok(j->>'nome' = 'Doce Lua' and j->>'agencia' is null, 'criar: limpa o texto e o vazio fica null');
  perform pg_temp.ok(j#>>'{regras,heA}' = '11.0' and j#>>'{regras,descanso}' = '11.0', 'criar: guarda o acordo de horas');
  perform pg_temp.ok((j#>>'{departamentos,0,orcamento}')::numeric = 1000.5 and j#>'{departamentos,1,orcamento}' = 'null'::jsonb, 'criar: orçamento opcional por departamento');
  l1 := (j#>>'{departamentos,0,lugares,0,id}')::uuid; c1 := j#>>'{departamentos,0,lugares,0,codigo}';
  l2 := (j#>>'{departamentos,0,lugares,1,id}')::uuid; c2 := j#>>'{departamentos,0,lugares,1,codigo}';
  l3 := (j#>>'{departamentos,1,lugares,0,id}')::uuid; c3 := j#>>'{departamentos,1,lugares,0,codigo}';
  dep := (j#>>'{departamentos,0,id}')::uuid;
  perform pg_temp.ok(c1 ~ '^[A-HJKMNP-Z]{6}$' and c2 ~ '^[A-HJKMNP-Z]{6}$' and c1 <> c2, 'criar: códigos de 6 letras, sem I, L nem O');
  perform pg_temp.ok(jsonb_array_length(public.producao_lista()) = 1, 'lista: a produção aparece');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_criar('{"nome":"","produtora":"x","inicio":"2026-01-01","fim":"2026-01-02"}')$q$) = 'dados_invalidos', 'criar: sem nome recusa');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_criar('{"nome":"x","produtora":"x","inicio":"2026-01-05","fim":"2026-01-02"}')$q$) = 'dados_invalidos', 'criar: fim antes do início recusa');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_criar('{"nome":"x","produtora":"x","inicio":"2026-01-01","fim":"2026-01-02","regras":{"heA":19,"heB":12}}')$q$) = 'dados_invalidos', 'criar: HE B antes da HE A recusa');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_criar('{"nome":"x","produtora":"x","inicio":"2026-01-01","fim":"2026-01-02","logos":{"produtora":"javascript:alert(1)"}}')$q$) = 'logotipo_invalido', 'criar: logótipo que não é imagem recusa');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_criar('{"nome":"x","produtora":"x","inicio":"2026-01-01","fim":"2026-01-02","departamentos":[{"nome":"Arte"},{"nome":"ARTE"}]}')$q$) = 'departamento_repetido', 'criar: departamento repetido recusa');
  perform pg_temp.ok(jsonb_array_length(public.producao_lista()) = 1, 'criar: um pedido recusado não deixa nada a meio');

  -- ── B. Ninguém escreve diretamente nas tabelas, nem a dona ──
  foreach tab in array array['producoes','producao_departamentos','producao_lugares','producao_codigos','producao_envios','producao_documentos',
                             'producao_despesas','producao_recibos','producao_eventos','producao_emails','producao_tentativas','producao_ficheiros_apagar',
                             'producao_empresas','producao_membros'] loop
    perform pg_temp.ok(pg_temp.erro('delete from public.' || tab) = 'sem_permissao', 'escrita direta (delete) em ' || tab);
    perform pg_temp.ok(pg_temp.erro('insert into public.' || tab || ' default values') = 'sem_permissao', 'escrita direta (insert) em ' || tab);
  end loop;
  perform pg_temp.ok(pg_temp.erro('update public.producoes set nome = ''x''') = 'sem_permissao', 'escrita direta (update) em producoes');
  perform pg_temp.ok(pg_temp.erro('update public.producao_envios set totais = ''{}''') = 'sem_permissao', 'a produtora não muda um envio');
  perform pg_temp.ok(pg_temp.erro('select tecnico from public.producao_lugares') = 'sem_permissao', 'a produtora não lê a conta do técnico');
  perform pg_temp.ok(pg_temp.erro('select folha_id from public.producao_lugares') = 'sem_permissao', 'a produtora não lê o id da folha');
  perform pg_temp.ok(pg_temp.erro('select * from public.producao_tentativas') = 'sem_permissao', 'tentativas fechadas');
  perform pg_temp.ok(pg_temp.erro('select * from public.producao_emails') = 'sem_permissao', 'emails fechados');
  perform pg_temp.ok(pg_temp.erro('select public.producao_manutencao()') = 'sem_permissao', 'manutenção fechada');
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar_dados(''' || prod || ''')') = 'sem_permissao', 'apagar dados fechado');
  perform pg_temp.ok(pg_temp.erro('select public.producao_ligacao(''' || l1 || ''')') = 'sem_permissao', 'producao_ligacao fechada');
  perform pg_temp.ok(pg_temp.erro('select public.producao_avisar(''' || l1 || ''', ''paga'')') = 'sem_permissao', 'producao_avisar fechada');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugar_novo(''' || prod || ''', ''' || dep || ''', null, null)') = 'sem_permissao', 'producao_lugar_novo fechada');

  -- ── B2. A produtora como entidade (0016) ──
  -- A P1 criou a produção sem preencher a ficha (a web antiga faz isto)
  j := public.producao_empresa();
  emp := (j->>'id')::uuid;
  perform pg_temp.ok(j->>'nome' = 'Maré Alta' and j->>'nif' = '500000000' and (j->>'producoes')::int = 1 and (j->>'sozinha')::boolean, 'criar uma produção sem ficha faz a ficha com os dados dela');
  j := public.producao_empresa_gravar('{"nome":"  Maré  Alta Filmes ","nif":"500000001","logo":"data:image/png;base64,AAAA"}');
  perform pg_temp.ok(j->>'nome' = 'Maré Alta Filmes' and j->>'logo' is not null and (j->>'id')::uuid = emp, 'gravar a ficha muda a mesma, não cria outra');
  perform pg_temp.ok((select p.produtora = 'Maré Alta' and p.nif = '500000000' from public.producoes p where p.id = prod), 'mudar a ficha não mexe nas produções que já existem');
  j := public.producao_empresa_gravar('{"nome":"Maré Alta"}');
  perform pg_temp.ok(j->>'nif' = '500000001' and j->>'logo' is not null, 'só mudam as chaves que vierem');
  perform pg_temp.ok(public.producao_empresa_gravar('{"logo":null}')->>'logo' is null, 'logo null tira o logótipo');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_empresa_gravar('{"nome":"  "}')$q$) = 'dados_invalidos', 'ficha sem nome recusa');
  perform pg_temp.ok(pg_temp.erro($q$select public.producao_empresa_gravar('{"logo":"javascript:alert(1)"}')$q$) = 'logotipo_invalido', 'ficha com um logótipo que não é imagem recusa');
  perform pg_temp.ok(pg_temp.erro('select public.producao_empresa_nova(''' || p1 || ''', ''x'', '''', null)') = 'sem_permissao'
    and pg_temp.erro('select public.producao_empresa_de(''' || p2 || ''')') = 'sem_permissao', 'as ajudas internas estão fechadas');
  perform pg_temp.sou(null);
  perform pg_temp.ok(pg_temp.erro('select public.producao_empresa()') = 'sem_permissao' and pg_temp.erro('select public.producao_empresa_gravar(''{"nome":"x"}'')') = 'sem_permissao'
    and pg_temp.erro('select * from public.producao_empresas') = 'sem_permissao', 'sem sessão não se chega às fichas');
  perform pg_temp.sou(t1);
  perform pg_temp.ok(public.producao_empresa() is null and pg_temp.conta('select 1 from public.producao_empresas') = 0 and pg_temp.conta('select 1 from public.producao_membros') = 0, 'um técnico não tem ficha nem vê as dos outros');
  -- A P2 preenche a ficha antes de criar o que quer que seja
  perform pg_temp.sou(p2);
  perform pg_temp.ok(public.producao_empresa() is null, 'P2 começa sem ficha');
  j := public.producao_empresa_gravar('{"nome":"Horizonte"}');
  perform pg_temp.ok(j->>'nome' = 'Horizonte' and j->>'nif' = '' and (j->>'producoes')::int = 0 and (j->>'id')::uuid <> emp, 'P2 cria a sua, sem NIF');
  perform pg_temp.ok(pg_temp.conta('select 1 from public.producao_empresas') = 1 and pg_temp.conta('select 1 from public.producao_membros') = 1, 'P2 só vê a sua ficha');

  -- ── C. Outra produtora não vê nada ──
  perform pg_temp.sou(p2);
  perform pg_temp.ok(public.producao_lista() = '[]'::jsonb and public.producao_ver(prod) is null and public.producao_equipa() = '[]'::jsonb, 'P2: lista, ver e equipa vazias');
  foreach tab in array array['producoes','producao_departamentos','producao_envios','producao_recibos','producao_eventos'] loop
    perform pg_temp.ok(pg_temp.conta('select 1 from public.' || tab) = 0, 'P2 não lê ' || tab);
  end loop;
  perform pg_temp.ok(pg_temp.conta('select id from public.producao_lugares') = 0 and pg_temp.conta('select codigo from public.producao_codigos') = 0, 'P2 não lê lugares nem códigos');
  perform pg_temp.ok(pg_temp.erro('select public.producao_editar(''' || prod || ''', ''{"nome":"x"}'')') = 'nao_encontrada', 'P2 não edita');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugares_juntar(''' || prod || ''', ''' || dep || ''', null, ''[{}]'')') = 'nao_encontrada', 'P2 não junta lugares');
  perform pg_temp.ok(pg_temp.erro('select public.producao_convite_renovar(''' || l1 || ''')') = 'nao_encontrada', 'P2 não cancela convites');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugar_tirar(''' || l1 || ''')') = 'nao_encontrada', 'P2 não tira lugares');
  perform pg_temp.ok(pg_temp.erro('select public.producao_departamento_editar(''' || dep || ''', ''{"orcamento":1}'')') = 'nao_encontrada', 'P2 não mexe no orçamento');
  perform pg_temp.ok(pg_temp.erro('select public.producao_fechar(''' || prod || ''')') = 'nao_encontrada' and pg_temp.erro('select public.producao_apagar(''' || prod || ''')') = 'nao_encontrada', 'P2 não fecha nem apaga');
  outra := public.producao_criar('{"nome":"Outra","produtora":"P2","inicio":"2026-11-01","fim":"2026-11-02","departamentos":[{"nome":"Arte"}]}');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugares_juntar(''' || outra || ''', ''' || dep || ''', null, ''[{}]'')') = 'nao_encontrada', 'P2 não junta lugares num departamento de outra produção');

  perform pg_temp.ok((public.producao_empresa()->>'producoes')::int = 1 and public.producao_empresa()->>'nome' = 'Horizonte', 'P2: a produção nova fica na ficha que já tinha');

  -- ── D. Sem sessão: só abrir o convite ──
  perform pg_temp.sou(null);
  perform pg_temp.ok(pg_temp.erro('select * from public.producoes') = 'sem_permissao', 'anon não lê producoes');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lista()') = 'sem_permissao' and pg_temp.erro('select public.producao_minhas()') = 'sem_permissao'
    and pg_temp.erro('select public.producao_aceitar(''' || c1 || ''', ''F1'')') = 'sem_permissao', 'anon não chama as outras funções');
  v := public.producao_convite(lower(c1));
  perform pg_temp.ok(v->>'estado' = 'livre' and v#>>'{producao,nome}' = 'Doce Lua' and v->>'departamento' = 'Imagem', 'anon abre o convite (minúsculas também)');
  perform pg_temp.ok(v::text !~ 'Ana|Miguel|500000000|1000', 'o convite sem sessão não traz nomes, NIF nem orçamento');
  perform pg_temp.ok(public.producao_convite('ZZZZZZ')->>'estado' = 'desconhecido', 'código que não existe');

  -- ── E. Aceitar ──
  perform pg_temp.ok(not (v ? 'nome'), 'sem sessão não vai o nome, nem vazio');
  perform pg_temp.ok(pg_temp.erro('select public.producao_aceitar(''' || c1 || ''', ''F1'', ''Ana'')') = 'sem_permissao', 'anon não aceita com nome');
  perform pg_temp.sou(t2);
  perform pg_temp.ok(public.producao_convite(c1)->>'nome' = 'Ana' and public.producao_convite(c1)::text !~ 'Miguel|500000000|1000', 'com sessão diz a quem se destina, e mais nada');
  -- Aceite com nome, por engano: a produtora vê quem foi; ao sair, o nome sai também
  v := public.producao_aceitar(c1, 'F9', '  Rui   Pinto ');
  perform pg_temp.ok(v->>'estado' = 'meu' and v::text !~ 'aceitePor', 'T2 aceita com nome');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_ver(prod)#>>'{departamentos,0,lugares,0,aceitePor}' = 'Rui Pinto', 'P1 vê quem aceitou');
  perform pg_temp.ok(pg_temp.erro('update public.producao_lugares set aceite_por = ''x''') = 'sem_permissao', 'e não o pode mudar');
  perform pg_temp.sou(p2);
  perform pg_temp.ok(pg_temp.conta('select aceite_por from public.producao_lugares') = 0, 'P2 não vê quem aceitou');
  perform pg_temp.sou(t2);
  perform public.producao_desistir(l1);
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_ver(prod)#>'{departamentos,0,lugares,0,aceitePor}' = 'null'::jsonb, 'quem desiste leva o nome');
  perform pg_temp.ok(public.producao_lista()#>'{0,regras}' = public.producao_ver(prod)->'regras' and public.producao_lista()#>>'{0,recibosPorConfirmar}' = '0', 'a lista traz o acordo');
  perform pg_temp.sou(t1);
  v := public.producao_aceitar(c1, 'F1');
  perform pg_temp.ok(v->>'estado' = 'meu' and v#>>'{ligacao,folhaId}' = 'F1' and v#>>'{ligacao,estado}' = 'aceite', 'T1 aceita');
  perform pg_temp.ok(public.producao_aceitar(c1, 'F1')->>'estado' = 'meu', 'aceitar outra vez dá o mesmo');
  perform pg_temp.ok(pg_temp.erro('select public.producao_aceitar(''' || c2 || ''', ''F1'')') = 'folha_ja_ligada', 'a mesma folha não serve dois lugares');
  perform pg_temp.ok(pg_temp.erro('select public.producao_aceitar(''' || c2 || ''', ''../x'')') = 'dados_invalidos', 'id de folha estranho recusa');
  perform pg_temp.sou(t2);
  perform pg_temp.ok(public.producao_convite(c1) = '{"estado":"usado"}'::jsonb and public.producao_aceitar(c1, 'X')->>'estado' = 'usado', 'T2 com o código do T1: usado, sem mais nada');

  -- ── F. O técnico só vê o que é dele ──
  perform pg_temp.sou(t1);
  j := public.producao_minhas();
  perform pg_temp.ok(jsonb_array_length(j->'ligacoes') = 1, 'T1 tem uma ligação');
  perform pg_temp.ok(j::text !~* 'orcamento|1000|Miguel' and j::text not like '%' || c2 || '%' and j::text not like '%' || l2 || '%', 'T1 não recebe orçamento, colegas nem outros convites');
  foreach tab in array array['producoes','producao_departamentos','producao_envios','producao_recibos','producao_eventos'] loop
    perform pg_temp.ok(pg_temp.conta('select 1 from public.' || tab) = 0, 'T1 não lê ' || tab);
  end loop;
  perform pg_temp.ok(pg_temp.conta('select id from public.producao_lugares') = 0, 'T1 não lê producao_lugares');
  perform pg_temp.ok(public.producao_ver(prod) is null and public.producao_equipa() = '[]'::jsonb, 'T1 não abre a produção');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''aprovar'', 0)') = 'nao_encontrada', 'T1 não decide');
  perform pg_temp.ok(pg_temp.erro('select public.producao_documento_novo(''' || l2 || ''', ''despesa'', ''x'', ''image/png'', 10)') = 'nao_encontrada', 'T1 não põe ficheiros noutro lugar');
  perform pg_temp.ok(pg_temp.erro('select public.producao_enviar(''' || l2 || ''', 0, ''{}'', ''{}'', ''{}'')') = 'nao_encontrada', 'T1 não envia por outro lugar');

  -- ── G. Enviar ──
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha, '{}', totais)) = 'ficha_incompleta', 'enviar sem ficha recusa');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha, ficha - 'isento53', totais)) = 'ficha_incompleta', 'enviar sem dizer se é isento recusa');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha, ficha, totais || '{"liquido":500}')) = 'dados_invalidos', 'totais que não fecham recusam');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha, ficha, totais || '{"base":"300"}')) = 'dados_invalidos', 'totais em texto recusam');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha - 'dias', ficha, totais)) = 'dados_invalidos', 'folha sem dias recusa');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_ver(prod)#>'{departamentos,0,lugares,0,envio}' = 'null'::jsonb, 'P1 não vê nada antes do envio');
  perform pg_temp.ok(pg_temp.erro('select public.producao_envio_ver(''' || l1 || ''')') = 'nao_encontrada', 'P1 não abre uma folha por enviar');
  perform pg_temp.sou(t1);
  v := public.producao_enviar(l1, 0, folha, ficha, totais);
  perform pg_temp.ok(v->>'estado' = 'enviada' and v#>>'{versoes,0,versao}' = '1', 'T1 envia a v1');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 0, %L, %L, %L)', l1, folha, ficha, totais)) = 'versao_diferente', 'enviar por cima de outra versão recusa');
  v := public.producao_envio_ver(l1);
  perform pg_temp.ok(v#>>'{folha,projeto,filme}' = 'Doce Lua' and v#>>'{folha,projeto,nifProdutora}' = '500000000', 'o filme e o NIF da folha são os da produção');
  perform pg_temp.ok(v#>>'{ficha,nif}' = '200000001' and v#>>'{ficha,iban}' = 'PT50000000000000000000010', 'a ficha fica limpa');

  perform pg_temp.sou(p1);
  j := public.producao_ver(prod);
  perform pg_temp.ok(j#>>'{departamentos,0,lugares,0,envio,versao}' = '1' and j#>>'{departamentos,0,lugares,0,envio,ficha,nomeFiscal}' = 'Ana Ribeiro Lda', 'P1 vê o envio e a ficha');
  perform pg_temp.ok(j::text not like '%"F1"%' and j::text not like '%' || t1 || '%', 'P1 não recebe o id da folha nem da conta');
  perform pg_temp.ok((public.producao_lista()#>>'{0,totais,base}')::numeric = 300, 'a lista soma a folha enviada');
  perform pg_temp.sou(p2);
  perform pg_temp.ok(pg_temp.erro('select public.producao_envio_ver(''' || l1 || ''')') = 'nao_encontrada' and pg_temp.conta('select 1 from public.producao_envios') = 0, 'P2 não abre o envio');
  perform pg_temp.sou(t2);
  perform pg_temp.ok(pg_temp.erro('select public.producao_envio_ver(''' || l1 || ''')') = 'nao_encontrada', 'T2 não abre o envio do T1');

  -- ── H. Decidir ──
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''aprovar'', 2)') = 'versao_diferente', 'aprovar uma versão que não é a última recusa');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''devolver'', 1, ''  '')') = 'falta_nota', 'devolver sem nota recusa');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''pagar'', 1, null, current_date)') = 'estado_diferente', 'pagar antes de aprovar recusa');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''inventar'', 1)') = 'dados_invalidos', 'ação inventada recusa');
  perform public.producao_decidir(l1, 'devolver', 1, 'Falta a refeição de dia 25.');
  j := public.producao_lista();
  perform pg_temp.ok((j#>>'{0,totais,base}')::numeric = 0 and j#>>'{0,porCorrigir,folhas}' = '1' and (j#>>'{0,porCorrigir,base}')::numeric = 300, 'a devolvida sai dos totais e fica por corrigir');
  perform pg_temp.sou(t1);
  perform pg_temp.ok(public.producao_minhas()#>>'{ligacoes,0,nota}' = 'Falta a refeição de dia 25.', 'T1 lê a nota');
  v := public.producao_enviar(l1, 1, folha, ficha, totais, 'Dia 25: refeição de 0 para 15 €.');
  perform pg_temp.ok(v->>'estado' = 'enviada' and v->'nota' = 'null'::jsonb and jsonb_array_length(v->'versoes') = 2, 'T1 envia a v2 e a nota fica resolvida');
  perform pg_temp.sou(p1);
  perform public.producao_decidir(l1, 'aprovar', 2);
  perform pg_temp.ok(public.producao_ver(prod)#>>'{departamentos,0,lugares,0,aprovadaVersao}' = '2', 'P1 aprova a v2');
  perform pg_temp.ok(pg_temp.erro('select public.producao_editar(''' || prod || ''', ''{"nome":"Outro"}'')') = 'ja_tem_folhas', 'com folhas aprovadas o nome não muda');
  perform pg_temp.ok(pg_temp.erro('select public.producao_editar(''' || prod || ''', ''{"regras":{"heA":9}}'')') = 'ja_tem_folhas', 'nem o acordo de horas');
  perform pg_temp.ok(pg_temp.erro('select public.producao_editar(''' || prod || ''', ''{"fim":"2026-11-30","cliente":"Doce"}'')') = '', 'mas as datas e o cliente sim');
  perform pg_temp.sou(t1);
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 2, %L, %L, %L)', l1, folha, ficha, totais)) = 'estado_diferente', 'com a folha aprovada o técnico não envia');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_despesa_gravar(%L, %L)', l1, '{"tipo":"faturada","descricao":"x","data":"2026-11-23","valor":1}')) = 'estado_diferente', 'nem junta despesas');

  -- ── I. Recibo e pagamento ──
  doc := public.producao_documento_novo(l1, 'recibo', 'recibo.pdf', 'application/pdf', 1000);
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_recibo_gravar(%L, %L)', l1, jsonb_build_object('base', 300, 'iva', 69, 'retencao', 69, 'documentoId', doc->>'id'))) = 'documento_em_falta', 'recibo sem o ficheiro recusa');
  perform pg_temp.ok(pg_temp.erro(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'producao', doc->>'caminho')) = '', 'T1 envia o ficheiro para o caminho que recebeu');
  perform pg_temp.ok(pg_temp.erro(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'producao', 'qualquer/coisa.pdf')) = 'sem_permissao', 'T1 não escreve noutro caminho');
  v := public.producao_recibo_gravar(l1, jsonb_build_object('base', 300, 'iva', 69, 'retencao', 69, 'numero', 'FR 1', 'documentoId', doc->>'id'));
  perform pg_temp.ok((v#>>'{recibo,total}')::numeric = 300 and v#>>'{recibo,versao}' = '2', 'recibo gravado, com o total calculado aqui');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_lista()#>>'{0,recibosPorConfirmar}' = '0', 'o recibo certo não dá aviso na lista');
  perform pg_temp.sou(t1);
  doc := public.producao_documento_novo(l1, 'recibo', 'recibo2.pdf', 'application/pdf', 1000);
  insert into storage.objects (bucket_id, name) values ('producao', doc->>'caminho');
  perform public.producao_recibo_gravar(l1, jsonb_build_object('base', 300, 'iva', 0, 'retencao', 69, 'numero', 'FR 2', 'documentoId', doc->>'id'));
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_lista()#>>'{0,recibosPorConfirmar}' = '1', 'um recibo sem o IVA da folha dá aviso na lista');
  perform pg_temp.sou(t1);
  doc := public.producao_documento_novo(l1, 'recibo', 'recibo3.pdf', 'application/pdf', 1000);
  insert into storage.objects (bucket_id, name) values ('producao', doc->>'caminho');
  perform public.producao_recibo_gravar(l1, jsonb_build_object('base', 300, 'iva', 69, 'retencao', 69, 'numero', 'FR 3', 'documentoId', doc->>'id'));
  perform pg_temp.sou(t2);
  perform pg_temp.ok(pg_temp.conta('select 1 from storage.objects where bucket_id = ''producao''') = 0 and pg_temp.conta('select id from public.producao_documentos') = 0, 'T2 não vê o ficheiro');
  perform pg_temp.sou(p2);
  perform pg_temp.ok(pg_temp.conta('select 1 from storage.objects where bucket_id = ''producao''') = 0 and pg_temp.conta('select id from public.producao_documentos') = 0, 'P2 não vê o ficheiro');
  perform pg_temp.sou(null);
  perform pg_temp.ok(pg_temp.conta('select 1 from storage.objects where bucket_id = ''producao''') = 0, 'sem sessão não se vê o ficheiro');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.conta(format('select 1 from storage.objects where bucket_id = %L and name = %L', 'producao', doc->>'caminho')) = 1, 'P1 abre o recibo que recebeu');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''pagar'', 2)') = 'data_invalida', 'pagar sem data recusa');
  perform public.producao_decidir(l1, 'pagar', 2, null, current_date, 'TRF 12');
  perform pg_temp.ok(public.producao_ver(prod)#>>'{departamentos,0,lugares,0,pagaRef}' = 'TRF 12', 'P1 marca como paga');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''reabrir'', 2)') = 'estado_diferente', 'uma folha paga não se reabre sem anular o pagamento');
  perform public.producao_decidir(l1, 'anular_pagamento', 2);
  perform public.producao_decidir(l1, 'reabrir', 2, 'Falta uma hora');
  j := public.producao_ver(prod)#>'{departamentos,0,lugares,0}';
  perform pg_temp.ok(j->>'estado' = 'enviada' and j->'aprovadaVersao' = 'null'::jsonb and j->'pagaEm' = 'null'::jsonb, 'P1 reabre: volta a enviada, sem aprovação');

  -- ── J. Despesas ──
  perform pg_temp.sou(t1);
  desp := public.producao_despesa_gravar(l1, '{"tipo":"reembolso","descricao":"Táxi","data":"2026-11-24","valor":12.5}');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 2, %L, %L, %L)', l1, folha, ficha, totais)) = 'documento_em_falta', 'despesa sem fotografia não segue');
  doc := public.producao_documento_novo(l1, 'despesa', 'taxi.jpg', 'image/jpeg', 1000);
  insert into storage.objects (bucket_id, name) values ('producao', doc->>'caminho');
  perform public.producao_despesa_gravar(l1, jsonb_build_object('id', desp, 'tipo', 'reembolso', 'descricao', 'Táxi', 'data', '2026-11-24', 'valor', 12.5, 'documentoId', doc->>'id'));
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 2, %L, %L, %L)', l1, folha, ficha, totais)) = 'despesas_diferentes', 'totais sem a despesa recusam');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.conta('select id from public.producao_documentos where tipo = ''despesa''') = 0 and pg_temp.conta('select id from public.producao_despesas') = 0
    and pg_temp.conta(format('select 1 from storage.objects where name = %L', doc->>'caminho')) = 0, 'P1 não vê a despesa nem a foto antes do envio');
  perform pg_temp.sou(t2);
  perform pg_temp.ok(pg_temp.conta('select id from public.producao_despesas') = 0, 'T2 não vê a despesa do T1');
  perform pg_temp.sou(t1);
  v := public.producao_enviar(l1, 2, folha, ficha, totais || '{"reembolsos":12.5,"transferir":312.5}');
  perform pg_temp.ok(v#>>'{versoes,2,versao}' = '3', 'T1 envia a v3 com a despesa');
  perform pg_temp.ok(pg_temp.erro('select public.producao_documento_apagar(''' || (doc->>'id') || ''')') = '' and pg_temp.conta('select id from public.producao_documentos where id = ''' || (doc->>'id') || '''') = 1, 'um documento enviado não se apaga');
  perform pg_temp.sou(p1);
  j := public.producao_ver(prod)#>'{departamentos,0,lugares,0,envio}';
  perform pg_temp.ok((j#>>'{despesas,0,valor}')::numeric = 12.5 and j#>>'{despesas,0,documento,caminho}' = doc->>'caminho'
    and pg_temp.conta(format('select 1 from storage.objects where name = %L', doc->>'caminho')) = 1, 'P1 vê a despesa e a foto depois do envio');

  -- ── K. Trocar e cancelar ──
  v := public.producao_convite_renovar(l1, 'Rita', 'Assistente');
  novo := v->>'codigo';
  j := public.producao_ver(prod);
  perform pg_temp.ok(j#>>'{departamentos,0,lugares,0,conviteFechado}' = 'true' and j#>>'{departamentos,0,lugares,1,nome}' = 'Rita' and j#>>'{departamentos,0,lugares,2,id}' = l2::text, 'trocar com folha: a folha fica e a pessoa nova entra logo a seguir');
  perform pg_temp.ok(public.producao_convite(c1)->>'estado' = 'anulado' and public.producao_convite(novo)->>'estado' = 'livre', 'o código antigo deixa de funcionar e o novo funciona');
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''devolver'', 3, ''x'')') = 'convite_fechado', 'não se devolve a quem já não pode corrigir');
  perform pg_temp.sou(t1);
  perform pg_temp.ok(public.producao_minhas()#>>'{ligacoes,0,conviteFechado}' = 'true', 'T1 continua a ver a folha que enviou');
  perform pg_temp.ok(pg_temp.erro(format('select public.producao_enviar(%L, 3, %L, %L, %L)', l1, folha, ficha, totais)) = 'convite_fechado', 'mas já não envia');

  perform pg_temp.sou(t2);
  perform public.producao_aceitar(c2, 'F2');
  desp := public.producao_despesa_gravar(l2, '{"tipo":"faturada","descricao":"Fita","data":"2026-11-24","valor":5}');
  perform pg_temp.sou(p1);
  v := public.producao_convite_renovar(l2);
  perform pg_temp.ok(v->>'lugarId' = l2::text, 'cancelar sem folha: é o mesmo lugar, com código novo');
  perform pg_temp.sou(t2);
  j := public.producao_minhas();
  perform pg_temp.ok(j->'ligacoes' = '[]'::jsonb and j#>>'{canceladas,0,folhaId}' = 'F2' and pg_temp.conta('select id from public.producao_despesas') = 0, 'T2 sabe que foi cancelado e a despesa por enviar sai');
  v := public.producao_aceitar(v->>'codigo', 'F2');
  perform pg_temp.ok(v->>'estado' = 'meu' and public.producao_minhas()->'canceladas' = '[]'::jsonb, 'a mesma folha pode voltar com o código novo');

  -- ── L. Desistir e religar ──
  perform pg_temp.ok(public.producao_religar(l2, 'F3')->>'folhaId' = 'F3', 'T2 liga outra folha');
  perform public.producao_desistir(l2);
  perform pg_temp.sou(p1);
  perform pg_temp.ok(public.producao_ver(prod)#>>'{departamentos,0,lugares,2,estado}' = 'convidado', 'T2 desistiu: o lugar volta a convidado');
  perform public.producao_lugar_tirar(l2);
  perform pg_temp.ok(public.producao_ver(prod)::text not like '%' || l2 || '%', 'P1 tira um lugar por aceitar');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugar_tirar(''' || l1 || ''')') = 'lugar_ocupado', 'mas não um com folha');
  perform public.producao_lugar_tirar(l3);
  perform pg_temp.ok(jsonb_array_length(public.producao_ver(prod)->'departamentos') = 1 and public.producao_convite(c3)->>'estado' = 'anulado', 'o departamento vazio sai e o código fica anulado');
  perform pg_temp.ok(jsonb_array_length(public.producao_lugares_juntar(prod, null, '{"nome":"Arte","orcamento":50}', '[{"nome":"Sofia"},{}]')) = 2, 'P1 junta um departamento novo');
  perform pg_temp.ok(pg_temp.erro('select public.producao_lugares_juntar(''' || prod || ''', null, ''{"nome":"arte"}'', ''[{}]'')') = 'departamento_repetido', 'departamento repetido recusa');
  perform pg_temp.ok(public.producao_equipa()::text like '%Ana Ribeiro%' and public.producao_equipa()::text !~ '300|salario', 'equipa habitual: nomes, nunca valores');

  -- ── L2. Apagar uma produção com folhas (0015): só fechada e sem provas ──
  outra := public.producao_criar('{"nome":"Falhada","produtora":"P1","inicio":"2026-11-01","fim":"2026-11-02","departamentos":[{"nome":"Arte","lugares":[{}]}]}');
  j := public.producao_ver(outra);
  l3 := (j#>>'{departamentos,0,lugares,0,id}')::uuid; c3 := j#>>'{departamentos,0,lugares,0,codigo}';
  perform pg_temp.sou(t2);
  perform public.producao_aceitar(c3, 'FALHADA1');
  perform public.producao_enviar(l3, 0, folha, ficha, totais);
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar(''' || outra || ''')') = 'ja_tem_folhas', 'aberta e com uma folha não se apaga');
  perform public.producao_decidir(l3, 'aprovar', 1);
  perform public.producao_fechar(outra);
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar(''' || outra || ''')') = 'ja_tem_folhas', 'fechada com uma folha aprovada não se apaga');
  perform public.producao_reabrir(outra);
  perform public.producao_decidir(l3, 'reabrir', 1, 'engano');
  perform public.producao_fechar(outra);
  perform pg_temp.sou(p2);
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar(''' || outra || ''')') = 'nao_encontrada', 'P2 não apaga a de P1');
  perform pg_temp.servidor();
  insert into public.producao_recibos (producao_id, lugar_id, versao, numero, base, iva, retencao, total, substituido_em)
    values (outra, l3, 1, 'FR 9', 300, 69, 69, 300, now());
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar(''' || outra || ''')') = 'ja_tem_folhas', 'com um recibo, mesmo substituído, não se apaga');
  perform pg_temp.servidor();
  delete from public.producao_recibos where producao_id = outra;
  perform pg_temp.sou(p1);
  perform public.producao_apagar(outra);
  perform pg_temp.ok(public.producao_ver(outra) is null and public.producao_convite(c3)->>'estado' = 'anulado', 'fechada e só com uma folha por aprovar: apaga-se, e o código não volta a servir');
  perform pg_temp.sou(t2);
  perform pg_temp.ok(public.producao_minhas()::text like '%FALHADA1%', 'o técnico vê que a ligação dele foi cancelada');
  perform pg_temp.servidor();
  perform pg_temp.ok((select count(*) from public.producao_envios where lugar_id = l3) = 0, 'não fica nada da produção apagada');
  perform pg_temp.sou(p1);

  -- ── M. Fechar, apagar os dados, apagar contas ──
  perform pg_temp.ok(pg_temp.erro('select public.producao_apagar(''' || prod || ''')') = 'ja_tem_folhas', 'uma produção com folhas não se apaga');
  perform public.producao_fechar(prod);
  perform pg_temp.ok(pg_temp.erro('select public.producao_decidir(''' || l1 || ''', ''aprovar'', 3)') = 'fechada' and pg_temp.erro('select public.producao_editar(''' || prod || ''', ''{}'')') = 'fechada', 'fechada: só leitura para a produtora');
  perform pg_temp.ok(public.producao_convite(novo)->>'estado' = 'fechada', 'fechada: os convites não abrem');
  perform public.producao_arquivar(prod, true);
  perform pg_temp.ok(public.producao_ver(prod)->>'arquivadaEm' is not null and public.producao_lista()#>>'{0,arquivadaEm}' is not null, 'arquivada: continua a ler-se, com a data');
  perform pg_temp.ok((select count(*) from public.producao_envios where producao_id = prod) > 0, 'arquivar não apaga folhas');
  perform pg_temp.sou(p2);
  perform pg_temp.ok(pg_temp.erro('select public.producao_arquivar(''' || prod || ''', false)') = 'nao_encontrada', 'P2 não mexe no arquivo de P1');
  perform pg_temp.sou(p1);
  perform public.producao_reabrir(prod);
  perform pg_temp.ok(public.producao_ver(prod)->>'arquivadaEm' is null, 'reabrir tira do arquivo');
  perform pg_temp.ok(pg_temp.erro('select public.producao_arquivar(''' || prod || ''', true)') = 'estado_diferente', 'uma produção aberta não se arquiva');
  perform public.producao_decidir(l1, 'aprovar', 3);
  perform public.producao_fechar(prod);
  perform pg_temp.servidor();
  update public.producoes set fechada_em = now() - interval '11 months' where id = prod;
  perform public.producao_manutencao();
  perform pg_temp.ok((select dados_apagados_em from public.producoes where id = prod) is null, 'aos 11 meses ainda cá está tudo');
  update public.producoes set fechada_em = now() - interval '13 months' where id = prod;
  perform public.producao_manutencao();
  select x.folha || x.ficha into v from public.producao_envios x where x.lugar_id = l1 and x.versao = 3;
  perform pg_temp.ok(v::text !~ '200000001|PT50|Rua Inventada|ana@|910000001|segredo' and v::text ~ 'Ana Ribeiro', 'aos 12 meses saem NIF, IBAN, morada e contactos; fica o nome');
  perform pg_temp.ok((select count(*) from public.producao_documentos where producao_id = prod) = 0 and (select count(*) from public.producao_recibos where producao_id = prod) = 0
    and (select count(*) from public.producao_ficheiros_apagar) >= 2, 'e os ficheiros vão para a lista de limpeza');
  perform pg_temp.sou(p1);
  perform pg_temp.ok(pg_temp.erro('select public.producao_reabrir(''' || prod || ''')') = 'dados_apagados', 'depois disso já não se reabre');
  perform pg_temp.ok((public.producao_lista()#>>'{0,totais,base}')::numeric = 300, 'os totais ficam');
  perform pg_temp.servidor();
  delete from auth.users where id = t1;
  perform pg_temp.ok((select count(*) from public.producao_envios where lugar_id = l1) = 3 and (select tecnico from public.producao_lugares where id = l1) is null, 'apagar a conta do técnico: a produtora fica com o que recebeu');
  -- Uma segunda conta na mesma produtora (ainda sem ecrãs: só a estrutura)
  insert into auth.users (id, aud, role, email, raw_user_meta_data) values (soc, 'authenticated', 'authenticated', 'teste-soc@exemplo.invalid', '{"lang":"pt"}');
  insert into public.producao_membros (empresa_id, user_id, papel) values (emp, soc, 'membro');
  perform pg_temp.sou(soc);
  perform pg_temp.ok(jsonb_array_length(public.producao_lista()) = 1 and public.producao_ver(prod) is not null and public.producao_envio_ver(l1, 3) is not null, 'a segunda conta vê as produções da produtora');
  perform pg_temp.ok(pg_temp.erro('select public.producao_empresa_gravar(''{"nome":"x"}'')') = 'nao_encontrada', 'mas não muda a ficha');
  perform pg_temp.ok(not (public.producao_empresa()->>'sozinha')::boolean, 'e a app sabe que já não é a única');
  perform pg_temp.servidor();
  delete from auth.users where id = p1;
  perform pg_temp.ok((select count(*) from public.producoes where id = prod and dono is null) = 1, 'apagar a conta de quem criou: com outra conta na produtora, as produções ficam');
  perform pg_temp.sou(soc);
  perform pg_temp.ok(jsonb_array_length(public.producao_lista()) = 1, 'e a outra conta continua a vê-las');
  perform pg_temp.servidor();
  delete from auth.users where id = soc;
  perform pg_temp.ok((select count(*) from public.producao_empresas where id = emp) = 0 and (select count(*) from public.producao_empresas where nome = 'Horizonte') = 1, 'a última conta leva a produtora com ela, e só a dela');
  perform pg_temp.ok((select count(*) from public.producoes where id = prod) = 0 and (select count(*) from public.producao_codigos where codigo = c1) = 1, 'apagar a conta da produtora apaga tudo; o código não volta a ser usado');

  -- ── N. Adivinhar códigos ──
  perform pg_temp.sou(null);
  for i in 1..25 loop e := public.producao_convite('ZZZZZZ')->>'estado'; end loop;
  perform pg_temp.ok(e = 'muitas', 'ao fim de 20 códigos errados, espera');
  -- O endereço é o que a Cloudflare diz; um x-forwarded-for inventado não conta
  for i in 1..21 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '203.0.113.7', 'x-forwarded-for', '10.0.0.' || i)::text, true);
    e := public.producao_convite('ZZZZZZ')->>'estado';
    if i = 20 then perform pg_temp.ok(e = 'desconhecido', 'outro endereço tem as suas 20 tentativas'); end if;
  end loop;
  perform pg_temp.ok(e = 'muitas', 'mudar o x-forwarded-for não dá mais tentativas');
  perform set_config('request.headers', '', true);
  -- Com conta, conta a conta: noutro endereço continua bloqueada
  perform pg_temp.sou(t2);
  for i in 1..21 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '198.51.100.' || i)::text, true);
    e := public.producao_convite('ZZZZZZ')->>'estado';
  end loop;
  perform pg_temp.ok(e = 'muitas', 'nem mudar de endereço, com a mesma conta');
  perform set_config('request.headers', '', true);
  perform pg_temp.servidor();
  perform pg_temp.ok(not exists (select 1 from public.producao_emails where resultado not in ('sem_chave', 'erro')), 'sem chave, nenhum email sai');
end $teste$;

-- Desfaz tudo e mostra o relatório
do $$
begin
  perform set_config('role', 'postgres', true);
  raise exception 'RELATORIO: % certos, % errados%', current_setting('t.certos'), current_setting('t.errados'), current_setting('t.log');
end $$;
