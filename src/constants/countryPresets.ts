export type RegionCode =
  | "pt" | "es" | "fr" | "uk" | "de"
  | "se" | "ch" | "cz" | "no" | "fi"
  | "nl" | "be" | "at" | "pl" | "hu" | "dk" | "it";

export type RegionPreset = {
  code: RegionCode;
  nameKey: string;       // i18n key
  flag: string;
  currency: string;      // ISO 4217
  currencySymbol: string;
  taxLabels: {
    incomeTax: string;   // label shown in PDF (e.g. "IRS", "IRPF", "IR", "Income Tax", "ESt")
    vat: string;         // label shown in PDF (e.g. "IVA", "TVA", "VAT", "MwSt")
  };
  // As regras de HORAS EXTRA (H_dia, limiares, multiplicadores) desta região
  // foram trabalhadas para o setor? true só em PT/FR/DE. Nas restantes a
  // `tabela` é genérica (10h/dia, descanso 11h) e PLAUSÍVEL mas não verificada —
  // tem de ser ajustada ao acordo coletivo/contrato local antes de usar. As
  // TAXAS fiscais são sempre indicativas (disclaimer), independentemente disto.
  otVerified: boolean;
  fiscal: {
    IRS_percent: number;
    IVA_percent: number;
  };
  tabela: {
    H_dia: number;
    descanso_min: number;
    multHEA: number;
    multHEB: number;
    multHR: number;
    limiar_A: number;
    limiar_B: number;
  };
};

