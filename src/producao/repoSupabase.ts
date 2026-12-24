// src/producao/repoSupabase.ts
//
// Os dados a sério: as funções producao_* da base de dados (0011) e os ficheiros
// no balde privado `producao` (0012). Quem decide o que cada conta pode ver e
// fazer é a base de dados; aqui só se pede e se traduzem os erros.
import { supabase } from "../lib/supabase";
import { envioSeguro, producaoSegura } from "./folhaSegura";
import { CODIGOS_ERRO, ErroProducao, type CodigoErro, type FicheiroLocal, type Repo } from "./repo";
import type { Documento, Envio, Producao } from "./tipos";

const BALDE = "producao";
/** Sem rede, o pedido no Android não tem fim: ao fim disto diz-se "sem rede" */
const PRAZO_MS = 25_000;
/** Validade dos endereços dos ficheiros */
const LINK_SEGUNDOS = 600;

type ErroPostgrest = { code?: string; message?: string; details?: string; status?: number };

/** O erro da base de dados (ou da rede) num dos nossos códigos. */
export function traduzirErro(e: ErroPostgrest | null | undefined, status?: number): ErroProducao {
  const msg = String(e?.message ?? "");
  const nosso = /producao:([a-z_]+)/.exec(msg)?.[1];
  if (nosso) return new ErroProducao((CODIGOS_ERRO as readonly string[]).includes(nosso) ? (nosso as CodigoErro) : "inesperado", nosso);
  if (/abort|fetch|network|timeout|timed out|connection/i.test(msg) && !e?.code) return new ErroProducao("sem_rede", msg);
  // A função não existe: a base de dados ainda não tem a parte da Produção
  if (e?.code === "PGRST202" || e?.code === "42883" || status === 404) return new ErroProducao("sem_servico", msg);
  if (e?.code === "PGRST301" || e?.code === "PGRST303" || e?.code === "42501" || status === 401) return new ErroProducao("sem_sessao", msg);
  return new ErroProducao("inesperado", `${e?.code ?? status ?? ""} ${msg}`.trim());
}

async function rpc<T>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const corta = new AbortController();
  const t = setTimeout(() => corta.abort(), PRAZO_MS);
  try {
    const { data, error, status } = await supabase.rpc(nome, args).abortSignal(corta.signal);
    if (error) throw corta.signal.aborted ? new ErroProducao("sem_rede") : traduzirErro(error, status);
    return data as T;
  } catch (e: any) {
    throw e instanceof ErroProducao ? e : traduzirErro({ message: String(e?.message ?? e) });
  } finally {
    clearTimeout(t);
  }
}

async function subir(lugarId: string, tipo: "despesa" | "recibo", f: FicheiroLocal): Promise<Documento> {
  // Primeiro o registo (que diz o caminho e confere o tipo e o tamanho), depois
  // o ficheiro: o Storage só aceita caminhos que saíram da base de dados
  let corpo: Blob | ArrayBuffer;
  try {
    corpo = await f.corpo();
  } catch {
    throw new ErroProducao("ficheiro_ilegivel");
  }
  const tamanho = "byteLength" in corpo ? corpo.byteLength : corpo.size;
  const { id, caminho } = await rpc<{ id: string; caminho: string }>("producao_documento_novo", {
    p_lugar: lugarId, p_tipo: tipo, p_nome: f.nome, p_mime: f.mime, p_tamanho: tamanho,
  });
  const { error } = await supabase.storage.from(BALDE).upload(caminho, corpo, { contentType: f.mime, upsert: false });
  if (error) {
    rpc("producao_documento_apagar", { p_id: id }).catch(() => {});
    throw traduzirErro({ message: error.message });
  }
  return { id, caminho, nome: f.nome, mime: f.mime };
}

const vazioParaNull = (s: string | undefined) => (s?.trim() ? s.trim() : null);

