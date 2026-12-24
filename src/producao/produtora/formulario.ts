// src/producao/produtora/formulario.ts
//
// O que a produtora escreve ao criar ou editar uma produção, e como se lê: os
// campos são texto enquanto se escrevem, e só no fim passam a datas, horas e
// euros. Sem ecrã, para se poder testar.
import { dataValida } from "../datas";
import { nifErrado } from "../ficha";
import { chaveNome, MAX_LUGARES } from "../procurar";
import { erroRegras } from "../regras";
import type { DadosProducao, NovaProducao } from "../repo";
import type { Logos, Producao, RegrasHoras } from "../tipos";
import { ERRO_EUROS, lerEuros, lerHoras } from "./valores";

// ─── Dados e acordo ───────────────────────────────────────────────────────────

export type FormDados = {
  nome: string;
  produtora: string;
  nif: string;
  inicio: string;
  fim: string;
  agencia: string;
  cliente: string;
  logos: Logos;
  heA: string;
  heB: string;
  descanso: string;
};

const horas = (n: number) => String(n).replace(".", ",");
const doAcordo = (r: RegrasHoras) => ({ heA: horas(r.heA), heB: horas(r.heB), descanso: horas(r.descanso) });

/** O acordo nasce em branco: as horas são as que se combinaram, e um número já
 *  posto passava por combinado sem ninguém o ter lido. */
export const formVazio = (): FormDados => ({
  nome: "", produtora: "", nif: "", inicio: "", fim: "", agencia: "", cliente: "", logos: {}, heA: "", heB: "", descanso: "",
});

/** O que vem da ficha da produtora, sem passar por cima do que já se escreveu.
 *  É uma cópia: mudar a ficha depois não muda esta produção. */
export function comAFicha(f: FormDados, x: { nome: string; nif: string; logo?: string | null }): FormDados {
  return {
    ...f,
    ...(f.produtora || f.nif ? {} : { produtora: x.nome, nif: x.nif }),
    ...(f.logos.produtora || !x.logo ? {} : { logos: { ...f.logos, produtora: x.logo } }),
  };
}

/** O que esta produção trouxe e a ficha ainda não tinha (o NIF, o logótipo):
 *  guarda-se, para não o pedir outra vez. Só se for a mesma produtora. */
export function faltavaNaFicha(x: { nome: string; nif: string; logo?: string | null }, d: Pick<DadosProducao, "produtora" | "nif" | "logos">): { nif?: string; logo?: string } | null {
  if (chaveNome(x.nome) !== chaveNome(d.produtora)) return null;
  const falta = { ...(!x.nif && d.nif ? { nif: d.nif } : {}), ...(!x.logo && d.logos?.produtora ? { logo: d.logos.produtora } : {}) };
  return Object.keys(falta).length ? falta : null;
}

/** O nome e o NIF da produtora, prontos a gravar. O NIF pode ficar para depois. */
export function lerFicha(f: { nome: string; nif: string }): { dados: { nome: string; nif: string } | null; erros: { nome?: string; nif?: string } } {
  const erros = {
    ...(f.nome.trim() ? {} : { nome: "Escreve o nome da produtora." }),
    ...(nifErrado(f.nif) ? { nif: ERRO_NIF } : {}),
  };
  return { erros, dados: Object.keys(erros).length ? null : { nome: f.nome.trim(), nif: f.nif.trim() } };
}

/** O que vem da última produção, sem passar por cima do que já se escreveu. */
export function comAUltima(f: FormDados, u: { produtora: string; nif: string; regras?: RegrasHoras }): FormDados {
  return {
    ...f,
    ...(f.produtora || f.nif ? {} : { produtora: u.produtora, nif: u.nif }),
    ...(f.heA || f.heB || f.descanso || !u.regras ? {} : doAcordo(u.regras)),
  };
}

export const formDe = (p: Producao): FormDados => ({
  nome: p.nome, produtora: p.produtora, nif: p.nif, inicio: p.inicio, fim: p.fim,
  agencia: p.agencia ?? "", cliente: p.cliente ?? "", logos: p.logos ?? {}, ...doAcordo(p.regras),
});

export type ErrosDados = Partial<Record<"nome" | "produtora" | "nif" | "inicio" | "fim" | "heA" | "heB" | "descanso", string>>;

const ERRO_NIF = "Este NIF está errado: o último algarismo não bate certo com os outros. Se for de outro país, escreve também a sigla (por exemplo, ES).";
const ERRO_ACORDO = {
  heA: "Escreve um número inteiro entre 2 e 24.",
  heB: "Escreve um número inteiro, maior do que o da hora extra A e até 25.",
  descanso: "Escreve as horas, entre 0 e 24.",
} as const;

/** Os dados prontos a gravar (null se houver erros) e o que está mal em cada
 *  campo. `nifGravado` = o que a produção já tinha: esse nunca impede de mudar
 *  o resto. */