export const REGION_PRESETS: Record<RegionCode, RegionPreset> = {
  pt: {
    code: "pt",
    otVerified: true,
    nameKey: "region_pt",
    flag: "🇵🇹",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "IRS", vat: "IVA" },
    fiscal: { IRS_percent: 23, IVA_percent: 23 },
    tabela: {
      H_dia: 11,
      descanso_min: 11,
      multHEA: 1.5,
      multHEB: 2.0,
      multHR: 3.0,
      limiar_A: 11,
      limiar_B: 18,
    },
  },

  es: {
    code: "es",
    // 15/12/2026: deixou de estar "confirmada". O convénio de técnicos do
    // audiovisual (BOE-A-2024-6846, art. 24) paga + 50% e conta o excesso ao
    // mês; aqui está × 1,75. Só volta a true com alguém de lá a confirmar.
    otVerified: false,
    nameKey: "region_es",
    flag: "🇪🇸",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "IRPF", vat: "IVA" },
    fiscal: { IRS_percent: 15, IVA_percent: 21 },
    tabela: {
      H_dia: 8,
      descanso_min: 12,
      multHEA: 1.75,
      multHEB: 2.0,
      multHR: 2.0,
      limiar_A: 8,
      limiar_B: 12,
    },
  },

  fr: {
    code: "fr",
    otVerified: true,
    nameKey: "region_fr",
    flag: "🇫🇷",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "IR", vat: "TVA" },
    // FR: não há retenção na fonte nas faturas de independentes (o IR paga-se
    // por acomptes) — a linha de imposto da folha modela retenção na fatura.
    fiscal: { IRS_percent: 0, IVA_percent: 20 },
    tabela: {
      H_dia: 10,
      descanso_min: 11,
      multHEA: 1.25,
      multHEB: 1.5,
      multHR: 2.0,
      limiar_A: 10,
      limiar_B: 18,
    },
  },

  uk: {
    code: "uk",
    // 15/12/2026: deixou de estar "confirmada". As condições APA de setembro de
    // 2026 pagam × 1,5 / × 1,25 / × 1 conforme o valor do dia, depois de 11 h;
    // aqui está × 1,5 e depois × 2. Só volta a true com alguém de lá a confirmar.
    otVerified: false,
    nameKey: "region_uk",
    flag: "🇬🇧",
    currency: "GBP",
    currencySymbol: "£",
    taxLabels: { incomeTax: "Income Tax", vat: "VAT" },
    fiscal: { IRS_percent: 20, IVA_percent: 20 },
    tabela: {
      H_dia: 10,
      descanso_min: 11,
      multHEA: 1.5,
      multHEB: 2.0,
      multHR: 2.0,
      limiar_A: 10,
      limiar_B: 14,
    },
  },

  de: {
    code: "de",
    otVerified: true,
    nameKey: "region_de",
    flag: "🇩🇪",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "ESt", vat: "MwSt" },
    // DE: sem retenção na fonte nas faturas de freelancers domésticos (a ESt
    // paga-se por Vorauszahlungen) — 25% era a Abgeltungsteuer, não se aplica.
    fiscal: { IRS_percent: 0, IVA_percent: 19 },
    tabela: {
      H_dia: 8,
      descanso_min: 11,
      multHEA: 1.25,
      multHEB: 1.5,
      multHR: 2.0,
      limiar_A: 8,
      limiar_B: 10,
    },
  },

  // Tabela base comum (10h/dia, descanso 11h) para as regiões novas — o
  // utilizador ajusta no Perfil; as taxas fiscais são indicativas (disclaimer).
  // Itália (12/10/2026: já há uma equipa italiana a usar a app e não havia
  // região — usavam a de Portugal). Regras de horas extra genéricas, como as
  // outras não verificadas; falta confirmar com eles como funciona lá (a
  // pergunta já lhes foi feita). Impostos: Ritenuta d'acconto 20% (retenção
  // na fonte de quem passa fatura a uma empresa) e IVA 22% — indicativos.
  it: {
    code: "it",
    otVerified: false,
    nameKey: "region_it",
    flag: "🇮🇹",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "Ritenuta", vat: "IVA" },
    fiscal: { IRS_percent: 20, IVA_percent: 22 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },

  nl: {
    code: "nl",
    otVerified: false,
    nameKey: "region_nl",
    flag: "🇳🇱",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "IB", vat: "BTW" },
    fiscal: { IRS_percent: 0, IVA_percent: 21 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  be: {
    code: "be",
    otVerified: false,
    nameKey: "region_be",
    flag: "🇧🇪",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "Précompte", vat: "TVA" },
    fiscal: { IRS_percent: 0, IVA_percent: 21 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  at: {
    code: "at",
    otVerified: false,
    nameKey: "region_at",
    flag: "🇦🇹",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "ESt", vat: "USt" },
    fiscal: { IRS_percent: 0, IVA_percent: 20 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  ch: {
    code: "ch",
    otVerified: false,
    nameKey: "region_ch",
    flag: "🇨🇭",
    currency: "CHF",
    currencySymbol: "CHF",
    taxLabels: { incomeTax: "Quellensteuer", vat: "MwSt" },
    fiscal: { IRS_percent: 0, IVA_percent: 8.1 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.25, multHEB: 1.5, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  se: {
    code: "se",
    otVerified: false,
    nameKey: "region_se",
    flag: "🇸🇪",
    currency: "SEK",
    currencySymbol: "kr",
    taxLabels: { incomeTax: "Inkomstskatt", vat: "Moms" },
    fiscal: { IRS_percent: 30, IVA_percent: 25 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  no: {
    code: "no",
    otVerified: false,
    nameKey: "region_no",
    flag: "🇳🇴",
    currency: "NOK",
    currencySymbol: "kr",
    taxLabels: { incomeTax: "Inntektsskatt", vat: "MVA" },
    fiscal: { IRS_percent: 0, IVA_percent: 25 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  fi: {
    code: "fi",
    otVerified: false,
    nameKey: "region_fi",
    flag: "🇫🇮",
    currency: "EUR",
    currencySymbol: "€",
    taxLabels: { incomeTax: "Tulovero", vat: "ALV" },
    fiscal: { IRS_percent: 0, IVA_percent: 25.5 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  cz: {
    code: "cz",
    otVerified: false,
    nameKey: "region_cz",
    flag: "🇨🇿",
    currency: "CZK",
    currencySymbol: "Kč",
    taxLabels: { incomeTax: "Daň z příjmů", vat: "DPH" },
    fiscal: { IRS_percent: 15, IVA_percent: 21 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.25, multHEB: 1.5, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  pl: {
    code: "pl",
    otVerified: false,
    nameKey: "region_pl",
    flag: "🇵🇱",
    currency: "PLN",
    currencySymbol: "zł",
    taxLabels: { incomeTax: "PIT", vat: "VAT" },
    fiscal: { IRS_percent: 12, IVA_percent: 23 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  hu: {
    code: "hu",
    otVerified: false,
    nameKey: "region_hu",
    flag: "🇭🇺",
    currency: "HUF",
    currencySymbol: "Ft",
    taxLabels: { incomeTax: "SZJA", vat: "ÁFA" },
    fiscal: { IRS_percent: 15, IVA_percent: 27 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
  dk: {
    code: "dk",
    otVerified: false,
    nameKey: "region_dk",
    flag: "🇩🇰",
    currency: "DKK",
    currencySymbol: "kr.",
    taxLabels: { incomeTax: "Indkomstskat", vat: "Moms" },
    fiscal: { IRS_percent: 0, IVA_percent: 25 },
    tabela: { H_dia: 10, descanso_min: 11, multHEA: 1.5, multHEB: 2.0, multHR: 2.0, limiar_A: 10, limiar_B: 14 },
  },
};

export const REGION_LIST = Object.values(REGION_PRESETS);

export function getPreset(code: string | undefined): RegionPreset {
  return REGION_PRESETS[(code as RegionCode) ?? "pt"] ?? REGION_PRESETS.pt;
}
