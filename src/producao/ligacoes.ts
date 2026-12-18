// src/producao/ligacoes.ts
//
// Que folhas do técnico estão ligadas a uma produção, e em que pé. A verdade
// está na base de dados (producao_minhas); aqui fica uma cópia no aparelho, por
// conta, para a folha se abrir logo com o estado certo e também sem rede.
//
// A folha em si (o projeto) não leva nenhuma marca: uma cópia dela, ou uma
// versão antiga da app, não a podem levar atrás nem estragá-la.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { supabase } from "../lib/supabase";
import { getLastUserId } from "../storage/clearLocal";
import { folhaFechada } from "./estados";
import { repoSupabase } from "./repoSupabase";
import type { Ligacao, LigacaoCancelada, Minhas } from "./tipos";

/** Apagadas ao sair da conta (clearLocal.ts) */
export const PREFIXO_LIGACOES = "producao:ligacoes:v1:";
const chave = (uid: string) => PREFIXO_LIGACOES + uid;

/** Não se pergunta à base de dados mais do que uma vez neste intervalo */
const FRESCO_MS = 60_000;

let dono: string | null = null;
let atual: Minhas | null = null;
let lidoEm = 0;
let aPedir: Promise<Minhas | null> | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** A conta com sessão neste aparelho (null = nenhuma) */
export const sessaoDe = async (): Promise<string | null> => {
  try {
    return (await supabase.auth.getSession()).data.session?.user?.id ?? null;
  } catch {
    return null;
  }
};

function trocarDono(uid: string | null) {
  if (dono === uid) return;
  dono = uid;
  atual = null;
  lidoEm = 0;
  aPedir = null;
}

async function por(uid: string, m: Minhas): Promise<void> {
  if (dono !== uid) return; // a conta mudou entretanto
  atual = m;
  avisar();
  await AsyncStorage.setItem(chave(uid), JSON.stringify(m)).catch(() => {});
}

/** A cópia desta conta, da memória ou do armazenamento. */
async function copiaDe(uid: string | null): Promise<Minhas | null> {
  trocarDono(uid);
  if (!uid || atual) return atual;
  try {
    const txt = await AsyncStorage.getItem(chave(uid));
    if (txt && dono === uid && !atual) {
      atual = JSON.parse(txt) as Minhas;
      avisar();
    }
  } catch {
    // cópia estragada: vem outra da base de dados
  }
  return atual;
}

/** O que se sabe sem perguntar a ninguém (null = nada ainda). A conta é a dona
 *  das folhas deste aparelho, e não a da sessão: sem rede e com a sessão fora
 *  de prazo, o Supabase fica ~25 s a tentar renová-la. */
export const lerLigacoes = async (): Promise<Minhas | null> => copiaDe(await getLastUserId());

/** As folhas que a produtora já aprovou: estão fechadas, e nem o editor nem o
 *  registo rápido mexem nelas. Do que este aparelho sabe, sem esperar por rede. */
export async function folhasFechadas(): Promise<Set<string>> {
  const m = await lerLigacoes().catch(() => null);
  return new Set((m?.ligacoes ?? []).filter((l) => folhaFechada(l.estado)).map((l) => l.folhaId));
}

/** Pergunta à base de dados. Sem rede (ou sem a parte da Produção publicada)
 *  fica o que já se sabia: isto nunca pode estragar o resto da app. */
export async function atualizarLigacoes(forcar = false): Promise<Minhas | null> {
  const uid = await sessaoDe();
  // Sem sessão — sem rede e com o token fora de prazo, o Supabase desiste e diz
  // null — fica o que este aparelho sabe. Esquecê-lo abria para edição uma
  // folha que a produtora já aprovou.
  if (!uid) return lerLigacoes();
  trocarDono(uid);
  if (aPedir) return aPedir;
  if (!forcar && atual && Date.now() - lidoEm < FRESCO_MS) return atual;
  const pedido = (async () => {
    try {
      const m = await repoSupabase.minhas();
      lidoEm = Date.now();
      await por(uid, m);
    } catch {
      lidoEm = Date.now() - FRESCO_MS / 2; // tenta outra vez, mas não já
      if (dono === uid) await copiaDe(uid);
    }
    return dono === uid ? atual : null;
  })();
  aPedir = pedido;
  try {
    return await pedido;
  } finally {
    if (aPedir === pedido) aPedir = null;
  }
}

/** Depois de aceitar, enviar ou gravar um recibo: a resposta já traz a ligação nova. */
export async function guardarLigacao(l: Ligacao): Promise<void> {
  const uid = await sessaoDe();
  if (!uid) return;
  const antes = (await copiaDe(uid)) ?? { ligacoes: [], canceladas: [] };
  await por(uid, {
    ligacoes: [l, ...antes.ligacoes.filter((x) => x.lugarId !== l.lugarId)],
    canceladas: antes.canceladas.filter((x) => x.folhaId !== l.folhaId),
  });
}

/** Desistiu de um lugar: deixa de estar ligada. */
export async function tirarLigacao(lugarId: string): Promise<void> {
  const uid = await sessaoDe();
  const antes = await copiaDe(uid);
  if (uid && antes) await por(uid, { ...antes, ligacoes: antes.ligacoes.filter((x) => x.lugarId !== lugarId) });
}

/** As ligações desta conta, sempre as mais recentes que se conhecem. */
export function useLigacoes(): { minhas: Minhas | null; atualizar: (forcar?: boolean) => Promise<Minhas | null> } {
  const [minhas, setMinhas] = useState<Minhas | null>(atual);
  useEffect(() => {
    const f = () => setMinhas(atual);
    ouvintes.add(f);
    f();
    return () => void ouvintes.delete(f);
  }, []);
  const atualizar = useCallback(async (forcar = false) => {
    setMinhas(await lerLigacoes());
    const m = await atualizarLigacoes(forcar);
    setMinhas(m);
    return m;
  }, []);
  return { minhas, atualizar };
}

export const ligacaoDaFolha = (m: Minhas | null | undefined, folhaId: string | undefined): Ligacao | undefined =>
  folhaId ? m?.ligacoes.find((l) => l.folhaId === folhaId) : undefined;

/** Durante quanto tempo a folha diz que o convite dela foi cancelado */
const AVISO_CANCELADA_MS = 30 * 24 * 3600_000;

export const canceladaDaFolha = (m: Minhas | null | undefined, folhaId: string | undefined, agora = Date.now()): LigacaoCancelada | undefined =>
  folhaId ? m?.canceladas.find((l) => l.folhaId === folhaId && agora - Date.parse(l.em) < AVISO_CANCELADA_MS) : undefined;
