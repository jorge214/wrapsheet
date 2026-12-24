// src/producao/estados.ts
//
// O ciclo de uma folha: quem pode fazer o quê, e em que estado. Um sítio só,
// usado pelos ecrãs (para mostrar apenas o que é possível) e pela maquete.
// A valer, quem decide é a base de dados: producao_decidir, em
// supabase/migrations/0011 — um teste confirma que as duas dizem o mesmo.
//
//   convidado → aceite → enviada ⇄ devolvida
//                          ↕
//                       aprovada ⇄ paga
//
// Decisão de 16/12/2026 (pedido do Jorge): é a PRODUTORA que aprova, e só ela
// reabre; pode marcar a folha como paga. Substitui a aprovação a dois das notas
// de 15/12. Para voltar atrás: esta tabela e a da base de dados.
import type { EstadoLugar, Lugar, Producao } from "./tipos";

export type Acao = "aprovar" | "devolver" | "retirar_devolucao" | "reabrir" | "pagar" | "anular_pagamento";

/** De que estado parte e a que estado chega cada decisão da produtora. */
export const DECISOES: Record<Acao, { de: EstadoLugar; para: EstadoLugar }> = {
  aprovar: { de: "enviada", para: "aprovada" },
  devolver: { de: "enviada", para: "devolvida" },
  retirar_devolucao: { de: "devolvida", para: "enviada" },
  reabrir: { de: "aprovada", para: "enviada" },
  pagar: { de: "aprovada", para: "paga" },
  anular_pagamento: { de: "paga", para: "aprovada" },
};

/** Estas precisam que o técnico ainda possa corrigir e enviar outra vez. */
const PRECISA_DO_TECNICO: readonly Acao[] = ["devolver", "reabrir"];

/** As decisões que a produtora pode tomar agora sobre este lugar. */
export function acoesPossiveis(l: Pick<Lugar, "estado" | "conviteFechado">, producaoFechada = false): Acao[] {
  if (producaoFechada) return [];
  return (Object.keys(DECISOES) as Acao[]).filter(
    (a) => DECISOES[a].de === l.estado && !(l.conviteFechado && PRECISA_DO_TECNICO.includes(a))
  );
}

/** O técnico pode mexer na folha e enviar uma versão nova? */
export const tecnicoPodeEnviar = (
  l: { estado: EstadoLugar; conviteFechado?: boolean },
  producaoFechada = false
): boolean => !producaoFechada && !l.conviteFechado && (l.estado === "aceite" || l.estado === "enviada" || l.estado === "devolvida");

/** A folha está fechada para o técnico (aprovada ou paga). */
export const folhaFechada = (estado: EstadoLugar) => estado === "aprovada" || estado === "paga";

/** Há uma folha enviada neste estado? */
export const temFolha = (estado: EstadoLugar) => estado !== "convidado" && estado !== "aceite";

/** Uma folha devolvida está por corrigir: não entra em total nenhum. */
export const foraDoTotal = (estado: EstadoLugar) => estado === "devolvida";

export const ESTADOS: readonly EstadoLugar[] = ["convidado", "aceite", "enviada", "devolvida", "aprovada", "paga"];

/** Rótulo em português simples (área da produtora). */
export const ROTULO_ESTADO: Record<EstadoLugar, string> = {
  convidado: "Convidado",
  aceite: "Aceite",
  enviada: "Enviada",
  devolvida: "Devolvida",
  aprovada: "Aprovada",
  paga: "Paga",
};

/** Só se tira um lugar que ninguém aceitou e que não tem folha. */
export const podeTirarLugar = (l: Pick<Lugar, "estado" | "envio">) => l.estado === "convidado" && !l.envio;

/**
 * A produtora pode apagar esta produção? Sem nenhuma folha, sempre. Com folhas,
 * só depois de fechada e se nenhuma foi aprovada, paga ou tem recibo: esses são
 * a prova do técnico tanto como dela, e aí arquiva-se (decisão de 24/12/2026).
 * A valer decide a base de dados: producao_apagar, na migração 0015.
 */
export function podeApagarProducao(p: Pick<Producao, "fechadaEm" | "departamentos">): boolean {
  const lugares = p.departamentos.flatMap((d) => d.lugares);
  if (lugares.every((l) => !l.envio)) return true;
  return !!p.fechadaEm && lugares.every((l) => !folhaFechada(l.estado) && !l.recibo);
}
