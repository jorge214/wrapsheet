// src/maquete/exemplos.ts
//
// MAQUETE "WrapSheet Produção" — os dados de EXEMPLO. Nomes, produtoras, NIF,
// IBAN e valores são todos inventados (o banco 0000 não existe; 999 999 990 é o
// NIF genérico de "consumidor final"). Vivem em memória (memoria.ts).
//
// As folhas são folhas de publicidade a sério, calculadas pelo motor da app. Os
// totais destas produções foram calculados à mão em exemplos.test.ts.
import type { Dia, Tabela } from "../calc/types";
import { fmtPeriodo } from "../producao/datas";
import { fiscalDaFicha, folhaParaEnvio, mesDaProducao } from "../producao/folhaEnvio";
import { totaisDoEnvio } from "../producao/frente";
import { REGRAS_PADRAO } from "../producao/regras";
import type { Despesa, Documento, Envio, FichaFaturacao, Lugar, Producao, Recibo, RegrasHoras } from "../producao/tipos";
import { novoDia } from "../storage/novoDia";
import type { Profile } from "../storage/profile";
import type { ProjectState } from "../storage/projects";

/** Um lugar como a base de dados o guarda: todos os envios, e a folha da Ana
 *  quando o lugar é dela. */
export type LugarMem = Omit<Lugar, "envio" | "versoes"> & {
  envios: Envio[];
  /** O id da folha da Ana (só nos lugares que ela aceitou) */
  folhaId?: string;
  /** As despesas que ela tem gravadas agora */
  despesas?: Despesa[];
};
export type DepartamentoMem = { id: string; nome: string; orcamento?: number | null; lugares: LugarMem[] };
export type ProducaoMem = Omit<Producao, "departamentos"> & { departamentos: DepartamentoMem[] };

// ─── Pessoas ──────────────────────────────────────────────────────────────────

type Pessoa = { nome: string; funcao: string; email: string; telefone: string; nif: string; iban: string; morada: string };

/** IBAN de um banco que não existe (0000), com os algarismos de controlo certos. */
function ibanExemplo(n: number): string {
  const conta = "00000000" + String(n).padStart(11, "0");
  let resto = 0;
  for (const c of conta + "00") resto = (resto * 10 + Number(c)) % 97;
  return `PT50${conta}${String(98 - resto).padStart(2, "0")}`;
}

function pessoa(n: number, nome: string, funcao: string, nif = `2000000${String(n).padStart(2, "0")}`): Pessoa {
  const email = nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, ".");
  return { nome, funcao, email: `${email}@exemplo.pt`, telefone: `910 000 0${String(n).padStart(2, "0")}`, nif, iban: ibanExemplo(n), morada: `Rua do Exemplo, ${n}, 1000-001 Lisboa` };
}

export const PESSOAS = {
  ana: pessoa(1, "Ana Ribeiro", "1.ª Assistente de Câmara", "999999990"),
  miguel: pessoa(2, "Miguel Faria", "Operador de Câmara"),
  rita: pessoa(3, "Rita Lopes", "Eletricista"),
  joao: pessoa(4, "João Pires", "Maquinista"),
  sofia: pessoa(5, "Sofia Matos", "Diretora de Arte"),
  tiago: pessoa(6, "Tiago Nunes", "Aderecista"),
  ines: pessoa(7, "Inês Carvalho", "Assistente de Arte"),
  pedro: pessoa(8, "Pedro Alves", "Operador de Som"),
  marta: pessoa(9, "Marta Sousa", "Perchista"),
} as const;

const ficha = (p: Pessoa, f: Partial<FichaFaturacao> = {}): FichaFaturacao => ({
  nomeFiscal: p.nome, nif: p.nif, morada: p.morada, iban: p.iban,
  isento53: false, dispensaRetencao: false, taxaRetencao: 23, taxaIva: 23, ...f,
});

// ─── Folhas ───────────────────────────────────────────────────────────────────

type DiaSpec = { data: string; inicio: string; fim: string; descricao?: string; meio?: boolean; ref?: number; viat?: number; mat?: number; tel?: number };

