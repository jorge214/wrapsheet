// src/producao/localAparelho.ts
//
// O lado do técnico no aparelho a sério: as folhas, os perfis e a sessão de
// sempre (src/storage, src/sync). Aqui não há regras da Produção, só a ponte.
import { router } from "expo-router";

import { getPreset } from "../constants/countryPresets";
import i18n from "../i18n/i18n";
import { supabase } from "../lib/supabase";
import { getSettings } from "../storage/appSettings";
import { getLastUserId } from "../storage/clearLocal";
import { criarPerfilDoConvite } from "../storage/primeiraEntrada";
import { getActiveProfile, getActiveProfileId, getProfileById, listProfiles, upsertProfile, type Profile } from "../storage/profile";
import { createProject, getProject, saveProject } from "../storage/projects";
import { fullSync, pullProjectFromCloud, syncProfileToCloud, syncProjectToCloud } from "../sync/syncService";
import { guardarDestino } from "./destino";
import { folhaDoLugar, semDias } from "./folhaDoLugar";
import { mesDaProducao } from "./folhaEnvio";
import { atualizarLigacoes, guardarLigacao, sessaoDe, tirarLigacao } from "./ligacoes";
import type { LocalTecnico } from "./local";
import { ErroProducao } from "./repo";

const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Quem acaba de entrar com outra conta ainda tem aqui os dados da anterior,
 *  até o SyncProvider os limpar (uns milissegundos depois). */
async function aparelhoPronto(uid: string): Promise<void> {
  for (let i = 0; i < 50 && (await getLastUserId()) !== uid; i++) await espera(100);
}

const ts = (v: unknown) => Date.parse(String(v ?? "")) || 0;

/** A cópia mais recente do perfil, a daqui ou a da nuvem: gravar a ficha por
 *  cima da daqui desfazia o que se mudou noutro aparelho. Sem rede, a daqui. */
async function perfilMaisRecente(uid: string, local: Profile): Promise<Profile> {
  try {
    const r = await Promise.race([
      supabase.from("profiles").select("data, updated_at").eq("user_id", uid).eq("id", local.id).maybeSingle(),
      espera(4000).then(() => null),
    ]);
    const remoto = r?.data?.data as (Profile & { deleted?: boolean }) | undefined;
    if (remoto && !remoto.deleted && ts(remoto.updatedAt ?? r?.data?.updated_at) > ts(local.updatedAt)) return { ...remoto, id: local.id };
  } catch {
    // sem rede
  }
  return local;
}

const perfilDaFolha: LocalTecnico["perfilDaFolha"] = async (p) =>
  (p.profileId ? await getProfileById(p.profileId) : null) ?? (await getActiveProfile());

const gravarFolha: LocalTecnico["gravarFolha"] = async (p) => {
  const gravada = await saveProject(p);
  const uid = await sessaoDe();
  if (uid) void syncProjectToCloud(uid, gravada).catch(() => {});
  return gravada;
};

/** O perfil com que se cria a folha de quem ainda não tinha nenhum. */
async function primeiroPerfil(d: { nome: string; funcao: string; salarioDia?: number }): Promise<string | undefined> {
  const uid = await sessaoDe();
  if (!uid) throw new ErroProducao("sem_sessao");
  const novo = await criarPerfilDoConvite(uid, d);
  if (novo) return novo.id;
  // A conta já tem um perfil que ainda não chegou a este aparelho, ou não há rede
  await fullSync(uid);
  const ativo = await getActiveProfile();
  if (!ativo) throw new ErroProducao("sem_rede");
  return ativo.id;
}

export const localAparelho: LocalTecnico = {
  temSessao: async () => !!(await sessaoDe()),
  entrar: async (destino, como) => {
    await guardarDestino(destino);
    router.push((como === "entrar" ? "/auth/login" : "/auth/register") as any);
  },

  minhas: atualizarLigacoes,
  guardarLigacao,
  tirarLigacao,

  perfis: async () => {
    const uid = await sessaoDe();
    if (uid) await aparelhoPronto(uid);
    const ca = await listProfiles();
    if (ca.length || !uid) return ca;
    // Aparelho novo: os perfis da conta podem ainda estar só na nuvem
    await fullSync(uid);
    return listProfiles();
  },
  perfilAtivoId: async () => (await getActiveProfileId()) || null,
  perfilDaFolha,
  gravarNoPerfil: async (perfilId, campos) => {
    const uid = await sessaoDe();
    const aqui = await getProfileById(perfilId);
    if (!aqui) throw new ErroProducao("nao_encontrada");
    const gravado = await upsertProfile({ ...(uid ? await perfilMaisRecente(uid, aqui) : aqui), ...campos });
    if (uid) void syncProfileToCloud(uid, gravado).catch(() => {});
    return gravado;
  },

  folha: async (id) => {
    const uid = await sessaoDe();
    if (uid) await aparelhoPronto(uid);
    const aqui = await getProject(id);
    if (aqui || !uid) return aqui;
    if ((await pullProjectFromCloud(uid, id, { timeoutMs: 10_000 })) === "falhou") throw new ErroProducao("sem_rede");
    return getProject(id);
  },
  gravarFolha,
  opcoesDaFolha: async (p) => {
    const preset = getPreset((await getSettings()).region);
    const dono = await perfilDaFolha(p);
    return { idioma: i18n.language || "pt", regiao: preset.code, moeda: preset.currency, semMarca: dono?.pdfMarca === false };
  },

  novoIdFolha: () => String(Date.now()),
  criarFolha: async (l, o) => {
    const ja = await getProject(l.folhaId);
    if (ja) return ja;
    const perfilId = o.perfilId ?? (o.novoPerfil ? await primeiroPerfil(o.novoPerfil) : undefined);
    const { inicio } = l.producao;
    await createProject({ id: l.folhaId, perfilId, primeiroDia: inicio, ...mesDaProducao(inicio) });
    const nova = await getProject(l.folhaId);
    if (!nova) throw new ErroProducao("inesperado");
    return gravarFolha(semDias(folhaDoLugar(nova, l)));
  },
};
