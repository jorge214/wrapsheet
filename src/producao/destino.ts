// src/producao/destino.ts
//
// Quem abre um convite (ou o link de um email) sem sessão passa pelo login ou
// pelo registo. Guarda-se para onde ia, para não ter de procurar o link outra
// vez depois de entrar.
import AsyncStorage from "@react-native-async-storage/async-storage";

import { caminhoNovo } from "./areaRegras";

const CHAVE = "destino:v1";
/** Quem cria conta pode ter de ir ao email confirmar, e voltar no dia seguinte */
const VALE_MS = 48 * 3600_000;

/** Só caminhos da própria app, nunca um endereço de fora. */
export const destinoValido = (s: unknown): s is string => typeof s === "string" && /^\/[a-z]/i.test(s) && !s.includes("\\") && s.length < 300;

export async function guardarDestino(href: string): Promise<void> {
  if (!destinoValido(href)) return;
  await AsyncStorage.setItem(CHAVE, JSON.stringify({ href, em: Date.now() })).catch(() => {});
}

/** Lê o destino e esquece-o: serve uma vez. */
export async function usarDestino(): Promise<string | null> {
  try {
    const txt = await AsyncStorage.getItem(CHAVE);
    if (!txt) return null;
    await AsyncStorage.removeItem(CHAVE);
    const { href, em } = JSON.parse(txt);
    return destinoValido(href) && Date.now() - Number(em) < VALE_MS ? caminhoNovo(href) : null;
  } catch {
    return null;
  }
}

export const esquecerDestino = () => AsyncStorage.removeItem(CHAVE).catch(() => {});