export function diaExemplo(s: DiaSpec): Dia {
  return {
    ...novoDia(s.data, { descricao: s.descricao ?? "Filmagem", inicio: s.inicio, fim: s.fim }),
    meioDia: !!s.meio,
    ajRefeicao: s.ref ?? 0,
    ajViatura: s.viat ?? 0,
    ajMaterial: s.mat ?? 0,
    ajTelefone: s.tel ?? 0,
  };
}

/** Dia base de 11 h, HE A da 12.ª hora, HE B da 19.ª, recuperação abaixo de 10 h
 *  de descanso, ×1,5 / ×2 / ×3. */
export const tabelaExemplo = (salarioDia: number, ajudas: Partial<Tabela["ajudas"]> = {}): Tabela => ({
  salarioDia,
  H_dia: 11,
  limiar_A: 11,
  limiar_B: 18,
  limiar_HR: 10,
  descanso_min: 10,
  multHEA: 1.5,
  multHEB: 2,
  multHR: 3,
  ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0, ...ajudas },
});

/** As ajudas combinadas por dia, para as taxas da folha dizerem o mesmo que os
 *  dias. Não mexe nas contas: cada dia já leva o seu valor, mesmo quando é 0. O
 *  material e o telefone são despesas de um dia só, não uma taxa. */
const ajudasDosDias = (dias: Dia[]) => ({
  refeicao: Math.max(0, ...dias.map((d) => d.ajRefeicao ?? 0)),
  viatura: Math.max(0, ...dias.map((d) => d.ajViatura ?? 0)),
});

type DadosProd = Pick<Producao, "nome" | "produtora" | "nif" | "inicio" | "fim">;

