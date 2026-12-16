// src/maquete/dados.ts
//
// MAQUETE "WrapSheet Produção" — dados de EXEMPLO, todos inventados (nomes,
// produtoras, NIF, IBAN). Nada disto toca no armazenamento nem na Supabase:
// vive em memória (ver estado.ts) e desaparece ao recarregar a página.
//
// As folhas são folhas de PUBLICIDADE a sério (o mesmo tipo que a app grava),
// feitas com novoDia() e calculadas pelo calcProject — os números da folha da
// frente saem do motor de verdade, não de contas à parte.
//
// Para a folha da frente somar certo (colunas = Valor bruto) as folhas de
// exemplo NÃO têm per diem nem totais do dia escritos à mão.
import type { Dia, Fiscal, Tabela } from "../calc/types";
import type { PdfPerfil, PdfProjeto } from "../export/buildPdfHtml";
import { novoDia } from "../storage/novoDia";

// ─── Tipos ────────────────────────────────────────────────────────────────────

/** Estados de um lugar. aprovada/devolvida são da Fase 2.
 *  "aprovada" = aprovada PELOS DOIS (técnico e produtora): a folha fechou.
 *  Não há estado "paga": o pagamento é com a contabilidade da produtora, a 30,
 *  60 ou mais dias, e a WrapSheet só regista horas, dias e valores (pai do
 *  Jorge, 15/12/2026). */
export type EstadoLugar = "convidado" | "aceite" | "enviada" | "aprovada" | "devolvida";

export const ESTADOS_FASE2: readonly EstadoLugar[] = ["aprovada", "devolvida"];
export const eFase2 = (e: EstadoLugar) => ESTADOS_FASE2.includes(e);

/** Rótulo em português simples de cada estado. */
export const ROTULO_ESTADO: Record<EstadoLugar, string> = {
  convidado: "Convidado",
  aceite: "Aceite",
  enviada: "Enviada",
  aprovada: "Aprovada",
  devolvida: "Devolvida",
};

/** A folha de um técnico: o mesmo que um projeto de publicidade da app. */
export type FolhaMaquete = {
  formato: "publicidade";
  perfil: PdfPerfil;
  projeto: PdfProjeto;
  dias: Dia[];
  tabela: Tabela;
  fiscal: Fiscal;
  notas?: string;
};

/** Um envio à produção: uma fotografia da folha naquele momento. */
export type Envio = {
  versao: number;          // 1, 2, 3…
  enviadoEm: string;       // "YYYY-MM-DDTHH:MM" (hora local)
  folha: FolhaMaquete;
  /** O que mudou em relação à versão anterior, em palavras simples */
  resumoMudancas?: string;
};

export type Lugar = {
  id: string;
  /** Nome indicativo (a produtora pode deixar vazio) */
  nome?: string;
  funcao?: string;
  /** Código do convite: 6 caracteres de CODIGO_ALFABETO */
  codigo: string;
  estado: EstadoLugar;
  /** Envios por ordem (o último é o que a produtora vê) */
  envios: Envio[];
  /** Nota da produtora quando devolve a folha (Fase 2) */
  notaDevolucao?: string;
  /** O convite foi cancelado (ou a pessoa trocada) DEPOIS de enviar uma folha:
   *  a folha fica na produção, mas o código já não serve para entrar. */
  conviteFechado?: boolean;
  /** As duas aprovações da ÚLTIMA versão enviada ("YYYY-MM-DDTHH:MM"). A folha
   *  só fecha ("aprovada") com as duas, por qualquer ordem. Enviar conta como a
   *  do técnico; uma versão nova anula a da produtora. */
  tecnicoAprovou?: string;
  produtoraAprovou?: string;
  /** Pedido para reabrir uma folha fechada: o outro lado é que aceita. */
  pedidoReabrir?: PedidoReabrir;
  /** O último pedido não foi aceite: quem pediu fica a saber. */
  pedidoRecusado?: { de: Lado; em: string };
};

/** Os dois lados de uma folha. */
export type Lado = "tecnico" | "produtora";
export type PedidoReabrir = { de: Lado; motivo: string; em: string };

