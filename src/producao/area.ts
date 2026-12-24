// src/producao/area.ts
//
// Em que lado do site está cada conta: o do técnico (os projetos) ou o da
// produtora (/produtoras). Só interessa na web; na app do iPhone e do Android
// há só o lado do técnico.
//
// Uma conta que nunca abriu a área da produtora não tem nada guardado (null) e
// fica tudo como sempre foi. A escolha fica no aparelho e também na conta
// (user_metadata.area): quem se regista como produtora e confirma o email
// noutro aparelho vai parar ao sítio certo.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { useAuth } from "../auth/AuthContext";
import { supabase } from "../lib/supabase";
import { areaDaConta, type Area, type AreaGuardada } from "./areaRegras";

const CHAVE = "area:v1";

/** undefined = ainda não se leu o aparelho */
let guardada: AreaGuardada | null | undefined;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());
const ouvir = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

async function ler(): Promise<AreaGuardada | null> {
  if (guardada !== undefined) return guardada;
  let lida: AreaGuardada | null = null;
  try {
    lida = JSON.parse((await AsyncStorage.getItem(CHAVE)) ?? "null");
  } catch {
    /* ilegível: vale o que está na conta */
  }
  if (guardada === undefined) {
    guardada = lida;
    avisar();
  }
  return guardada;
}

type Conta = { id: string; user_metadata?: Record<string, unknown> };

export const lerArea = async (conta: Conta): Promise<Area | null> => areaDaConta(await ler(), conta);

/** A conta passou a usar este lado. Só escreve quando muda. */
export async function marcarArea(conta: Conta, area: Area): Promise<void> {
  if ((await lerArea(conta)) === area && guardada?.uid === conta.id) return;
  guardada = { uid: conta.id, area };
  avisar();
  await AsyncStorage.setItem(CHAVE, JSON.stringify(guardada)).catch(() => {});
  if (conta.user_metadata?.area !== area) await supabase.auth.updateUser({ data: { area } }).catch(() => {});
}

/** `area` null = só técnico (ou sem sessão). `pronta` = já se leu o aparelho. */
export function useArea(): { area: Area | null; pronta: boolean } {
  const { user } = useAuth();
  const g = useSyncExternalStore(ouvir, () => guardada, () => undefined);
  const web = Platform.OS === "web";
  useEffect(() => { if (web) void ler(); }, [web]);
  if (!web) return { area: null, pronta: true };
  return { area: user && g !== undefined ? areaDaConta(g, user) : null, pronta: g !== undefined };
}