export function lerDados(f: FormDados, nifGravado?: string): { dados: DadosProducao | null; erros: ErrosDados } {
  const erros: ErrosDados = {};
  if (!f.nome.trim()) erros.nome = "Escreve o nome do filme ou do anúncio.";
  if (!f.produtora.trim()) erros.produtora = "Escreve o nome da produtora.";
  if (nifErrado(f.nif) && f.nif !== nifGravado) erros.nif = ERRO_NIF;
  if (!dataValida(f.inicio)) erros.inicio = "Escolhe o primeiro dia.";
  if (!dataValida(f.fim)) erros.fim = "Escolhe o último dia.";
  else if (!erros.inicio && f.fim < f.inicio) erros.fim = "O último dia não pode ser antes do primeiro.";
  const regras = { heA: lerHoras(f.heA), heB: lerHoras(f.heB), descanso: lerHoras(f.descanso) };
  const mal = erroRegras(regras);
  if (mal) erros[mal] = ERRO_ACORDO[mal];
  for (const k of ["heA", "heB", "descanso"] as const) if (!f[k].trim()) erros[k] = ERRO_ACORDO[k];
  if (Object.keys(erros).length) return { dados: null, erros };
  return {
    erros,
    dados: {
      nome: f.nome.trim(), produtora: f.produtora.trim(), nif: f.nif.trim(), inicio: f.inicio, fim: f.fim,
      agencia: f.agencia.trim(), cliente: f.cliente.trim(), logos: f.logos, regras,
    },
  };
}

/** Só os campos que mudaram: com folhas enviadas, a base de dados recusa que se
 *  mexa no nome, na produtora, no NIF e no acordo. */
export function oQueSeMudou(p: Producao, d: DadosProducao): Partial<DadosProducao> {
  const antes = lerDados(formDe(p), p.nif).dados ?? ({} as Partial<DadosProducao>);
  const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const logosPorOrdem = (l: Logos | undefined) => [l?.produtora, l?.agencia, l?.cliente];
  return Object.fromEntries(
    (Object.keys(d) as (keyof DadosProducao)[])
      .filter((k) => (k === "logos" ? !igual(logosPorOrdem(p.logos), logosPorOrdem(d.logos)) : !igual(antes[k], d[k])))
      .map((k) => [k, d[k]])
  );
}

// ─── Lugares ──────────────────────────────────────────────────────────────────

export type LugarForm = { nome: string; funcao: string };
export const lugarVazio = (): LugarForm => ({ nome: "", funcao: "" });
const estaVazio = (l: LugarForm) => !l.nome.trim() && !l.funcao.trim();

/** Mais ou menos lugares. A menos, sai primeiro um que ainda esteja por preencher. */
export function comLugares(lugares: LugarForm[], n: number): LugarForm[] {
  const out = [...lugares];
  while (out.length < n && out.length < MAX_LUGARES) out.push(lugarVazio());
  while (out.length > n) {
    const vazio = out.map(estaVazio).lastIndexOf(true);
    out.splice(vazio < 0 ? out.length - 1 : vazio, 1);
  }
  return out;
}

/** Põe uma pessoa no primeiro lugar por preencher, ou num lugar novo. */
export function comPessoa(lugares: LugarForm[], quem: LugarForm): LugarForm[] {
  const i = lugares.findIndex(estaVazio);
  if (i >= 0) return lugares.map((l, j) => (j === i ? quem : l));
  return lugares.length < MAX_LUGARES ? [...lugares, quem] : lugares;
}

// ─── Departamentos ────────────────────────────────────────────────────────────

export type DepForm = { chave: number; nome: string; orcamento: string; lugares: LugarForm[] };
export type ErrosDep = { nome?: string; orcamento?: string };

/** O que está mal num departamento. `outros` = os nomes que já lá estão. */
export function errosDoDepartamento(d: Pick<DepForm, "nome" | "orcamento">, outros: string[]): ErrosDep {
  const erros: ErrosDep = {};
  if (!d.nome.trim()) erros.nome = "Escreve o nome do departamento.";
  else if (outros.some((o) => chaveNome(o) === chaveNome(d.nome))) erros.nome = "Já há um departamento com este nome. Junta os lugares num só.";
  if (Number.isNaN(lerEuros(d.orcamento))) erros.orcamento = ERRO_EUROS;
  return erros;
}

/** Os departamentos prontos a criar (null se houver erros), e os erros de cada um. */
export function lerDepartamentos(deps: DepForm[]): { departamentos: NovaProducao["departamentos"] | null; erros: Record<number, ErrosDep> } {
  // Um nome repetido assinala-se no segundo, que é o que se acabou de escrever
  const erros = Object.fromEntries(deps.map((d, i) => [d.chave, errosDoDepartamento(d, deps.slice(0, i).map((x) => x.nome))]));
  if (Object.values(erros).some((e) => Object.keys(e).length)) return { departamentos: null, erros };
  return { erros, departamentos: deps.map((d) => ({ nome: d.nome.trim(), orcamento: lerEuros(d.orcamento), lugares: d.lugares })) };
}

