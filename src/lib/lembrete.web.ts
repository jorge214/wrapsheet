// Lembrete diário na WEB: não existe (ver lembrete.ts). Esta versão vazia
// mantém as mesmas exportações para os ecrãs partilhados compilarem, e deixa
// o expo-notifications fora do pacote web — como o pdf.web.ts com o PDF.
import { HORA_POR_OMISSAO } from "./lembreteDatas";

export const LEMBRETE_DISPONIVEL = false;

export type PrefLembrete = { ativo: boolean; hora: string };
export type Permissao = "sim" | "por_pedir" | "bloqueada";

export async function lerLembrete(): Promise<PrefLembrete> {
  return { ativo: false, hora: HORA_POR_OMISSAO };
}
export async function estadoPermissao(): Promise<Permissao> {
  return "bloqueada";
}
export function abrirDefinicoesDoSistema(): void {}
export async function ligarLembrete(_hora?: string): Promise<Permissao> {
  return "bloqueada";
}
export async function desligarLembrete(): Promise<void> {}
export async function mudarHoraLembrete(_hora: string): Promise<void> {}
export async function reagendarLembrete(): Promise<void> {}
export function definirSessao(_temSessao: boolean): void {}
export function notarDiaEditado(_data: unknown): void {}
export function desnotarDiaEditado(_data: unknown): void {}
export async function proximoLembrete(): Promise<Date | null> {
  return null;
}
export async function enviarTeste(): Promise<Permissao> {
  return "bloqueada";
}
export async function deveSugerirLembrete(): Promise<boolean> {
  return false;
}
export async function marcarSugestaoMostrada(): Promise<void> {}
export function eToqueNoLembrete(_r: unknown): boolean {
  return false;
}
export function ouvirToques(_abrir: (dados: unknown) => void): () => void {
  return () => {};
}
