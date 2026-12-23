// Quando é que o SyncProvider sincroniza mesmo.

/** No máximo uma sincronização a cada 30 s (a app vai e volta muitas vezes) */
export const INTERVALO_MS = 30_000;

/**
 * O intervalo só vale enquanto os dados do aparelho são DESTA conta
 * (`donoLocal`, ver storage/clearLocal.ts). Quando entra outra, ou quando não
 * são de ninguém, não há nada para mostrar e o download não pode esperar:
 * terminar sessão apaga os dados e o dono, e quem voltava a entrar em menos de
 * 30 s ficava com a lista vazia até a app sair da frente e voltar.
 */
export function deveSincronizar(p: { uid: string; donoLocal: string | null; agora: number; ultima: number }): boolean {
  if (p.donoLocal !== p.uid) return true;
  return p.agora - p.ultima >= INTERVALO_MS;
}
