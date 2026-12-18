// supabase/functions/producao-limpeza/index.ts
// Apaga do Storage os ficheiros da WrapSheet Produção que já não têm dono
// (fotografias de despesas e PDF de recibos).
//
// Porquê uma função: em SQL apagam-se linhas, não ficheiros. Quando sai uma
// linha de producao_documentos, um gatilho põe o caminho do ficheiro em
// producao_ficheiros_apagar (migração 0009). Uma vez por dia,
// producao_manutencao() (migração 0012) chama esta função, que trata da lista.
//
// Quem a pode chamar: qualquer pessoa, porque a chave que vai no pedido é a
// pública (anon). Por isso só aceita POST, não lê nada do que vem no pedido, só
// apaga o que a tabela já mandou apagar e responde com dois números, nunca com
// caminhos. Chamá-la fora de horas só adianta o trabalho da noite.
//
// A ordem conta: primeiro o ficheiro, só depois a linha. Se o Storage falhar, a
// linha fica e amanhã tenta-se outra vez. Um ficheiro que já não exista não é
// erro, e a linha dele sai.
//
// Segredos: nenhum a mais. SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em
// todas as funções. Não leva CORS: quem chama é a base de dados, nunca um browser.
//
// Deploy: supabase functions deploy producao-limpeza
// Depois, no vault, o segredo producao_limpeza com o endereço e a chave pública
// (a forma exata está em producao_manutencao).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/** Quantos caminhos por chamada. O que sobrar fica para amanhã. */
const MAXIMO = 500;
/** Quantos de cada vez. Os caminhos vão no endereço do pedido à base de dados,
 *  uns 120 caracteres cada um: 100 davam um endereço de 12 KB, que um servidor
 *  pode recusar. */
const LOTE = 50;

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } }
  );

  const { data, error } = await supabase
    .from("producao_ficheiros_apagar")
    .select("caminho")
    .order("desde")
    .limit(MAXIMO);
  if (error) {
    console.error("producao-limpeza: ler a lista:", error.message);
    return json({ error: "db" }, 500);
  }
  const caminhos = (data ?? []).map((l) => l.caminho as string);

  let apagados = 0;
  for (let i = 0; i < caminhos.length; i += LOTE) {
    const lote = caminhos.slice(i, i + LOTE);

    // Cinto e suspensórios: um caminho que voltou a ter documento não se apaga.
    // Não devia acontecer (cada documento leva um caminho novo), mas um ficheiro
    // apagado por engano é a prova de uma despesa que se perde. Se não se
    // conseguir confirmar, o lote inteiro espera.
    const { data: vivos, error: erroVivos } = await supabase
      .from("producao_documentos")
      .select("caminho")
      .in("caminho", lote);
    if (erroVivos) {
      console.error("producao-limpeza: confirmar os documentos:", erroVivos.message);
      continue;
    }
    const comDono = new Set((vivos ?? []).map((v) => v.caminho as string));
    const semDono = lote.filter((c) => !comDono.has(c));

    if (semDono.length) {
      const { error: erroFicheiros } = await supabase.storage.from("producao").remove(semDono);
      if (erroFicheiros) {
        console.error("producao-limpeza: apagar do Storage:", erroFicheiros.message);
        continue;
      }
    }

    // Saem também as linhas dos que têm dono: já não são para apagar
    const { error: erroLinhas } = await supabase.from("producao_ficheiros_apagar").delete().in("caminho", lote);
    if (erroLinhas) {
      console.error("producao-limpeza: limpar a lista:", erroLinhas.message);
      continue;
    }
    apagados += semDono.length;
  }

  const { count, error: erroConta } = await supabase
    .from("producao_ficheiros_apagar")
    .select("caminho", { count: "exact", head: true });
  if (erroConta) console.error("producao-limpeza: contar o que falta:", erroConta.message);

  return json({ apagados, porApagar: count ?? null });
});
