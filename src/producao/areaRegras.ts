// src/producao/areaRegras.ts — as regras de area.ts, sem o aparelho nem a rede.

export type Area = "tecnico" | "produtora";
export type AreaGuardada = { uid: string; area: Area };

const valida = (a: unknown): Area | null => (a === "tecnico" || a === "produtora" ? a : null);

/** O que está no aparelho é o mais recente, se for desta conta; senão vale o que
 *  a conta traz. null = nunca foi produtora. */
export function areaDaConta(guardada: AreaGuardada | null | undefined, conta: { id: string; user_metadata?: Record<string, unknown> }): Area | null {
  return (guardada?.uid === conta.id ? valida(guardada.area) : null) ?? valida(conta.user_metadata?.area);
}

/** Tudo o que está debaixo de /produtoras (e o endereço antigo). */
export const eDaProdutora = (caminho: string): boolean => /^\/(produtoras|producoes)(\/|$)/.test(caminho);

/** Os ecrãs que são de um técnico. As definições e os links soltos (um convite,
 *  enviar uma folha) não dizem de que lado a pessoa está. */
export const eDoTecnico = (caminho: string): boolean => /^\/(projects|dashboard|profiles?|archived|hoje)(\/|$)/.test(caminho);

/** O endereço antigo da área da produtora, no novo. */
export const caminhoNovo = (caminho: string): string => caminho.replace(/^\/producoes(?=[/?#]|$)/, "/produtoras");
