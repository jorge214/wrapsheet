// O endereço do registo rápido: /hoje na web, wrapsheet://hoje no telemóvel.
//
// Num sítio só por causa das rotas tipadas (typedRoutes no app.json): a lista
// de rotas válidas vive em .expo/types/router.d.ts, que é GERADO pelo
// `expo start` e não vai para o repositório. Numa máquina onde esse ficheiro
// ainda é o de antes deste ecrã, um router.push("/hoje") escrito à mão dava
// erro de tipos (e o `verify` bloqueava) até alguém arrancar a app. Com o
// texto montado aqui e dito `Href`, os tipos passam nos três casos: ficheiro
// gerado de novo, ficheiro antigo, ou ficheiro nenhum.
import type { Href } from "expo-router";

/**
 * `dia` ("YYYY-MM-DD") abre o ecrã nesse dia (é o que o lembrete manda);
 * `projeto` abre-o já nessa folha. Sem nada: a folha e o dia por omissão.
 */
export function rotaHoje(o: { dia?: string | null; projeto?: string | null } = {}): Href {
  const partes: string[] = [];
  if (o.dia) partes.push(`dia=${encodeURIComponent(o.dia)}`);
  if (o.projeto) partes.push(`projeto=${encodeURIComponent(o.projeto)}`);
  const caminho: string = partes.length ? `/hoje?${partes.join("&")}` : "/hoje";
  return caminho as Href;
}