/** Uma folha da app (um projeto), como o técnico a tem na conta dele. */
export function folhaExemplo(id: string, prod: DadosProd, departamento: string, p: Pessoa, dias: Dia[], salarioDia: number, f: FichaFaturacao, profileId?: string): ProjectState {
  return {
    id,
    profileId,
    perfil: { nome: p.nome, email: p.email, telefone: p.telefone, departamento, funcao: p.funcao, nif: p.nif, iban: p.iban },
    projeto: { titulo: "", filme: prod.nome, produtora: prod.produtora, nifProdutora: prod.nif, semana: fmtPeriodo(prod.inicio, prod.fim), ...mesDaProducao(prod.inicio) },
    tabela: tabelaExemplo(salarioDia, ajudasDosDias(dias)) as ProjectState["tabela"],
    fiscal: fiscalDaFicha(f),
    dias: dias as ProjectState["dias"],
    notas: "",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

let nDoc = 0;
const doc = (nome: string, mime = "image/jpeg"): Documento => {
  nDoc++;
  return { id: `doc-exemplo-${nDoc}`, nome, mime, caminho: `exemplo/${nDoc}-${nome}` };
};

type EnvioSpec = { pessoa: Pessoa; dias: Dia[]; salario: number; em: string; ficha?: Partial<FichaFaturacao>; despesas?: Despesa[]; mensagem?: string };

function envio(prod: DadosProd & { regras: RegrasHoras }, departamento: string, versao: number, s: EnvioSpec): Envio {
  const f = ficha(s.pessoa, s.ficha);
  const folha = folhaParaEnvio(folhaExemplo("x", prod, departamento, s.pessoa, s.dias, s.salario, f), prod, f, { departamento, idioma: "pt", regiao: "pt", moeda: "EUR" });
  const e: Envio = { versao, enviadoEm: s.em, folha, ficha: f, despesas: s.despesas ?? [], totais: {}, regras: prod.regras, mensagem: s.mensagem };
  return { ...e, totais: totaisDoEnvio(e) };
}

// ─── Os perfis da Ana ─────────────────────────────────────────────────────────

const perfilAna = (id: string, funcao: string, salarioDia: number): Profile => ({
  id,
  nome: PESSOAS.ana.nome,
  email: PESSOAS.ana.email,
  telefone: PESSOAS.ana.telefone,
  departamento: "",
  funcao,
  nif: PESSOAS.ana.nif,
  iban: PESSOAS.ana.iban,
  fixas: { salarioDia },
  faturacao: { nomeFiscal: PESSOAS.ana.nome, morada: PESSOAS.ana.morada, isento53: false, dispensaRetencao: false, taxaRetencao: 23 },
});

/** A mesma pessoa, duas funções, duas tabelas. */
export const perfisExemplo = (): Profile[] => [
  perfilAna("ana-assistente", PESSOAS.ana.funcao, 300),
  perfilAna("ana-steadicam", "Operadora de Steadicam", 380),
];

/** O código do lugar que a visita do técnico usa (Ana, Doce Lua). */
export const CODIGO_DEMO = "KQZTMA";
export const FOLHA_DEMO_FATURAR = "ana-banco-horizonte";

// ─── As produções ─────────────────────────────────────────────────────────────

/** Um logótipo inventado (SVG num data URI), só para se ver onde ficam. */
function logoExemplo(letras: string, nome: string, cor: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96" viewBox="0 0 240 96">` +
    `<circle cx="48" cy="48" r="34" fill="${cor}"/>` +
    `<text x="48" y="59" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${letras}</text>` +
    `<text x="94" y="57" font-family="Arial, sans-serif" font-size="25" font-weight="700" fill="${cor}">${nome}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const MARE_ALTA = { produtora: "Maré Alta Filmes", nif: "500 000 000" };
const LOGO_MARE_ALTA = logoExemplo("MA", "Maré Alta", "#1f3a5f");
/** A ficha da produtora da maquete */
export const empresaExemplo = () => ({ nome: MARE_ALTA.produtora, nif: MARE_ALTA.nif, logo: LOGO_MARE_ALTA as string | null });

const convidado = (id: string, codigo: string, p?: Pessoa, funcao?: string): LugarMem => ({
  id, codigo, estado: "convidado", nome: p?.nome ?? null, funcao: p?.funcao ?? funcao ?? null, envios: [],
});

const comFolha = (id: string, codigo: string, estado: Lugar["estado"], envios: Envio[], o: Partial<LugarMem> = {}): LugarMem => {
  const ultimo = envios[envios.length - 1];
  const { nome, funcao } = ultimo.folha.perfil;
  const aprovada = estado === "aprovada" || estado === "paga";
  return {
    id, codigo, estado, nome, funcao, aceiteEm: envios[0].enviadoEm, envios,
    aprovadaVersao: aprovada ? ultimo.versao : null, aprovadaEm: aprovada ? ultimo.enviadoEm : null, ...o,
  };
};

const recibo = (numero: string, versao: number, v: { base: number; iva: number; retencao: number }, em: string): Recibo => ({
  versao, numero, ...v, total: Math.round((v.base + v.iva - v.retencao) * 100) / 100, enviadoEm: em, documento: doc(`recibo-${numero.replace(/\W+/g, "-")}.pdf`, "application/pdf"),
});

/** A Doce Lua: estados todos misturados. */
function doceLua(): ProducaoMem {
  const P = { nome: "Doce Lua — Natal", ...MARE_ALTA, inicio: "2026-11-23", fim: "2026-11-27", regras: REGRAS_PADRAO };
  // Miguel: na v2 a saída de dia 26 passou das 18:00 para as 21:00
  const miguel = (versao: number, fim26: string, em: string, mensagem?: string) =>
    envio(P, "Imagem", versao, {
      pessoa: PESSOAS.miguel, salario: 320, em, mensagem,
      dias: [
        diaExemplo({ data: "2026-11-23", inicio: "08:00", fim: "20:00", ref: 15, viat: 25 }), // 12 h → 1 h de HE A
        diaExemplo({ data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
        diaExemplo({ data: "2026-11-25", inicio: "08:00", fim: "19:00", ref: 15, viat: 25 }),
        diaExemplo({ data: "2026-11-26", inicio: "08:00", fim: fim26, ref: 15 }),
      ],
    });
  // Rita: 23 acaba às 21:00 e 24 começa às 06:00 → 9 h de descanso → 1 h de HR
  const rita = envio(P, "Imagem", 1, {
    pessoa: PESSOAS.rita, salario: 230, em: "2026-11-25T22:40",
    dias: [
      diaExemplo({ data: "2026-11-23", inicio: "07:00", fim: "21:00", ref: 15, tel: 10 }), // 14 h → 3 h de HE A
      diaExemplo({ data: "2026-11-24", inicio: "06:00", fim: "17:00", ref: 15 }),
      diaExemplo({ data: "2026-11-25", inicio: "08:00", fim: "18:00", ref: 15 }),
    ],
  });
  // João: 23 das 08:00 às 03:00 (19 h → 7 h de HE A + 1 h de HE B); 24 começa
  // às 12:00 → 9 h de descanso → 1 h de HR
  const joao = envio(P, "Imagem", 1, {
    pessoa: PESSOAS.joao, salario: 250, em: "2026-11-25T23:10",
    dias: [
      diaExemplo({ data: "2026-11-23", inicio: "08:00", fim: "03:00", ref: 15, viat: 25 }),
      diaExemplo({ data: "2026-11-24", inicio: "12:00", fim: "22:00", ref: 15, viat: 25 }),
      diaExemplo({ data: "2026-11-25", inicio: "10:00", fim: "20:00", ref: 15, mat: 40 }),
    ],
  });
  // Sofia: cinco dias, um com 1 h de HE A, e uma fatura em nome da produtora
  const sofia = envio(P, "Arte", 1, {
    pessoa: PESSOAS.sofia, salario: 350, em: "2026-11-27T20:30",
    dias: [
      diaExemplo({ data: "2026-11-23", inicio: "09:00", fim: "19:00", ref: 15, viat: 25, mat: 60, descricao: "Preparação" }),
      diaExemplo({ data: "2026-11-24", inicio: "09:00", fim: "19:00", ref: 15, viat: 25 }),
      diaExemplo({ data: "2026-11-25", inicio: "09:00", fim: "21:00", ref: 15 }),
      diaExemplo({ data: "2026-11-26", inicio: "09:00", fim: "19:00", ref: 15 }),
      diaExemplo({ data: "2026-11-27", inicio: "09:00", fim: "19:00", ref: 15, tel: 15 }),
    ],
    despesas: [{ id: "dl-d1", tipo: "reembolso", descricao: "Tecidos para o cenário", data: "2026-11-23", valor: 84.5, documento: doc("fatura-tecidos.jpg") }],
  });
  // Tiago: falta a refeição de dia 25 (é por isso que a folha foi devolvida)
  const tiago = envio(P, "Arte", 1, {
    pessoa: PESSOAS.tiago, salario: 220, em: "2026-11-26T19:50",
    dias: [
      diaExemplo({ data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
      diaExemplo({ data: "2026-11-25", inicio: "08:00", fim: "20:30" }), // 12,5 h → 1,5 h de HE A
      diaExemplo({ data: "2026-11-26", inicio: "08:00", fim: "18:00", ref: 15 }),
    ],
  });
  // Pedro: isento de IVA; dia 25 é meio dia
  const pedro = envio(P, "Som", 1, {
    pessoa: PESSOAS.pedro, salario: 280, em: "2026-11-25T21:20", ficha: { isento53: true },
    dias: [
      diaExemplo({ data: "2026-11-23", inicio: "08:00", fim: "19:00", ref: 15, mat: 20 }),
      diaExemplo({ data: "2026-11-24", inicio: "08:00", fim: "20:00", ref: 15, tel: 10 }), // 1 h de HE A
      diaExemplo({ data: "2026-11-25", inicio: "08:00", fim: "13:00", meio: true }),
    ],
  });
  return {
    id: "doce-lua", ...P, agencia: "Agência Bússola", cliente: "Doce Lua", criadaEm: "2026-11-16T10:00",
    logos: { produtora: LOGO_MARE_ALTA, agencia: logoExemplo("B", "Bússola", "#b4541a"), cliente: logoExemplo("DL", "Doce Lua", "#6b2d5c") },
    departamentos: [
      {
        id: "dl-imagem", nome: "Imagem", orcamento: 3500,
        lugares: [
          convidado("dl-img-1", CODIGO_DEMO, PESSOAS.ana),
          comFolha("dl-img-2", "PXHRWB", "enviada", [miguel(1, "18:00", "2026-11-26T20:15"), miguel(2, "21:00", "2026-11-27T21:05", "Corrigi a saída de dia 26: acabámos às 21:00.")]),
          comFolha("dl-img-3", "TMBENC", "aprovada", [rita], { aprovadaEm: "2026-11-27T10:15" }),
          comFolha("dl-img-4", "WDFNGQ", "aprovada", [joao], { aprovadaEm: "2026-11-27T10:20" }),
        ],
      },
      {
        id: "dl-arte", nome: "Arte", orcamento: 3200,
        lugares: [
          comFolha("dl-arte-1", "HRZCJA", "aprovada", [sofia], { aprovadaEm: "2026-11-28T09:40" }),
          comFolha("dl-arte-2", "MVKSTB", "devolvida", [tiago], { nota: "Falta a refeição de dia 25." }),
          { ...convidado("dl-arte-3", "YGAPXD", PESSOAS.ines), estado: "aceite", aceiteEm: "2026-11-20T15:00" },
        ],
      },
      {
        id: "dl-som", nome: "Som", orcamento: null,
        lugares: [comFolha("dl-som-1", "BNTUKE", "enviada", [pedro]), convidado("dl-som-2", "RWEJDH", PESSOAS.marta)],
      },
    ],
  };
}

/** O Banco Horizonte: tudo aprovado, com recibos e pagamentos em vários pontos. */
function bancoHorizonte(): ProducaoMem {
  const P = { nome: "Banco Horizonte — Verão", ...MARE_ALTA, inicio: "2026-07-06", fim: "2026-07-08", regras: REGRAS_PADRAO };
  const dias = (fim: string) => [
    diaExemplo({ data: "2026-07-06", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
    diaExemplo({ data: "2026-07-07", inicio: "08:00", fim, ref: 15, viat: 25 }),
    diaExemplo({ data: "2026-07-08", inicio: "08:00", fim: "18:00", ref: 15 }),
  ];
  const de = (p: Pessoa, fim: string, salario: number, em: string, o: Partial<EnvioSpec> = {}) => envio(P, "Imagem", 1, { pessoa: p, dias: dias(fim), salario, em, ...o });
  const despesaAna: Despesa = { id: "bh-d1", tipo: "reembolso", descricao: "Estacionamento", data: "2026-07-07", valor: 18, documento: doc("estacionamento.jpg") };
  return {
    id: "banco-horizonte", ...P, agencia: "Agência Papagaio", cliente: "Banco Horizonte", criadaEm: "2026-06-29T09:00", logos: { produtora: LOGO_MARE_ALTA },
    departamentos: [{
      id: "bh-imagem", nome: "Imagem", orcamento: 4000,
      lugares: [
        comFolha("bh-img-1", "JANBHZ", "aprovada", [de(PESSOAS.ana, "18:00", 300, "2026-07-08T21:40", { despesas: [despesaAna] })], {
          aprovadaEm: "2026-07-10T11:08", folhaId: FOLHA_DEMO_FATURAR, despesas: [despesaAna],
        }),
        comFolha("bh-img-2", "XCPDGS", "paga", [de(PESSOAS.miguel, "20:00", 320, "2026-07-08T20:00")], {
          aprovadaEm: "2026-07-10T11:00", pagaEm: "2026-08-05", pagaRef: "Transferência 118",
          recibo: recibo("FR 2026/31", 1, { base: 1098.64, iva: 252.69, retencao: 252.69 }, "2026-07-13T09:30"),
        }),
        // A Rita esqueceu-se da retenção no recibo: a app assinala a diferença
        comFolha("bh-img-3", "FHUMQV", "aprovada", [de(PESSOAS.rita, "19:00", 230, "2026-07-08T21:15")], {
          aprovadaEm: "2026-07-10T11:02", recibo: recibo("FR 2026/7", 1, { base: 785, iva: 180.55, retencao: 0 }, "2026-07-14T18:10"),
        }),
        // O João tem dispensa de retenção e uma despesa que ele próprio fatura
        comFolha("bh-img-4", "QZSKEB", "aprovada", [de(PESSOAS.joao, "18:00", 250, "2026-07-09T10:05", {
          ficha: { dispensaRetencao: true },
          despesas: [{ id: "bh-d2", tipo: "faturada", descricao: "Fitas e cabos", data: "2026-07-06", valor: 36.9, documento: doc("fitas-e-cabos.jpg") }],
        })], { aprovadaEm: "2026-07-10T11:05" }),
      ],
    }],
  };
}

/** A Telecom Atlântico: só convites, e um acordo de horas diferente. */
function telecomAtlantico(): ProducaoMem {
  return {
    id: "telecom-atlantico", nome: "Telecom Atlântico — Fibra", ...MARE_ALTA, inicio: "2026-12-14", fim: "2026-12-16",
    agencia: "Agência Bússola", cliente: "Telecom Atlântico", criadaEm: "2026-12-07T16:00", regras: { heA: 11, heB: 17, descanso: 11 },
    departamentos: [
      {
        id: "ta-imagem", nome: "Imagem", orcamento: null,
        lugares: [convidado("ta-img-1", "EJRWDC", PESSOAS.ana), convidado("ta-img-2", "NBYTGM", undefined, "Operador de Câmara"), convidado("ta-img-3", "SFGVKP")],
      },
      { id: "ta-som", nome: "Som", orcamento: null, lugares: [convidado("ta-som-1", "UKDGXA", PESSOAS.pedro)] },
    ],
  };
}

/** O Café Aurora: paga e fechada, só para consultar. */
function cafeAurora(): ProducaoMem {
  const P = { nome: "Café Aurora — Manhã", ...MARE_ALTA, inicio: "2026-03-10", fim: "2026-03-11", regras: REGRAS_PADRAO };
  const dias = [
    diaExemplo({ data: "2026-03-10", inicio: "08:00", fim: "18:00", ref: 15 }),
    diaExemplo({ data: "2026-03-11", inicio: "08:00", fim: "18:00", ref: 15 }),
  ];
  const de = (dep: string, p: Pessoa, salario: number, f?: Partial<FichaFaturacao>) => envio(P, dep, 1, { pessoa: p, dias, salario, ficha: f, em: "2026-03-11T20:10" });
  const paga = { aprovadaEm: "2026-03-13T10:00", pagaEm: "2026-04-10", pagaRef: "Transferência 64" };
  return {
    id: "cafe-aurora", ...P, agencia: "Agência Papagaio", cliente: "Café Aurora", criadaEm: "2026-03-02T09:00", fechadaEm: "2026-04-30T17:00", logos: { produtora: LOGO_MARE_ALTA },
    departamentos: [
      { id: "ca-imagem", nome: "Imagem", orcamento: 700, lugares: [comFolha("ca-img-1", "VTRYCE", "paga", [de("Imagem", PESSOAS.miguel, 320)], { ...paga, recibo: recibo("FR 2026/9", 1, { base: 670, iva: 154.1, retencao: 154.1 }, "2026-03-16T12:00") })] },
      { id: "ca-som", nome: "Som", orcamento: 600, lugares: [comFolha("ca-som-1", "DPSWNK", "paga", [de("Som", PESSOAS.pedro, 280, { isento53: true })], { ...paga, recibo: recibo("FR 2026/4", 1, { base: 590, iva: 0, retencao: 135.7 }, "2026-03-17T09:00") })] },
    ],
  };
}

/** Cópias novas de cada vez: a maquete pode mexer nelas à vontade. */
export const producoesExemplo = (): ProducaoMem[] => {
  nDoc = 0;
  return [telecomAtlantico(), doceLua(), bancoHorizonte(), cafeAurora()];
};

/** A folha da Ana que já está aprovada (para ver o "pronto a faturar"). */
export function folhasExemplo(producoes: ProducaoMem[]): Record<string, ProjectState> {
  const p = producoes.find((x) => x.id === "banco-horizonte")!;
  const e = p.departamentos[0].lugares[0].envios[0];
  return { [FOLHA_DEMO_FATURAR]: folhaExemplo(FOLHA_DEMO_FATURAR, p, "Imagem", PESSOAS.ana, e.folha.dias, 300, e.ficha as FichaFaturacao, "ana-assistente") };
}
