// Uma edição de um DIA vinda do editor da folha (ws:edit com k:"dia" e índice)
// ainda é para a linha que a app tem nesse índice?
//
// As edições vêm com o ÍNDICE da linha. Quando a lista de dias muda por fora
// do editor (o registo rápido acrescentou um dia e o persist juntou; o acordar
// trouxe a cópia do outro aparelho; o ecrã recarregou com o editor aberto), a
// app manda as linhas novas (__wsSetRows) — e a primeira coisa que a folha faz
// é tirar o foco à célula em edição, cujo blur manda a edição com o índice
// VELHO. A app já tem a lista nova: o valor ia parar a outra linha (outras
// horas, outra data), gravado e enviado sem ninguém dar por isso.
//
// Por isso a folha manda, com cada edição de um dia, a data que ELA tinha
// nessa linha (`dd`, "DD/MM/AAAA" tal como está no ecrã; na própria data, a de
// antes de a mudar). Só se aplica se a linha `i` da app ainda for desse dia;
// senão deita-se fora (não se tenta adivinhar para onde ia) e a folha recebe
// as linhas de agora outra vez.
//
// `dd` em falta conta como não bater: todas as edições de um dia que o editor
// manda levam-no, e na dúvida é melhor perder uma tecla (a célula volta ao
// valor da app, à vista) do que escrevê-la noutro dia.
import { formatDatePT } from "./buildPdfHtml";
import { parseDataPT } from "./dataPT";

export function edicaoServeALinha(dias: readonly { data?: string }[], i: number, dd: unknown): boolean {
  if (!Number.isInteger(i) || i < 0 || i >= dias.length) return false;
  if (typeof dd !== "string") return false;
  const naFolha = dd.trim();
  const data = String(dias[i]?.data ?? "");
  // A data tal como a folha a desenha (é o que lá está, se ninguém lhe mexeu)…
  if (naFolha === formatDatePT(data)) return true;
  // …ou a mesma data escrita de outra maneira (a que a pessoa escreveu e a
  // app gravou, "1/2/26")
  const iso = parseDataPT(naFolha);
  return !!iso && iso === data;
}
