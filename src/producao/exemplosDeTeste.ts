// src/producao/exemplosDeTeste.ts
//
// Folhas e produções pequenas para os testes desta pasta (só os testes importam
// isto). As condições são as de referência da app:
//   dia base 11 h · HE A a partir da 12.ª hora · HE B a partir da 19.ª ·
//   recuperação abaixo de 10 h de descanso · ×1,5 / ×2 / ×3 da hora base
//   (salário ÷ 11 h).
import type { Dia, Tabela } from "../calc/types";
import { novoDia } from "../storage/novoDia";
import { totaisDoEnvio } from "./frente";
import { REGRAS_PADRAO } from "./regras";
import type { Departamento, Despesa, Envio, EstadoLugar, FichaFaturacao, FolhaEnviada, Lugar, Producao } from "./tipos";

export const PROD = { nome: "Teste", produtora: "Produtora Teste", nif: "500000000", inicio: "2026-11-23", fim: "2026-11-27" };

export type DiaTeste = { data: string; inicio: string; fim: string; meio?: boolean; ref?: number; viat?: number; perDiem?: number };

export const tabelaTeste = (salarioDia: number, extra: Partial<Tabela> = {}): Tabela => ({
  salarioDia,
  H_dia: 11,
  limiar_A: 11,
  limiar_B: 18,
  limiar_HR: 10,
  descanso_min: 10,
  multHEA: 1.5,
  multHEB: 2,
  multHR: 3,
  ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
  ...extra,
});

export function diaTeste(d: DiaTeste): Dia {
  return {
    ...novoDia(d.data, { descricao: "Filmagem", inicio: d.inicio, fim: d.fim }),
    meioDia: !!d.meio,
    ajRefeicao: d.ref ?? 0,
    ajViatura: d.viat ?? 0,
    ajPerDiem: d.perDiem ?? 0,
  };
}

export function folhaTeste(dias: DiaTeste[], o: { salarioDia: number; irs?: number; iva?: number; nome?: string; funcao?: string; tabela?: Partial<Tabela> }): FolhaEnviada {
  return {
    formato: "publicidade",
    perfil: { nome: o.nome ?? "Ana Ribeiro", email: "ana@exemplo.pt", telefone: "910 000 001", funcao: o.funcao ?? "1.ª Assistente de Câmara", departamento: "Imagem" },
    projeto: { titulo: PROD.nome, filme: PROD.nome, produtora: PROD.produtora, nifProdutora: PROD.nif, mes: 11, ano: 2026 },
    dias: dias.map(diaTeste),
    tabela: tabelaTeste(o.salarioDia, o.tabela),
    fiscal: { IRS_percent: o.irs ?? 23, IVA_percent: o.iva ?? 23 },
  };
}

export const fichaTeste = (f: Partial<FichaFaturacao> = {}): FichaFaturacao => ({
  nomeFiscal: "Ana Maria Ribeiro",
  nif: "123456789",
  morada: "Rua do Exemplo, 1, 1000-001 Lisboa",
  iban: "PT50000201231234567890154",
  isento53: false,
  dispensaRetencao: false,
  taxaRetencao: 23,
  taxaIva: 23,
  ...f,
});

export function envioTeste(folha: FolhaEnviada, ficha: Partial<FichaFaturacao> = {}, despesas: Despesa[] = [], versao = 1): Envio {
  const e: Envio = { versao, enviadoEm: "2026-11-27T21:05", folha, ficha: fichaTeste(ficha), despesas, totais: {}, regras: REGRAS_PADRAO };
  return { ...e, totais: totaisDoEnvio(e) };
}

let n = 0;
export function lugarTeste(estado: EstadoLugar, envio: Envio | null = null, o: Partial<Lugar> = {}): Lugar {
  n++;
  const codigo = ["KQZTMA", "PXHRWB", "TMBENC", "WDFNGQ", "HRZCJA", "MVKSTB", "YGAPXD"][n % 7];
  return {
    id: `l${n}`,
    estado,
    codigo,
    envio,
    versoes: envio ? [{ versao: envio.versao, enviadoEm: envio.enviadoEm }] : [],
    aprovadaVersao: estado === "aprovada" || estado === "paga" ? envio?.versao ?? null : null,
    ...o,
  };
}

export const despesaTeste = (tipo: Despesa["tipo"], valor: number, data = "2026-11-24"): Despesa => ({
  id: `d${tipo}${valor}`,
  tipo,
  descricao: tipo === "faturada" ? "Fita adesiva" : "Combustível",
  data,
  valor,
  documento: { id: "doc", nome: "fatura.jpg", mime: "image/jpeg", caminho: "x/y.jpg" },
});

export function producaoTeste(departamentos: { nome: string; orcamento?: number | null; lugares: Lugar[] }[], extra: Partial<Producao> = {}): Producao {
  return {
    id: "p1",
    ...PROD,
    regras: REGRAS_PADRAO,
    departamentos: departamentos.map((d, i): Departamento => ({ id: `dep${i + 1}`, ...d })),
    ...extra,
  };
}