export const repoSupabase: Repo = {
  // ── Produtora ──
  minhaProdutora: () => rpc("producao_empresa"),
  gravarProdutora: (p) => rpc("producao_empresa_gravar", { p }),
  lista: () => rpc("producao_lista"),
  // As folhas foram escritas por outras pessoas: ver folhaSegura.ts
  ver: async (id) => {
    const p = await rpc<Producao | null>("producao_ver", { p_id: id });
    return p && producaoSegura(p);
  },
  equipa: () => rpc("producao_equipa"),
  criar: (p) => rpc("producao_criar", { p }),
  editar: (id, p) => rpc("producao_editar", { p_id: id, p }),
  juntarLugares: (id, alvo, quem) =>
    rpc("producao_lugares_juntar", {
      p_id: id,
      p_departamento: "departamentoId" in alvo ? alvo.departamentoId : null,
      p_novo: "departamentoId" in alvo ? null : alvo,
      p_quem: quem,
    }),
  editarDepartamento: (departamentoId, p) => rpc("producao_departamento_editar", { p_departamento: departamentoId, p }),
  tirarDepartamento: (departamentoId) => rpc("producao_departamento_tirar", { p_departamento: departamentoId }),
  editarLugar: (lugarId, q) => rpc("producao_lugar_editar", { p_lugar: lugarId, p_nome: vazioParaNull(q.nome), p_funcao: vazioParaNull(q.funcao) }),
  tirarLugar: (lugarId) => rpc("producao_lugar_tirar", { p_lugar: lugarId }),
  renovarConvite: (lugarId, q) =>
    rpc("producao_convite_renovar", { p_lugar: lugarId, p_nome: vazioParaNull(q?.nome), p_funcao: vazioParaNull(q?.funcao) }),
  decidir: (lugarId, acao, versao, o) =>
    rpc("producao_decidir", {
      p_lugar: lugarId, p_acao: acao, p_versao: versao, p_nota: vazioParaNull(o?.nota), p_data: o?.data || null, p_ref: vazioParaNull(o?.ref),
    }),
  fechar: (id) => rpc("producao_fechar", { p_id: id }),
  reabrir: (id) => rpc("producao_reabrir", { p_id: id }),
  arquivar: (id, sim) => rpc("producao_arquivar", { p_id: id, p_sim: sim }),
  apagar: (id) => rpc("producao_apagar", { p_id: id }),

  // ── Técnico ──
  convite: (codigo) => rpc("producao_convite", { p_codigo: codigo }),
  aceitar: (codigo, folhaId, nome) => rpc("producao_aceitar", { p_codigo: codigo, p_folha: folhaId, p_nome: vazioParaNull(nome) }),
  minhas: () => rpc("producao_minhas"),
  religar: (lugarId, folhaId) => rpc("producao_religar", { p_lugar: lugarId, p_folha: folhaId }),
  desistir: (lugarId) => rpc("producao_desistir", { p_lugar: lugarId }),
  subirDocumento: subir,
  apagarDocumento: (id) => rpc("producao_documento_apagar", { p_id: id }),
  gravarDespesa: (lugarId, d) => rpc("producao_despesa_gravar", { p_lugar: lugarId, p: d }),
  apagarDespesa: (id) => rpc("producao_despesa_apagar", { p_id: id }),
  enviar: (lugarId, e) =>
    rpc("producao_enviar", {
      p_lugar: lugarId, p_versao_anterior: e.versaoAnterior, p_folha: e.folha, p_ficha: e.ficha, p_totais: e.totais, p_mensagem: vazioParaNull(e.mensagem),
    }),
  gravarRecibo: (lugarId, r) => rpc("producao_recibo_gravar", { p_lugar: lugarId, p: r }),

  // ── Os dois ──
  envio: async (lugarId, versao) => envioSeguro(await rpc<Envio>("producao_envio_ver", { p_lugar: lugarId, p_versao: versao ?? null })),
  linkDocumento: async (d, descarregar) => {
    const { data, error } = await supabase.storage.from(BALDE).createSignedUrl(d.caminho, LINK_SEGUNDOS, descarregar ? { download: d.nome || true } : undefined);
    if (error || !data?.signedUrl) throw traduzirErro({ message: error?.message ?? "sem link" });
    return data.signedUrl;
  },
};
