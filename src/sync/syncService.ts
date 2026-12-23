import { supabase } from "../lib/supabase";
import { epocaDosDados } from "../storage/clearLocal";
import { Profile, deleteProfile, listProfiles, upsertProfile } from "../storage/profile";
import {
  ProjectState,
  archiveProject,
  deleteArchivedProject,
  deleteProject,
  getProject,
  listAllProjectsFull,
  listArchivedProjects,
  saveProject,
} from "../storage/projects";

// ─── Regras do protocolo ──────────────────────────────────────────────────────
// 1) Last-write-wins pelos carimbos updatedAt, nas DUAS direções: um aparelho
//    com uma cópia velha nunca esmaga a edição mais recente de outro (era o
//    bug: marcar pago no iPhone e o PC repor "a receber" no sync seguinte).
// 2) Eliminações deixam LÁPIDE na cloud (data.deleted=true) — sem isso, o
//    outro aparelho que ainda tinha o projeto ressuscitava-o para todos.
// 3) O estado "arquivado" viaja na cloud (data.archived) — era local e
//    perdia-se entre aparelhos.

// Refresh token guardado já não é aceite pelo servidor (sessão rotacionada
// noutro dispositivo, storage antigo do Expo Go, etc.).
function isInvalidRefreshToken(err: any): boolean {
  const msg = String(err?.message ?? err ?? "").toLowerCase();
  return msg.includes("refresh token") || err?.code === "refresh_token_not_found";
}

// Os ecrãs chamam o sync em fire-and-forget; uma exceção aqui (ex.: renovação
// do token a falhar dentro do fetch do Supabase) subia como unhandled rejection
// e rebentava a app. O sync nunca deve derrubar a UI: loga e, se a sessão está
// morta, purga-a localmente para o guard mandar o utilizador para o login.
async function guard(label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    console.error(`[sync] ${label}:`, e);
    if (isInvalidRefreshToken(e)) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    }
  }
}

// Erros devolvidos (não lançados) pelo PostgREST. 23503 = violação de foreign
// key no user_id: a conta foi apagada no servidor mas o token deste aparelho
// ainda está vivo (~1h) — sessão fantasma. Corta já a sessão local em vez de
// esperar que o token expire.
async function syncErr(label: string, error: any): Promise<void> {
  console.error(`[sync] ${label}:`, error?.message ?? error);
  if (error?.code === "23503") {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  }
}

// ── Aviso de perfil recusado pelo servidor ───────────────────────────────────
// O trigger `enforce_profile_limit` recusa perfis acima do plano. Antes isso
// morria num console.error: o perfil ficava a funcionar no aparelho mas nunca
// subia, e o utilizador não via nada. Guardamos o aviso para o ecrã de Perfis
// o mostrar uma vez.
let profileRejected = false;
function isProfileLimitError(error: any): boolean {
  const msg = String(error?.message ?? "");
  return error?.code === "P0001" || msg.includes("profile_limit_reached");
}
/** Houve um perfil recusado pelo servidor desde a última vez que se perguntou? */
export function consumeProfileRejected(): boolean {
  const v = profileRejected;
  profileRejected = false;
  return v;
}