/** Em que pé estão as aprovações, numa frase (lado da produtora). "" = nada a dizer. */
export function situacaoAprovacao(l: Lugar): string {
  if (l.estado === "aprovada") {
    if (l.pedidoReabrir) return l.pedidoReabrir.de === "tecnico" ? "O técnico pediu para reabrir" : "Pedido para reabrir: à espera do técnico";
    return "Aprovada pelos dois";
  }
  if (l.estado !== "enviada") return "";
  if (l.tecnicoAprovou && !l.produtoraAprovou) return "Aprovada pelo técnico; falta a produtora";
  if (!l.tecnicoAprovou && l.conviteFechado) return "Reaberta; o convite foi cancelado e o técnico já não pode aprovar";
  if (!l.tecnicoAprovou && l.produtoraAprovou) return "Aprovada pela produtora; falta o técnico";
  return "Reaberta; faltam as duas aprovações";
}

export type Departamento = {
  id: string;
  nome: string;
  lugares: Lugar[];
};

export type Producao = {
  id: string;
  nome: string;            // nome do filme/anúncio
  produtora: string;
  nif: string;
  inicio: string;          // YYYY-MM-DD
  fim: string;             // YYYY-MM-DD
  /** Agência e cliente/produto (opcionais): servem para procurar a produção. */
  agencia?: string;
  cliente?: string;
  /** Até três logótipos (data URI). Sem nenhum = só o nome. */
  logos?: Logos;
  departamentos: Departamento[];
  /** Códigos cancelados: já não abrem nada e nunca voltam a ser usados. */
  codigosAnulados?: string[];
};

/** Os departamentos que se oferecem com um toque (qualquer outro escreve-se). */
export const DEPARTAMENTOS_SUGERIDOS = ["Imagem", "Iluminação", "Maquinaria", "Arte", "Guarda-roupa", "Caracterização", "Som", "Produção"];
/** Quantos lugares se criam de uma vez, no máximo. */
export const MAX_LUGARES = 30;

/** De quem é cada logótipo, pela ordem em que aparecem. */
export type DonoLogo = "produtora" | "agencia" | "cliente";
export type Logos = Partial<Record<DonoLogo, string>>;
export const DONOS_LOGO: readonly { dono: DonoLogo; rotulo: string }[] = [
  { dono: "produtora", rotulo: "Produtora" },
  { dono: "agencia", rotulo: "Agência" },
  { dono: "cliente", rotulo: "Cliente / produto" },
];

/** Os logótipos que a produção tem, por ordem (produtora, agência, cliente). */
export const logosDaProducao = (p: Pick<Producao, "logos">): { dono: DonoLogo; rotulo: string; uri: string }[] =>
  DONOS_LOGO.flatMap(({ dono, rotulo }) => (p.logos?.[dono] ? [{ dono, rotulo, uri: p.logos[dono]! }] : []));

/** Período para filtrar a folha da frente (datas inclusivas). */
export type Periodo = { de: string; ate: string; rotulo: string };

// ─── Convites ─────────────────────────────────────────────────────────────────

/** A–Z e 2–9 sem as letras que se confundem (I, L, O) — 0 e 1 também não. */
export const CODIGO_ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Código novo, diferente dos existentes. */
export function gerarCodigo(existentes: Iterable<string>, aleatorio: () => number = Math.random): string {
  const usados = new Set(existentes);
  for (;;) {
    let c = "";
    for (let i = 0; i < 6; i++) c += CODIGO_ALFABETO[Math.floor(aleatorio() * CODIGO_ALFABETO.length)];
    if (!usados.has(c)) return c;
  }
}

/** Normaliza o que a pessoa escreveu ("k7q 2ma" → "K7Q2MA"). */
export const normalizarCodigo = (c: string) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Caminho do convite DENTRO da maquete (para navegar). */
export const caminhoConvite = (codigo: string) => `/maquete/convite?c=${codigo}`;

/** O link como vai ser a sério (só para mostrar). */
export const linkConviteReal = (codigo: string) => `https://wrapsheet-app.com/convite?c=${codigo}`;

// ─── Datas (sem toLocaleString — o Hermes não as formata) ─────────────────────

const MESES_CURTOS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function partes(iso: string) {
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return { a, m, d };
}

