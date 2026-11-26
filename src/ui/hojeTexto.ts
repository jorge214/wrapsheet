// Textos do registo rápido (/hoje) que o ecrã e o cartão da página inicial
// partilham: datas na língua da app, o nome e o período de uma folha, e o
// estado de uma linha por palavras. Só formatação — as contas (que linha, que
// estado, que passo) são de storage/registoHoje.ts.
import { turnoAberto } from "../calc/engine";
import { isCinema } from "../calc/project";
import { nomeParaMostrar } from "../storage/passosRegras";
import type { ProjectState } from "../storage/projects";
import { formatarDuracao, type ResumoLinha } from "../storage/registoHoje";

type T = (k: string, o?: Record<string, unknown>) => string;

// Ao meio-dia LOCAL: a data ISO sozinha é lida como meia-noite UTC e, a oeste
// de Greenwich, o Intl mostrava a véspera.
const aoMeioDia = (iso: string) => new Date(String(iso).slice(0, 10) + "T12:00:00");
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dois = (n: number) => String(n).padStart(2, "0");

/** "25/11" */
export function diaMes(iso: string): string {
  const [, m, d] = String(iso).slice(0, 10).split("-");
  return d && m ? `${d}/${m}` : String(iso ?? "");
}

/** "25/11/2026" (o formato das datas no resto da app) */
export function diaMesAno(iso: string): string {
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return d && m && a ? `${d}/${m}/${a}` : String(iso ?? "");
}

/**
 * A exportação do PDF recusa um dia com Entrada e sem Saída (o turno aberto
 * do registo rápido): o aviso diz QUAL é o dia e o que falta fazer — "O dia
 * 25/11 tem entrada sem saída. Marca a saída antes de exportar." — em vez do
 * "hora de fim inválida ()" de quem escreveu mal uma hora. `n` é o número da
 * linha (1, 2, …), para uma linha sem data. null se a linha não é um turno
 * aberto (a definição é a do motor).
 */
export function avisoTurnoAbertoNoPdf(d: { data?: string; inicio?: string; fim?: string }, n: number, t: T): string | null {
  if (!turnoAberto(d as Parameters<typeof turnoAberto>[0])) return null;
  return t("hoje_export_sem_saida", {
    data: d.data ? diaMes(d.data) : String(n),
    defaultValue: "O dia {{data}} tem entrada sem saída. Marca a saída antes de exportar.",
  });
}

/** "11/2026" — como a lista de projetos mostra o mês de uma folha */
export function mesAno(mes: number, ano: number): string {
  return `${dois(Number(mes) || 0)}/${ano}`;
}

/** "Quarta-feira, 25 de novembro" na língua da app; sem Intl, "25/11/2026". */
export function dataLonga(iso: string, lang: string): string {
  const d = aoMeioDia(iso);
  if (isNaN(d.getTime())) return String(iso ?? "");
  try {
    return maiuscula(new Intl.DateTimeFormat(lang || "pt", { weekday: "long", day: "numeric", month: "long" }).format(d));
  } catch {
    return diaMesAno(iso);
  }
}

/**
 * A mesma data em DUAS linhas — ["Quarta-feira", "25 de novembro"] — para o
 * cabeçalho do dia: num telemóvel, entre as duas setas, a data inteira não
 * cabe numa linha e partia-se onde calhava ("…25 de / novembro").
 */
export function dataEmDuasLinhas(iso: string, lang: string): [string, string] {
  const d = aoMeioDia(iso);
  if (isNaN(d.getTime())) return [String(iso ?? ""), ""];
  try {
    return [
      maiuscula(new Intl.DateTimeFormat(lang || "pt", { weekday: "long" }).format(d)),
      new Intl.DateTimeFormat(lang || "pt", { day: "numeric", month: "long" }).format(d),
    ];
  } catch {
    return [diaMesAno(iso), ""];
  }
}

/** "Qua, 25 nov" — o título do cartão da página inicial. */
export function dataMedia(iso: string, lang: string): string {
  const d = aoMeioDia(iso);
  if (isNaN(d.getTime())) return String(iso ?? "");
  try {
    return maiuscula(new Intl.DateTimeFormat(lang || "pt", { weekday: "short", day: "numeric", month: "short" }).format(d));
  } catch {
    return diaMes(iso);
  }
}

/** "Qua" — dia da semana abreviado, sem o ponto que algumas línguas põem ("qua."). */
export function diaDaSemanaCurto(iso: string, lang: string): string {
  const d = aoMeioDia(iso);
  if (isNaN(d.getTime())) return "";
  try {
    return maiuscula(new Intl.DateTimeFormat(lang || "pt", { weekday: "short" }).format(d).replace(/\.$/, ""));
  } catch {
    return "";
  }
}

/** O nome que a folha mostra na lista de projetos (título, filme, ou o automático pela data). */
export function nomeDaFolha(p: ProjectState, lang: string, t: T): string {
  return nomeParaMostrar(
    { titulo: p.projeto?.titulo, filme: p.projeto?.filme, formato: isCinema(p) ? "cinema" : "publicidade", inicio: p.dias?.[0]?.data },
    lang,
    (k, o) => String(t(k, o))
  );
}

/**
 * O período da folha: cinema é UMA semana ("16/11 – 22/11", do 1.º ao último
 * dia dela); publicidade é um trabalho arrumado num mês ("11/2026").
 */
export function periodoDaFolha(p: ProjectState): string {
  if (isCinema(p) && p.dias?.length) {
    const primeiro = p.dias[0]?.data;
    const ultimo = p.dias[p.dias.length - 1]?.data;
    if (primeiro && ultimo) return primeiro === ultimo ? diaMes(primeiro) : `${diaMes(primeiro)} – ${diaMes(ultimo)}`;
  }
  return mesAno(p.projeto?.mes, p.projeto?.ano);
}

/**
 * O que um leitor de ecrã diz de um cartão de folha do seletor de /hoje: o
 * formato, o nome, o cliente e o período — e "em curso" SÓ quando há um turno
 * aberto nessa folha. (O cartão guarda sempre o lugar desse texto, invisível,
 * para não mudar de altura; lido tal e qual, todas as folhas eram anunciadas
 * como "em curso".) As partes vazias ficam de fora.
 */
export function rotuloDaFolha(o: { formato: string; nome: string; sub: string; emCurso?: string | null }): string {
  return [o.formato, o.nome, o.sub, o.emCurso]
    .map((x) => String(x ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

/** "08:12 – 19:47", "08:12 – …" (Saída por marcar) ou "—" (sem horas). */
export function horasDaLinha(l: Pick<ResumoLinha, "inicio" | "fim">): string {
  if (!l.inicio && !l.fim) return "—";
  return `${l.inicio || "…"} – ${l.fim || "…"}`;
}

/**
 * O estado de uma linha por palavras: "Por registar", "Em curso desde as
 * 08:12", ou "08:12 – 19:47 · 11h35" (com a nota de que acaba no dia seguinte
 * quando o fim é antes do início).
 */
export function estadoDaLinha(l: ResumoLinha, t: T): string {
  if (l.estado === "em_curso") return t("hoje_em_curso_desde", { hora: l.inicio, defaultValue: "Em curso desde as {{hora}}" });
  if (l.estado === "por_registar" || l.duracaoMin == null) return t("hoje_por_registar", { defaultValue: "Por registar" });
  const base = `${l.inicio} – ${l.fim} · ${formatarDuracao(l.duracaoMin)}`;
  return l.passaMeiaNoite ? `${base} · ${t("hoje_acaba_dia_seguinte", { defaultValue: "acaba no dia seguinte" })}` : base;
}