// Carimbo → ms (formatos ISO locais e timestamptz do Postgres não são
// comparáveis como texto: "…Z" vs "…+00:00")
function ts(v: any): number {
  const n = Date.parse(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

/* ---------- Upload local → Supabase (só o que é mais novo) ---------- */

async function uploadProjects(userId: string): Promise<void> {
  const projects = await listAllProjectsFull();
  if (!projects.length) return;
  const archivedIds = new Set((await listArchivedProjects()).map((i) => i.id));

  const { data: cloud, error: e1 } = await supabase
    .from("projects").select("id, updated_at").eq("user_id", userId);
  if (e1) { await syncErr("uploadProjects", e1); return; }
  const cloudTs = new Map((cloud ?? []).map((r: any) => [r.id, ts(r.updated_at)]));

  const rows = projects
    .filter((p) => {
      const c = cloudTs.get(p.id);
      return c == null || ts(p.updatedAt) > c;
    })
    .map((p) => ({
      id: p.id,
      user_id: userId,
      data: { ...p, archived: archivedIds.has(p.id) },
      updated_at: p.updatedAt || new Date().toISOString(),
    }));
  if (!rows.length) return;

  const { error } = await supabase.from("projects").upsert(rows, {});
  if (error) await syncErr("uploadProjects", error);
}

async function uploadProfiles(userId: string): Promise<void> {
  const profiles = await listProfiles();
  if (!profiles.length) return;

  const { data: cloud, error: e1 } = await supabase
    .from("profiles").select("id, updated_at").eq("user_id", userId);
  if (e1) { await syncErr("uploadProfiles", e1); return; }
  const cloudTs = new Map((cloud ?? []).map((r: any) => [r.id, ts(r.updated_at)]));

  const rows = profiles
    .filter((p) => {
      const c = cloudTs.get(p.id);
      // Perfis antigos sem carimbo: só sobem se a cloud não os tiver
      return c == null || ts(p.updatedAt) > c;
    })
    .map((p) => ({
      id: p.id,
      user_id: userId,
      data: p,
      updated_at: p.updatedAt || new Date().toISOString(),
    }));
  if (!rows.length) return;

  const { error } = await supabase.from("profiles").upsert(rows, {});
  if (!error) return;

  // O upsert é UM statement: se o trigger recusar uma linha (perfil acima do
  // plano), o lote inteiro falha e edições legítimas dos OUTROS perfis ficavam
  // por sincronizar, em silêncio. Por isso, ao falhar, repete-se linha a linha:
  // as boas passam, e só a recusada fica de fora (com aviso para a UI).
  if (rows.length === 1) {
    if (isProfileLimitError(error)) profileRejected = true;
    await syncErr("uploadProfiles", error);
    return;
  }
  for (const row of rows) {
    const { error: e } = await supabase.from("profiles").upsert([row], {});
    if (!e) continue;
    if (isProfileLimitError(e)) profileRejected = true;
    await syncErr(`uploadProfiles(${row.id})`, e);
  }
}

/* ---------- Download Supabase → local (só o que é mais novo) ---------- */

// Uma folha de cada vez no troço "ler a cópia local → decidir → gravar". O
// download compara a cópia local com a da cloud e grava a da cloud se for mais
// nova; o registo rápido (storage/gravarRegisto.ts) lê a folha, muda uma linha
// e grava. Os dois ao mesmo tempo — abrir a app pelo lembrete e tocar logo em
// "Saída agora", com a sincronização do arranque ainda a correr — podiam
// cruzar-se: o download lia a cópia de ANTES do toque e gravava a da cloud por
// cima da hora acabada de marcar. Em fila, quem chega depois já lê o que o
// outro gravou e a regra dos carimbos decide certo.
// (Não se chama uma secção exclusiva de dentro de outra: ficava à espera de si
// própria. O pedido à rede faz-se sempre FORA.)
let filaFolhas: Promise<unknown> = Promise.resolve();
export function emExclusivo<T>(fn: () => Promise<T>): Promise<T> {
  const vez = filaFolhas.then(fn);
  filaFolhas = vez.catch(() => {});
  return vez;
}

// Quando a cópia local de cada folha foi confrontada com a da cloud pela
// última vez (ms; só nesta sessão da app). Serve ao registo rápido para não
// repetir o pedido a cada toque (ver pullProjectFromCloud).
const confrontadaEm = new Map<string, number>();
// E quando o pedido de UMA folha falhou ou passou do prazo pela última vez
// (ms; idem). Com a rede má — ou o token expirado, que o cliente Supabase
// tenta renovar durante muitos segundos antes de fazer o pedido — cada toque
// do registo rápido esperava o prazo inteiro antes de gravar no aparelho. Quem
// escreve pede para não insistir num pedido que acabou de falhar
// (`seNaoFalhouHaMenosDeMs`); um confronto que corra bem apaga a memória.
const falhouEm = new Map<string, number>();

export type LinhaDaCloud = { data?: any; updated_at?: any };

/**
 * UMA linha da tabela `projects` da cloud aplicada à cópia local — a regra do
 * download, num sítio só (o download completo e o pedido de uma folha só):
 *   • a cópia local com carimbo igual ou mais novo fica ("local");
 *   • uma lápide mais nova apaga a folha local, ativa ou arquivada ("apagada");
 *   • senão grava-se a da cloud com o carimbo DELA, e o estado arquivado
 *     segue o que a cloud diz ("aplicada").
 * `epoca`: a dos dados quando se fez o pedido (ver epocaDosDados). Se entretanto
 * se saiu da conta, a linha já não tem lugar neste aparelho ("fora").
 */
export async function aplicarLinhaDaCloud(
  row: LinhaDaCloud,
  epoca: number = epocaDosDados()
): Promise<"invalida" | "local" | "apagada" | "aplicada" | "fora"> {
  const remote: any = row?.data;
  if (!remote?.id) return "invalida";
  const remoteTs = Math.max(ts(remote.updatedAt), ts(row.updated_at));

  const resultado = await emExclusivo(async () => {
    const local = await getProject(remote.id);
    if (epoca !== epocaDosDados()) return "fora" as const;
    if (local && ts(local.updatedAt) >= remoteTs) return "local" as const; // local ganha

    if (remote.deleted) {
      // lápide: apaga localmente, esteja onde estiver
      await deleteProject(remote.id).catch(() => {});
      await deleteArchivedProject(remote.id).catch(() => {});
      return "apagada" as const;
    }

    const { archived, deleted, ...state } = remote;
    const isArchivedLocal = (await listArchivedProjects()).some((i) => i.id === state.id);

    if (isArchivedLocal && !archived) {
      // remoto diz "ativo": tira a cópia arquivada antes de gravar
      await deleteArchivedProject(state.id).catch(() => {});
    }
    if (epoca !== epocaDosDados()) return "fora" as const;
    await saveProject(state as ProjectState, { keepTimestamp: true });
    if (archived && !isArchivedLocal) {
      await archiveProject(state.id).catch(() => {});
    }
    return "aplicada" as const;
  });
  if (resultado === "fora") return resultado;
  confrontadaEm.set(String(remote.id), Date.now());
  falhouEm.delete(String(remote.id));
  return resultado;
}

/** Devolve se alguma folha mudou neste aparelho */
async function downloadProjects(userId: string, epoca: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("projects")
    .select("data, updated_at")
    .eq("user_id", userId);

  if (error) { await syncErr("downloadProjects", error); return false; }
  if (!data) return false;

  let mudou = false;
  for (const row of data) {
    try {
      const r = await aplicarLinhaDaCloud(row as LinhaDaCloud, epoca);
      if (r === "fora") break;
      if (r === "aplicada" || r === "apagada") mudou = true;
    } catch {
      // skip invalid rows
    }
  }
  return mudou;
}

/**
 * Traz da cloud UMA folha, antes de o registo rápido lhe escrever: se outro
 * aparelho a mudou entretanto, a cópia dele fica no armazenamento primeiro e a
 * hora marcada vai por cima DELA, não da cópia velha deste aparelho (o envio
 * leva a folha inteira; a cloud fica com a última que chega).
 *
 *   "recente" — confrontada há menos de `seMaisVelhaQueMs`: nem se pergunta;
 *   "ok"      — perguntou-se e a cópia local ficou em dia;
 *   "falhou"  — sem rede, erro ou passou o prazo. Quem chama segue com a
 *               cópia local: marcar a hora nunca fica à espera da rede.
 *               Também sem pedir nada, se o último pedido desta folha falhou
 *               há menos de `seNaoFalhouHaMenosDeMs` (é a ESCRITA que o pede:
 *               com a rede má, cada toque esperava o prazo inteiro antes de
 *               gravar no aparelho; o ecrã, ao abrir, volta sempre a tentar).
 *
 * O prazo corta só a ESPERA pela resposta. Uma resposta que chegue depois dele
 * não é aplicada (gravaria por cima do que entretanto se escreveu); uma que
 * chegue a tempo é aplicada até ao fim, sem prazo (é armazenamento local).
 * (Sem rede e com o token expirado, o cliente Supabase tenta renová-lo durante
 * ~25 s antes de fazer o pedido — por isso não chega um abort do fetch.)
 *
 * Sem rede o pedido tem de falhar LOGO, não ao fim do prazo: o postgrest-js
 * repete sozinho os GET que falham (1 s, 2 s, 4 s de intervalo), e com isso um
 * toque em "Entrada agora" sem rede ficava sempre os 3 s do prazo à espera de
 * nada. Este pedido — e só este — vai com `.retry(false)`: falhou, segue-se
 * com a cópia local. O prazo fica para as redes lentas.
 */
export async function pullProjectFromCloud(
  userId: string,
  projectId: string,
  opts?: { timeoutMs?: number; seMaisVelhaQueMs?: number; seNaoFalhouHaMenosDeMs?: number }
): Promise<"recente" | "ok" | "falhou"> {
  const idade = Date.now() - (confrontadaEm.get(projectId) ?? 0);
  if (opts?.seMaisVelhaQueMs != null && idade < opts.seMaisVelhaQueMs) return "recente";
  const falha = falhouEm.get(projectId);
  if (opts?.seNaoFalhouHaMenosDeMs != null && falha != null && Date.now() - falha < opts.seNaoFalhouHaMenosDeMs) return "falhou";
  const epoca = epocaDosDados();
  const falhou = () => {
    falhouEm.set(projectId, Date.now());
    return "falhou" as const;
  };

  const PRAZO = Symbol("prazo");
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<typeof PRAZO>((r) => { relogio = setTimeout(() => r(PRAZO), opts?.timeoutMs ?? 3000); });
  const pedido = (async () => {
    try {
      return await supabase
        .from("projects")
        .select("data, updated_at")
        .eq("user_id", userId)
        .eq("id", projectId)
        .limit(1)
        .retry(false);
    } catch (e) {
      return { data: null, error: e };
    }
  })();

  const resposta = await Promise.race([pedido, prazo]);
  if (relogio) clearTimeout(relogio);
  if (resposta === PRAZO) return falhou();

  const { data, error } = resposta as { data: LinhaDaCloud[] | null; error: any };
  if (error) {
    console.error("[sync] pullProjectFromCloud:", error?.message ?? error);
    return falhou();
  }
  try {
    const row = data?.[0];
    if (row) await aplicarLinhaDaCloud(row, epoca);
    // Ainda não está na cloud (nunca foi enviada): não há lá nada mais novo
    else confrontadaEm.set(projectId, Date.now());
    falhouEm.delete(projectId);
    return "ok";
  } catch {
    return falhou();
  }
}

/** Devolve se algum perfil mudou neste aparelho */
async function downloadProfiles(userId: string, epoca: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("profiles")
    .select("data, updated_at")
    .eq("user_id", userId);

  if (error) { await syncErr("downloadProfiles", error); return false; }
  if (!data) return false;

  let mudou = false;
  for (const row of data) {
    try {
      const remote: any = row.data;
      if (!remote?.id) continue;
      const remoteTs = Math.max(ts(remote.updatedAt), ts((row as any).updated_at));

      const locals = await listProfiles();
      if (epoca !== epocaDosDados()) break; // saiu-se da conta entretanto
      const local = locals.find((p) => p.id === remote.id);
      if (local && ts(local.updatedAt) >= remoteTs) continue;

      if (remote.deleted) {
        await deleteProfile(remote.id).catch(() => {});
        mudou = true;
        continue;
      }

      const { deleted, ...state } = remote;
      await upsertProfile(state as Profile, { keepTimestamp: true });
      mudou = true;
    } catch {
      // skip invalid rows
    }
  }
  return mudou;
}

/* ---------- Sync per-item (after save) ---------- */

// Devolve se a folha chegou MESMO à cloud (true) ou não (false: sem rede, erro
// do servidor, sessão morta). Quem não quer saber continua a não esperar por
// nada — nunca lança; o registo rápido usa a resposta para dizer a verdade:
// "Guardado" ou "Guardado neste aparelho. Envia quando houver rede."
export async function syncProjectToCloud(userId: string, project: ProjectState): Promise<boolean> {
  let chegou = false;
  await guard("syncProjectToCloud", async () => {
    // O estado arquivado segue junto — na cloud é um campo do data
    const archivedIds = new Set((await listArchivedProjects()).map((i) => i.id));
    const { error } = await supabase.from("projects").upsert(
      {
        id: project.id,
        user_id: userId,
        data: { ...project, archived: archivedIds.has(project.id) },
        updated_at: project.updatedAt || new Date().toISOString(),
      },
      {}
    );
    if (error) await syncErr("syncProjectToCloud", error);
    else chegou = true;
  });
  return chegou;
}

export async function syncProfileToCloud(userId: string, profile: Profile): Promise<void> {
  await guard("syncProfileToCloud", async () => {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: profile.id,
        user_id: userId,
        data: profile,
        updated_at: profile.updatedAt || new Date().toISOString(),
      },
      {}
    );
    if (error) await syncErr("syncProfileToCloud", error);
  });
}