/** "2026-11-23" → "23 nov." */
export function fmtDiaMes(iso: string): string {
  const { m, d } = partes(iso);
  return `${d} ${MESES_CURTOS[m - 1] ?? ""}`;
}

/** "2026-11-23" → "23/11/2026" */
export function fmtData(iso: string): string {
  const { a, m, d } = partes(iso);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}`;
}

/** "23 a 27 nov. 2026" · "30 nov. a 2 dez. 2026" · com anos diferentes, os dois. */
export function fmtPeriodo(inicio: string, fim: string): string {
  const i = partes(inicio), f = partes(fim);
  if (i.a !== f.a) return `${fmtDiaMes(inicio)} ${i.a} a ${fmtDiaMes(fim)} ${f.a}`;
  if (i.m !== f.m) return `${fmtDiaMes(inicio)} a ${fmtDiaMes(fim)} ${f.a}`;
  if (i.d === f.d) return `${fmtDiaMes(inicio)} ${f.a}`;
  return `${i.d} a ${f.d} ${MESES_CURTOS[f.m - 1]} ${f.a}`;
}

/** "2026-11-27T21:05" → "27 nov., 21:05" */
export function fmtDataHora(iso: string): string {
  const hora = String(iso).slice(11, 16);
  return hora ? `${fmtDiaMes(iso)}, ${hora}` : fmtDiaMes(iso);
}

/** Agora, em hora local, no formato de Envio.enviadoEm. */
export function agoraIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function somarDias(iso: string, n: number): string {
  const { a, m, d } = partes(iso);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Semanas (segunda a domingo) que a produção toca, cortadas às datas dela.
 *  Rótulo: "Semana de 23 a 27 nov.". */
export function periodosDaProducao(p: Pick<Producao, "inicio" | "fim">): Periodo[] {
  const out: Periodo[] = [];
  if (!p.inicio || !p.fim || p.fim < p.inicio) return out;
  let de = p.inicio;
  while (de <= p.fim) {
    const { a, m, d } = partes(de);
    const diaSemana = new Date(Date.UTC(a, m - 1, d)).getUTCDay(); // 0 = domingo
    const domingo = somarDias(de, diaSemana === 0 ? 0 : 7 - diaSemana);
    const ate = domingo < p.fim ? domingo : p.fim;
    const txt = fmtPeriodo(de, ate).replace(/ \d{4}$/, "");
    out.push({ de, ate, rotulo: `Semana de ${txt}` });
    de = somarDias(ate, 1);
  }
  return out;
}

// ─── Construção das folhas de exemplo ─────────────────────────────────────────

type DiaSpec = {
  data: string;
  inicio: string;
  fim: string;
  descricao?: string;
  meio?: boolean;
  ref?: number;
  viat?: number;
  mat?: number;
  tel?: number;
};

function dia(s: DiaSpec): Dia {
  const d = novoDia(s.data, { descricao: s.descricao ?? "Filmagem", inicio: s.inicio, fim: s.fim });
  return {
    ...d,
    meioDia: !!s.meio,
    ajRefeicao: s.ref ?? 0,
    ajViatura: s.viat ?? 0,
    ajMaterial: s.mat ?? 0,
    ajTelefone: s.tel ?? 0,
    ajPerDiem: 0,
  };
}

/** Pessoa (perfil do técnico) — tudo inventado. */
export type Pessoa = {
  nome: string;
  funcao: string;
  email: string;
  telefone: string;
  nif: string;
  iban: string;
};

/** Condições da tabela das folhas de exemplo: HE A da 12.ª hora, HE B da
 *  19.ª, recuperação abaixo de 10 h de descanso, ×1,5 / ×2 / ×3. */
export function tabelaExemplo(salarioDia: number): Tabela {
  return {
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
  };
}

/** Uma folha de publicidade para uma produção: os dados da produção (filme,
 *  produtora, NIF, datas) vêm da produção e o técnico não os muda. */
export function montarFolha(
  prod: Pick<Producao, "nome" | "produtora" | "nif" | "inicio" | "fim">,
  departamento: string,
  pessoa: Pessoa,
  dias: Dia[],
  o: { salarioDia: number; irs: number; iva: number; notas?: string }
): FolhaMaquete {
  const { a, m } = partes(prod.inicio);
  return {
    formato: "publicidade",
    perfil: {
      nome: pessoa.nome,
      email: pessoa.email,
      telefone: pessoa.telefone,
      departamento,
      funcao: pessoa.funcao,
      nif: pessoa.nif,
      iban: pessoa.iban,
    },
    projeto: {
      titulo: prod.nome,
      filme: prod.nome,
      produtora: prod.produtora,
      nifProdutora: prod.nif,
      semana: fmtPeriodo(prod.inicio, prod.fim),
      mes: m,
      ano: a,
    },
    dias,
    tabela: tabelaExemplo(o.salarioDia),
    fiscal: { IRS_percent: o.irs, IVA_percent: o.iva },
    notas: o.notas,
  };
}

const IBAN_EXEMPLO = (n: number) => `PT50 0000 0000 0000 0000 00${String(n).padStart(2, "0")} 0`; // 21 algarismos: 4-4-4-4-4-1

function pessoa(n: number, nome: string, funcao: string): Pessoa {
  const email = nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, ".");
  return {
    nome,
    funcao,
    email: `${email}@exemplo.pt`,
    telefone: `910 000 0${String(n).padStart(2, "0")}`,
    nif: `200 000 0${String(n).padStart(2, "0")}`,
    iban: IBAN_EXEMPLO(n),
  };
}

export const PESSOAS = {
  ana: pessoa(1, "Ana Ribeiro", "1.ª Assistente de Câmara"),
  miguel: pessoa(2, "Miguel Faria", "Operador de Câmara"),
  rita: pessoa(3, "Rita Lopes", "Eletricista"),
  joao: pessoa(4, "João Pires", "Maquinista"),
  sofia: pessoa(5, "Sofia Matos", "Diretora de Arte"),
  tiago: pessoa(6, "Tiago Nunes", "Aderecista"),
  ines: pessoa(7, "Inês Carvalho", "Assistente de Arte"),
  pedro: pessoa(8, "Pedro Alves", "Operador de Som"),
  marta: pessoa(9, "Marta Sousa", "Perchista"),
} as const;

/** IRS das folhas de exemplo (o mesmo valor por defeito da app em Portugal). */
export const IRS_EXEMPLO = 23;

// ─── Perfis do técnico (ecrã /maquete/tecnico) ────────────────────────────────

export type PerfilDemo = Pessoa & { id: string; salarioDia: number; irs: number; iva: number };

/** Os dois perfis da Ana: a mesma pessoa, duas funções, duas tabelas. */
export const PERFIS_DEMO: PerfilDemo[] = [
  { id: "ana-assistente", ...PESSOAS.ana, salarioDia: 300, irs: IRS_EXEMPLO, iva: 23 },
  { id: "ana-steadicam", ...PESSOAS.ana, funcao: "Operadora de Steadicam", salarioDia: 380, irs: IRS_EXEMPLO, iva: 23 },
];

/** Código do lugar que a demonstração do técnico usa (Ana, Doce Lua). */
export const CODIGO_DEMO_TECNICO = "K7Q2MA";

/** A folha que a Ana preenche na demonstração (3 dias), já com os dados da
 *  produção trancados. */
export function folhaDemoTecnico(prod: Producao, depNome: string, perfil: PerfilDemo): FolhaMaquete {
  return montarFolha(prod, depNome, perfil, [
    dia({ data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-24", inicio: "08:00", fim: "20:00", ref: 15 }),
    dia({ data: "2026-11-25", inicio: "08:00", fim: "19:00", ref: 15 }),
  ], { salarioDia: perfil.salarioDia, irs: perfil.irs, iva: perfil.iva });
}

/** Demonstração "Mudar uma hora": a saída do último dia passa uma hora para a
 *  frente. Devolve a folha nova e o resumo em palavras simples. */
export function demoMudarUmaHora(folha: FolhaMaquete): { folha: FolhaMaquete; resumo: string } {
  const i = folha.dias.length - 1;
  if (i < 0) return { folha, resumo: "" };
  const d = folha.dias[i];
  const [h, m] = d.fim.split(":").map(Number);
  const novoFim = `${String((h + 1) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const dias = folha.dias.map((x, j) => (j === i ? { ...x, fim: novoFim } : x));
  return {
    folha: { ...folha, dias },
    resumo: `Dia ${partes(d.data).d}: a saída passou das ${d.fim} para as ${novoFim}.`,
  };
}

// ─── As três produções de exemplo ─────────────────────────────────────────────

/** Um logótipo inventado (SVG num data URI), só para se ver onde ficam. */
function logoExemplo(letras: string, nome: string, cor: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96" viewBox="0 0 240 96">` +
    `<circle cx="48" cy="48" r="34" fill="${cor}"/>` +
    `<text x="48" y="59" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${letras}</text>` +
    `<text x="94" y="57" font-family="Arial, sans-serif" font-size="25" font-weight="700" fill="${cor}">${nome}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const PRODUTORA = "Maré Alta Filmes";
const NIF_PRODUTORA = "500 000 000";

/** Cria as produções de exemplo DE NOVO (cópias frescas — o estado em memória
 *  pode mexer nelas à vontade). */
export function criarDadosIniciais(): Producao[] {
  // ── A: Doce Lua — Natal (23–27 nov. 2026), estados todos misturados ──
  const A = {
    nome: "Doce Lua — Natal", produtora: PRODUTORA, nif: NIF_PRODUTORA, inicio: "2026-11-23", fim: "2026-11-27",
    agencia: "Agência Bússola", cliente: "Doce Lua",
    logos: {
      produtora: logoExemplo("MA", "Maré Alta", "#1f3a5f"),
      agencia: logoExemplo("B", "Bússola", "#b4541a"),
      cliente: logoExemplo("DL", "Doce Lua", "#6b2d5c"),
    },
  };

  // Miguel: v1 e v2 (na v2 a saída de dia 26 passou das 18:00 para as 21:00)
  const miguelDias = (fim26: string) => [
    dia({ data: "2026-11-23", inicio: "08:00", fim: "20:00", ref: 15, viat: 25 }), // 12 h → 1 h de HE A
    dia({ data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-25", inicio: "08:00", fim: "19:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-26", inicio: "08:00", fim: fim26, ref: 15 }),
  ];
  const miguel = (fim26: string) =>
    montarFolha(A, "Imagem", PESSOAS.miguel, miguelDias(fim26), { salarioDia: 320, irs: IRS_EXEMPLO, iva: 23 });

  // Rita: 23 acaba às 21:00 e 24 começa às 06:00 → 9 h de descanso → 1 h de HR
  const rita = montarFolha(A, "Imagem", PESSOAS.rita, [
    dia({ data: "2026-11-23", inicio: "07:00", fim: "21:00", ref: 15, tel: 10 }), // 14 h → 3 h de HE A
    dia({ data: "2026-11-24", inicio: "06:00", fim: "17:00", ref: 15 }),
    dia({ data: "2026-11-25", inicio: "08:00", fim: "18:00", ref: 15 }),
  ], { salarioDia: 230, irs: IRS_EXEMPLO, iva: 23 });

  // João: 23 das 08:00 às 03:00 (19 h → 7 h de HE A + 1 h de HE B); 24 começa
  // às 12:00 → 9 h de descanso → 1 h de HR
  const joao = montarFolha(A, "Imagem", PESSOAS.joao, [
    dia({ data: "2026-11-23", inicio: "08:00", fim: "03:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-24", inicio: "12:00", fim: "22:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-25", inicio: "10:00", fim: "20:00", ref: 15, mat: 40 }),
  ], { salarioDia: 250, irs: IRS_EXEMPLO, iva: 23 });

  // Sofia: cinco dias, um deles com 1 h de HE A
  const sofia = montarFolha(A, "Arte", PESSOAS.sofia, [
    dia({ data: "2026-11-23", inicio: "09:00", fim: "19:00", ref: 15, viat: 25, mat: 60, descricao: "Preparação" }),
    dia({ data: "2026-11-24", inicio: "09:00", fim: "19:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-25", inicio: "09:00", fim: "21:00", ref: 15 }),
    dia({ data: "2026-11-26", inicio: "09:00", fim: "19:00", ref: 15 }),
    dia({ data: "2026-11-27", inicio: "09:00", fim: "19:00", ref: 15, tel: 15 }),
  ], { salarioDia: 350, irs: IRS_EXEMPLO, iva: 23 });

  // Tiago: falta a refeição de dia 25 (é por isso que a folha foi devolvida)
  const tiago = montarFolha(A, "Arte", PESSOAS.tiago, [
    dia({ data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
    dia({ data: "2026-11-25", inicio: "08:00", fim: "20:30" }), // 12,5 h → 1,5 h de HE A
    dia({ data: "2026-11-26", inicio: "08:00", fim: "18:00", ref: 15 }),
  ], { salarioDia: 220, irs: IRS_EXEMPLO, iva: 23 });

  // Pedro: sem IVA; dia 25 é meio dia
  const pedro = montarFolha(A, "Som", PESSOAS.pedro, [
    dia({ data: "2026-11-23", inicio: "08:00", fim: "19:00", ref: 15, mat: 20 }),
    dia({ data: "2026-11-24", inicio: "08:00", fim: "20:00", ref: 15, tel: 10 }), // 1 h de HE A
    dia({ data: "2026-11-25", inicio: "08:00", fim: "13:00", meio: true }),
  ], { salarioDia: 280, irs: IRS_EXEMPLO, iva: 0 });

  const producaoA: Producao = {
    id: "doce-lua",
    ...A,
    departamentos: [
      {
        id: "doce-lua-imagem",
        nome: "Imagem",
        lugares: [
          { id: "dl-img-1", nome: PESSOAS.ana.nome, funcao: PESSOAS.ana.funcao, codigo: CODIGO_DEMO_TECNICO, estado: "convidado", envios: [] },
          {
            id: "dl-img-2", nome: PESSOAS.miguel.nome, funcao: PESSOAS.miguel.funcao, codigo: "P4XH8R", estado: "enviada",
            envios: [
              { versao: 1, enviadoEm: "2026-11-26T20:15", folha: miguel("18:00") },
              { versao: 2, enviadoEm: "2026-11-27T21:05", folha: miguel("21:00"), resumoMudancas: "Dia 26: a saída passou das 18:00 para as 21:00." },
            ],
          },
          { id: "dl-img-3", nome: PESSOAS.rita.nome, funcao: PESSOAS.rita.funcao, codigo: "T9MB3E", estado: "aprovada", produtoraAprovou: "2026-11-27T10:15",
            envios: [{ versao: 1, enviadoEm: "2026-11-25T22:40", folha: rita }] },
          { id: "dl-img-4", nome: PESSOAS.joao.nome, funcao: PESSOAS.joao.funcao, codigo: "W2DF6N", estado: "aprovada", produtoraAprovou: "2026-11-27T10:20",
            envios: [{ versao: 1, enviadoEm: "2026-11-25T23:10", folha: joao }] },
        ],
      },
      {
        id: "doce-lua-arte",
        nome: "Arte",
        lugares: [
          { id: "dl-arte-1", nome: PESSOAS.sofia.nome, funcao: PESSOAS.sofia.funcao, codigo: "H5RZ7C", estado: "aprovada", produtoraAprovou: "2026-11-28T09:40",
            envios: [{ versao: 1, enviadoEm: "2026-11-27T20:30", folha: sofia }] },
          { id: "dl-arte-2", nome: PESSOAS.tiago.nome, funcao: PESSOAS.tiago.funcao, codigo: "M3VK9S", estado: "devolvida",
            notaDevolucao: "Falta a refeição de dia 25.",
            envios: [{ versao: 1, enviadoEm: "2026-11-26T19:50", folha: tiago }] },
          { id: "dl-arte-3", nome: PESSOAS.ines.nome, funcao: PESSOAS.ines.funcao, codigo: "Y6GA2P", estado: "aceite", envios: [] },
        ],
      },
      {
        id: "doce-lua-som",
        nome: "Som",
        lugares: [
          { id: "dl-som-1", nome: PESSOAS.pedro.nome, funcao: PESSOAS.pedro.funcao, codigo: "B8NT4U", estado: "enviada",
            envios: [{ versao: 1, enviadoEm: "2026-11-25T21:20", folha: pedro }] },
          { id: "dl-som-2", nome: PESSOAS.marta.nome, funcao: PESSOAS.marta.funcao, codigo: "R2WE5J", estado: "convidado", envios: [] },
        ],
      },
    ],
  };

  // ── B: Banco Horizonte — Verão (6–8 jul. 2026), tudo aprovado ──
  const B = {
    nome: "Banco Horizonte — Verão", produtora: PRODUTORA, nif: NIF_PRODUTORA, inicio: "2026-07-06", fim: "2026-07-08",
    agencia: "Agência Papagaio", cliente: "Banco Horizonte",
    logos: { produtora: logoExemplo("MA", "Maré Alta", "#1f3a5f") },
  };
  const diasB = (fim: string) => [
    dia({ data: "2026-07-06", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 }),
    dia({ data: "2026-07-07", inicio: "08:00", fim, ref: 15, viat: 25 }),
    dia({ data: "2026-07-08", inicio: "08:00", fim: "18:00", ref: 15 }),
  ];
  const producaoB: Producao = {
    id: "banco-horizonte",
    ...B,
    departamentos: [
      {
        id: "banco-horizonte-imagem",
        nome: "Imagem",
        lugares: [
          { id: "bh-img-1", nome: PESSOAS.miguel.nome, funcao: PESSOAS.miguel.funcao, codigo: "X7CP3D", estado: "aprovada", produtoraAprovou: "2026-07-10T11:00",
            envios: [{ versao: 1, enviadoEm: "2026-07-08T20:00", folha: montarFolha(B, "Imagem", PESSOAS.miguel, diasB("20:00"), { salarioDia: 320, irs: IRS_EXEMPLO, iva: 23 }) }] },
          { id: "bh-img-2", nome: PESSOAS.rita.nome, funcao: PESSOAS.rita.funcao, codigo: "F4HU8M", estado: "aprovada", produtoraAprovou: "2026-07-10T11:02",
            envios: [{ versao: 1, enviadoEm: "2026-07-08T21:15", folha: montarFolha(B, "Imagem", PESSOAS.rita, diasB("19:00"), { salarioDia: 230, irs: IRS_EXEMPLO, iva: 23 }) }] },
          { id: "bh-img-3", nome: PESSOAS.joao.nome, funcao: PESSOAS.joao.funcao, codigo: "Q9ZS2K", estado: "aprovada", produtoraAprovou: "2026-07-10T11:05",
            envios: [{ versao: 1, enviadoEm: "2026-07-09T10:05", folha: montarFolha(B, "Imagem", PESSOAS.joao, diasB("18:00"), { salarioDia: 250, irs: IRS_EXEMPLO, iva: 23 }) }] },
        ],
      },
    ],
  };

  // ── C: Telecom Atlântico — Fibra (14–16 dez. 2026), só convites ──
  const producaoC: Producao = {
    id: "telecom-atlantico",
    nome: "Telecom Atlântico — Fibra",
    produtora: PRODUTORA,
    nif: NIF_PRODUTORA,
    inicio: "2026-12-14",
    fim: "2026-12-16",
    agencia: "Agência Bússola",
    cliente: "Telecom Atlântico",
    departamentos: [
      {
        id: "telecom-atlantico-imagem",
        nome: "Imagem",
        lugares: [
          { id: "ta-img-1", nome: PESSOAS.ana.nome, funcao: PESSOAS.ana.funcao, codigo: "E5JR7W", estado: "convidado", envios: [] },
          { id: "ta-img-2", funcao: "Operador de Câmara", codigo: "N3BY6T", estado: "convidado", envios: [] },
          { id: "ta-img-3", codigo: "S7FG2V", estado: "convidado", envios: [] },
        ],
      },
      {
        id: "telecom-atlantico-som",
        nome: "Som",
        lugares: [
          { id: "ta-som-1", nome: PESSOAS.pedro.nome, funcao: PESSOAS.pedro.funcao, codigo: "U8KD4G", estado: "convidado", envios: [] },
        ],
      },
    ],
  };

  // Enviar é a aprovação do técnico: vale a hora do último envio
  const todas = [producaoA, producaoB, producaoC];
  for (const p of todas)
    for (const { lugar } of todosLugares(p)) {
      const env = ultimoEnvio(lugar);
      if (env) lugar.tecnicoAprovou = env.enviadoEm;
    }
  return todas;
}

// ─── Procurar ─────────────────────────────────────────────────────────────────

export const encontrarProducao = (producoes: Producao[], id?: string | null) =>
  producoes.find((p) => p.id === id);

/** Minúsculas, sem acentos nem pontuação: "Maré Alta" encontra-se com "mare", e
 *  "Doce Lua — Natal" escrito com um hífen normal. */
const simples = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ");

/** Para comparar nomes de departamentos: "iluminacao" = "Iluminação". Um nome
 *  noutro alfabeto não tem letras a–z, e compara-se como está. */
export const chaveNome = (nome: string) => simples(nome).trim() || nome.trim().toLowerCase();

/** O departamento da produção com este nome. */
export const departamentoComNome = (p: Pick<Producao, "departamentos">, nome: string): Departamento | undefined =>
  p.departamentos.find((d) => chaveNome(d.nome) === chaveNome(nome));

/** Procurar na lista: filme, produtora, agência, cliente/produto e datas.
 *  Todas as palavras têm de aparecer; vazio = todas as produções. */
export function procurarProducoes(producoes: Producao[], texto: string): Producao[] {
  const palavras = simples(texto).split(/\s+/).filter(Boolean);
  if (!palavras.length) return producoes;
  return producoes.filter((p) => {
    const mes = (iso: string) => `${MESES[partes(iso).m - 1] ?? ""} ${partes(iso).a}`;
    const onde = simples([p.nome, p.produtora, p.agencia, p.cliente, fmtPeriodo(p.inicio, p.fim), mes(p.inicio), mes(p.fim)].filter(Boolean).join(" "));
    return palavras.every((w) => onde.includes(w));
  });
}

export type LugarEncontrado = { producao: Producao; departamento: Departamento; lugar: Lugar; indice: number };

/** Lugar pelo id, dentro de uma produção (indice = posição no departamento). */
export function encontrarLugar(producao: Producao | undefined, lugarId?: string | null): LugarEncontrado | undefined {
  if (!producao || !lugarId) return undefined;
  for (const departamento of producao.departamentos) {
    const indice = departamento.lugares.findIndex((l) => l.id === lugarId);
    if (indice >= 0) return { producao, departamento, lugar: departamento.lugares[indice], indice };
  }
  return undefined;
}

/** Lugar pelo código do convite, em todas as produções. */
export function encontrarPorCodigo(producoes: Producao[], codigo?: string | null): LugarEncontrado | undefined {
  const c = normalizarCodigo(codigo ?? "");
  if (c.length !== 6) return undefined;
  for (const producao of producoes)
    for (const departamento of producao.departamentos) {
      const indice = departamento.lugares.findIndex((l) => l.codigo === c && !l.conviteFechado);
      if (indice >= 0) return { producao, departamento, lugar: departamento.lugares[indice], indice };
    }
  return undefined;
}

/** O código existiu, mas a produtora cancelou-o (ou trocou a pessoa). */
export function codigoAnulado(producoes: Producao[], codigo?: string | null): boolean {
  const c = normalizarCodigo(codigo ?? "");
  return producoes.some((p) => !!p.codigosAnulados?.includes(c));
}

/** O último envio (o que a produtora vê), ou undefined. */
export const ultimoEnvio = (l: Lugar): Envio | undefined => l.envios[l.envios.length - 1];

/** Todos os lugares de uma produção, com o departamento. */
export const todosLugares = (p: Producao) =>
  p.departamentos.flatMap((departamento) => departamento.lugares.map((lugar) => ({ departamento, lugar })));

/** Nome a mostrar: o da folha enviada; senão o indicativo; senão "Lugar n". */
export function nomeDoLugar(l: Lugar, indice: number): string {
  return ultimoEnvio(l)?.folha.perfil.nome || l.nome || `Lugar ${indice + 1}`;
}

/** Função a mostrar: a da folha enviada; senão a indicativa; senão "". */
export function funcaoDoLugar(l: Lugar): string {
  return ultimoEnvio(l)?.folha.perfil.funcao || l.funcao || "";
}
