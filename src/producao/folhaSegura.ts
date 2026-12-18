// src/producao/folhaSegura.ts
//
// A folha que um técnico envia é escrita por OUTRA pessoa e abre-se no browser
// da produtora. A base de dados garante que é um objeto, não o que traz lá
// dentro: alguém que chame a função à mão podia pôr HTML onde devia estar um
// número. Aqui volta a ser só o que uma folha pode ser — números são números,
// horas são horas, imagens são imagens — antes de qualquer conta ou desenho.
import type { Dia, Tabela } from "../calc/types";
import type { CondBox, Envio, FichaFaturacao, FolhaEnviada, Producao, TotaisEnvio } from "./tipos";

type Bruto = Record<string, unknown>;

const obj = (v: unknown): Bruto => (v && typeof v === "object" && !Array.isArray(v) ? (v as Bruto) : {});
const lista = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const texto = (v: unknown, max = 300): string => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, max) : "");
const numero = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) < 1e9 ? n : undefined;
};
const hora = (v: unknown): string => (typeof v === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(v.trim()) ? v.trim() : "");
const padrao = (v: unknown, re: RegExp): string | undefined => (typeof v === "string" && re.test(v) ? v : undefined);

/** Só os campos que existem, e sem `undefined` pelo meio. */
function compacto<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

const NUMEROS_DO_DIA = [
  "salarioDia", "ajRefeicao", "ajViatura", "ajTelefone", "ajMaterial", "ajPerDiem",
  "heaHoras", "hebHoras", "hrHoras", "heaValor", "hebValor", "hrValor", "totalDia",
] as const satisfies readonly (keyof Dia)[];

const NUMEROS_DA_TABELA = [
  "salarioDia", "multHEA", "multHEB", "multHR", "rateHEA", "rateHEB", "rateHR",
  "H_dia", "horasBase", "limiar_A", "limiar_B", "limiar_HR", "descanso_min",
] as const satisfies readonly (keyof Tabela)[];

const numeros = <K extends string>(o: Bruto, campos: readonly K[]) =>
  Object.fromEntries(campos.map((k) => [k, numero(o[k])])) as Record<K, number | undefined>;

function diaSeguro(v: unknown): Dia {
  const d = obj(v);
  return compacto({
    descricao: texto(d.descricao),
    data: padrao(d.data, /^\d{4}-\d{2}-\d{2}$/) ?? "",
    continuo: d.continuo === true,
    cont: d.cont == null ? undefined : texto(d.cont, 10),
    inicio: hora(d.inicio),
    refeicaoTrabalho: hora(d.refeicaoTrabalho) || "00:00",
    jantarTrabalho: hora(d.jantarTrabalho) || "00:00",
    fim: hora(d.fim),
    meioDia: d.meioDia === true,
    tempoTransporteMin: numero(d.tempoTransporteMin) ?? 0,
    diaSemTrabalho: d.diaSemTrabalho === true,
    ...numeros(d, NUMEROS_DO_DIA),
  });
}

/** Uma imagem das condições de trabalho: só um data URI de uma imagem. O HTML
 *  da folha põe-na no `src` tal como vem. */
const imagem = (v: unknown) => padrao(v, /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/);

function caixaSegura(v: unknown): CondBox {
  const c = obj(v);
  return compacto({ titulo: texto(c.titulo), texto: texto(c.texto, 20_000), img: imagem(c.img) });
}

export function folhaSegura(v: unknown): FolhaEnviada {
  const f = obj(v), p = obj(f.perfil), j = obj(f.projeto), t = obj(f.tabela), x = obj(f.fiscal);
  const caixas = lista(f.condBoxes, 60).map(caixaSegura);
  const opcional = (s: unknown, max?: number) => texto(s, max) || undefined;
  return compacto<FolhaEnviada>({
    formato: "publicidade",
    perfil: compacto({
      nome: texto(p.nome), email: texto(p.email), telefone: texto(p.telefone), departamento: texto(p.departamento), funcao: texto(p.funcao),
      empresa: opcional(p.empresa), nif: opcional(p.nif), iban: opcional(p.iban), swift: opcional(p.swift),
    }),
    projeto: compacto({
      titulo: opcional(j.titulo), folhaTitulo: opcional(j.folhaTitulo), filme: texto(j.filme), produtora: texto(j.produtora),
      nifProdutora: opcional(j.nifProdutora), semana: opcional(j.semana),
      mes: numero(j.mes) ?? 1, ano: numero(j.ano) ?? 0, totalDias: numero(j.totalDias),
    }),
    dias: lista(f.dias, 100).map(diaSeguro),
    tabela: compacto({
      ...numeros(t, NUMEROS_DA_TABELA),
      arredondarMeiasHoras: t.arredondarMeiasHoras === true || undefined,
      ajudas: t.ajudas ? (numeros(obj(t.ajudas), ["refeicao", "viatura", "material", "telefone", "perDiem"]) as Tabela["ajudas"]) : undefined,
    }) as Tabela,
    fiscal: { IRS_percent: numero(x.IRS_percent) ?? 0, IVA_percent: numero(x.IVA_percent) ?? 0 },
    notas: opcional(f.notas, 20_000),
    condicoes: opcional(f.condicoes, 50_000),
    condTitulo: opcional(f.condTitulo),
    condBoxes: caixas.length ? caixas : undefined,
    idioma: padrao(f.idioma, /^[a-z]{2}(-[A-Z]{2})?$/),
    regiao: padrao(f.regiao, /^[a-z]{2}$/i),
    moeda: padrao(f.moeda, /^[A-Z]{3}$/),
    semMarca: f.semMarca === true || undefined,
  });
}

const TOTAIS = ["honorarios", "despesas", "base", "iva", "retencao", "liquido", "reembolsos", "transferir", "dias"] as const satisfies readonly (keyof TotaisEnvio)[];

/** O envio inteiro. A ficha, as despesas e as regras são escritas pela própria
 *  base de dados (producao_enviar) e vêm certas; a folha e os totais não. */
export function envioSeguro(e: Envio): Envio {
  return { ...e, folha: folhaSegura(e.folha), totais: compacto(numeros(obj(e.totais), TOTAIS)), ficha: obj(e.ficha) as Partial<FichaFaturacao>, despesas: lista(e.despesas, 200) as Envio["despesas"] };
}

export const producaoSegura = (p: Producao): Producao => ({
  ...p,
  departamentos: p.departamentos.map((d) => ({ ...d, lugares: d.lugares.map((l) => ({ ...l, envio: l.envio ? envioSeguro(l.envio) : l.envio })) })),
});