// Eliminar = LÁPIDE na cloud (não apagar a linha): sem isto, outro aparelho
// que ainda tivesse o projeto voltava a enviá-lo e ele "ressuscitava".
export async function deleteProjectFromCloud(userId: string, projectId: string): Promise<void> {
  await guard("deleteProjectFromCloud", async () => {
    const now = new Date().toISOString();
    const { error } = await supabase.from("projects").upsert(
      { id: projectId, user_id: userId, data: { id: projectId, deleted: true, updatedAt: now }, updated_at: now },
      {}
    );
    if (error) await syncErr("deleteProjectFromCloud", error);
  });
}

// Sem isto, apagar um perfil só o removia localmente e o downloadProfiles
// da sincronização seguinte ressuscitava-o a partir da cloud.
export async function deleteProfileFromCloud(userId: string, profileId: string): Promise<void> {
  await guard("deleteProfileFromCloud", async () => {
    const now = new Date().toISOString();
    const { error } = await supabase.from("profiles").upsert(
      { id: profileId, user_id: userId, data: { id: profileId, deleted: true, updatedAt: now }, updated_at: now },
      {}
    );
    if (error) await syncErr("deleteProfileFromCloud", error);
  });
}

/* ---------- Full sync on login ---------- */

/** Devolve se o download mudou alguma coisa neste aparelho: os ecrãs que já
 *  estavam abertos leram os dados ANTES dele e têm de os voltar a ler. */
export async function fullSync(userId: string): Promise<boolean> {
  let mudou = false;
  const epoca = epocaDosDados();
  await guard("fullSync", async () => {
    await uploadProjects(userId);
    await uploadProfiles(userId);
    // (sem ||: os dois correm sempre; e o que já mudou conta, mesmo que o outro falhe)
    if (epoca !== epocaDosDados()) return; // saiu-se da conta entretanto
    if (await downloadProjects(userId, epoca)) mudou = true;
    if (epoca !== epocaDosDados()) return;
    if (await downloadProfiles(userId, epoca)) mudou = true;
  });
  return mudou;
}
