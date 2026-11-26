import { describe, expect, it } from "vitest";
import { diaComHoras } from "../calc/engine";
import { calcProject } from "../calc/project";
import { HORAS_EXEMPLO } from "./exemploMarca";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import {
  alvoPorOmissao,
  andarData,
  aplicarAnulacao,
  aplicarRegisto,
  classificarRegisto,
  diaDaSemana,
  duracaoMin,
  eDataISO,
  eHora,
  focarData,
  focarLinha,
  folhasCandidatas,
  folhasComData,
  formatarDuracao,
  hojeISO,
  horaDe,
  impressaoDaLinha,
  inserirPorData,
  linhasDaFolha,
  localizarLinha,
  mascararHora,
  minutosDesdeEntrada,
  normalizarHora,
  refDoFoco,
  resumoDaLinha,
  temTurnoAberto,
  turnoAberto,
  turnosAbertos,
  usadaEm,
  type Foco,
} from "./registoHoje";
import { semRegisto, temRegisto } from "./registoMarca";

// Registo rápido (/hoje): as contas puras. Tudo em hora LOCAL do aparelho — as
// datas dos testes são construídas com new Date(ano, mês, dia, hora, min), por
// isso valem em qualquer fuso.
//
// Calendário usado: 16/11/2026 é segunda-feira → 21/11 sábado, 22/11 domingo,
// 24/11 terça, 25/11 quarta ("hoje" na maior parte dos testes). 7/12/2026 é
// segunda e 8/12 (terça) é a Imaculada Conceição, feriado nacional.

const em = (ano: number, mes: number, d: number, h: number, mi: number, s = 0) => new Date(ano, mes - 1, d, h, mi, s);
const HOJE = "2026-11-25";
const ONTEM = "2026-11-24";

const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
  ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
  ...extra,
});

// Publicidade, região Portugal: salário 220 €/dia para 11 h → hora 20 €;
// HE-A a partir da 12.ª hora a × 1,5 = 30 €/h; HR (descanso < 10 h) a × 3 = 60 €/h.
function publicidade(dias: Dia[], extra: Record<string, unknown> = {}) {
  return {
    id: "p1",
    profileId: "perfil-1",
    updatedAt: "2026-11-24T18:00:00.000Z",
    projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 11, ano: 2026 },
    tabela: {
      salarioDia: 220, H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10,
      multHEA: 1.5, multHEB: 2, multHR: 3,
      ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
    },
    fiscal: { IRS_percent: 0, IVA_percent: 0 },
    dias,
    ...extra,
  };
}

// Cinema, semana de 5 dias: 1250 €/semana → 250 €/dia; folga trabalhada e feriado a dobrar (500 €).
function cinema(segunda: string, extra: Record<string, unknown> = {}) {
  const dias: Dia[] = [];
  for (let i = 0; i < 7; i++) {
    const data = andarData(segunda, i);
    dias.push(i >= 5 ? novaFolga(data, "FOLGA") : novoDia(data, { descricao: "Filmagem", cinema: true, regiaoPT: true }));
  }
  return {
    id: "c1",
    formato: "cinema" as const,
    profileId: "perfil-1",
    updatedAt: "2026-11-20T18:00:00.000Z",
    projeto: { titulo: "Longa", filme: "", produtora: "", mes: Number(segunda.slice(5, 7)), ano: Number(segunda.slice(0, 4)) },
    tabela: {
      salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2,
      H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 2.5,
    },
    fiscal: { IRS_percent: 0, IVA_percent: 0 },
    dias,
    ...extra,
  };
}

const ctx = (agora: Date) => ({ agora, descricao: "Filmagem", regiaoPT: true });

/* ───────────────────────── Horas ───────────────────────── */

describe("normalizar uma hora escrita à mão (as regras do editor da folha)", () => {
  it("1 ou 2 dígitos = hora certa", () => {
    expect(normalizarHora("8")).toBe("08:00");
    expect(normalizarHora("08")).toBe("08:00");
    expect(normalizarHora("12")).toBe("12:00");
    expect(normalizarHora("23")).toBe("23:00");
  });

  it("3 ou 4 dígitos = HH:MM", () => {
    expect(normalizarHora("845")).toBe("08:45"); // "84" não é hora → hora 8, minutos 45
    expect(normalizarHora("0845")).toBe("08:45");
    expect(normalizarHora("1345")).toBe("13:45");
    expect(normalizarHora("2359")).toBe("23:59");
    expect(normalizarHora("0000")).toBe("00:00");
  });

  it("um único dígito de minutos vale as dezenas, como no editor", () => {
    expect(normalizarHora("134")).toBe("13:40"); // "13" é hora → sobra "4" → 40
    expect(normalizarHora("085")).toBe("08:50");
    expect(normalizarHora("24")).toBe("02:40"); // "24" não é hora → hora 2, minutos "4" → 40
  });

  it("minutos acima de 59 são recusados, nunca cortados para :59", () => {
    expect(normalizarHora("1670")).toBeNull();
    expect(normalizarHora("12:60")).toBeNull();
    expect(normalizarHora("875")).toBeNull(); // 8:75
  });

  it("nada depois das 23:59", () => {
    expect(normalizarHora("25:00")).toBeNull();
    expect(normalizarHora("2530")).toBeNull(); // o editor lia 02:53 e deixava cair o 0
    expect(normalizarHora("2400")).toBeNull();
  });

  it("com separador escrito vale o que está de cada lado", () => {
    expect(normalizarHora("8:05")).toBe("08:05");
    expect(normalizarHora("1:30")).toBe("01:30"); // só pelos dígitos ("130") era 13:00
    expect(normalizarHora("8h30")).toBe("08:30");
    expect(normalizarHora("9:")).toBe("09:00");
    expect(normalizarHora("9:3")).toBe("09:30");
    expect(normalizarHora(" 07:30 ")).toBe("07:30");
  });

  it("vazio é vazio; o que não é hora é recusado", () => {
    expect(normalizarHora("")).toBe("");
    expect(normalizarHora("   ")).toBe("");
    expect(normalizarHora(null)).toBe("");
    expect(normalizarHora("abc")).toBeNull();
  });

  it("a máscara ao vivo: os dois pontos aparecem ao 3.º dígito e nunca se mostra uma hora impossível", () => {
    expect(mascararHora("")).toBe("");
    expect(mascararHora("8")).toBe("8");
    expect(mascararHora("08")).toBe("08:");
    expect(mascararHora("08", true)).toBe("08"); // a apagar, deixa descer
    expect(mascararHora("084")).toBe("08:4");
    expect(mascararHora("0845")).toBe("08:45");
    expect(mascararHora("83")).toBe("8:3");
    expect(mascararHora("24")).toBe("2:4");
    expect(mascararHora("08:45")).toBe("08:45");
  });

  it("eHora / eDataISO", () => {
    expect(eHora("08:00")).toBe(true);
    expect(eHora("23:59")).toBe(true);
    expect(eHora("24:00")).toBe(false);
    expect(eHora("8:00")).toBe(false);
    expect(eHora("")).toBe(false);
    expect(eDataISO("2026-11-25")).toBe(true);
    expect(eDataISO("2026-02-30")).toBe(false);
    expect(eDataISO("25/11/2026")).toBe(false);
    expect(eDataISO(undefined)).toBe(false);
  });

  it("a hora e o dia do relógio do aparelho; antes das 06:00 continua a ser hoje", () => {
    expect(horaDe(em(2026, 11, 25, 8, 12, 59))).toBe("08:12"); // os segundos caem
    expect(hojeISO(em(2026, 11, 25, 3, 0))).toBe("2026-11-25");
    expect(hojeISO(em(2026, 11, 25, 23, 59))).toBe("2026-11-25");
  });

  it("andar dias pelo calendário (fim do mês, fim do ano, mudança de hora)", () => {
    expect(andarData("2026-11-30", 1)).toBe("2026-12-01");
    expect(andarData("2026-01-01", -1)).toBe("2025-12-31");
    expect(andarData("2026-10-25", 1)).toBe("2026-10-26"); // dia de 25 h em Lisboa
    expect(andarData("2026-03-29", -1)).toBe("2026-03-28"); // dia de 23 h
    expect(diaDaSemana("2026-11-16")).toBe(1); // segunda
    expect(diaDaSemana("2026-11-22")).toBe(0); // domingo
  });
});

describe("duração (a conta do motor: fim antes do início = dia seguinte)", () => {
  it("08:00–18:00 = 10 h", () => {
    expect(duracaoMin("08:00", "18:00")).toBe(600);
    expect(formatarDuracao(600)).toBe("10h00");
  });

  it("08:00–01:30 = 17 h 30 (16 h até à meia-noite + 1 h 30)", () => {
    // 24:00 − 08:00 = 16 h = 960 min; + 01:30 = 90 min → 1050 min
    expect(duracaoMin("08:00", "01:30")).toBe(1050);
    expect(formatarDuracao(1050)).toBe("17h30");
  });

  it("sem uma das horas não há duração", () => {
    expect(duracaoMin("08:00", "")).toBeNull();
    expect(duracaoMin("", "18:00")).toBeNull();
  });

  it("bate com o HT do motor num dia sem refeição trabalhada", () => {
    for (const [i, f] of [["08:00", "18:00"], ["08:00", "01:30"], ["22:15", "06:45"], ["00:00", "23:59"]] as const) {
      const p = publicidade([dia(HOJE, i, f)]);
      expect(calcProject(p).calc[0].HT_min).toBe(duracaoMin(i, f));
    }
  });
});

/* ───────────────────────── Inserir pela data ───────────────────────── */

describe("um dia novo entra pela ordem das datas", () => {
  const A = dia("2026-11-02", "08:00", "22:00"); // 14 h
  const B = dia("2026-11-03", "06:00", "16:00"); // 10 h
  const C = dia("2026-11-04", "08:00", "18:00"); // 10 h

  it("a seguir à última linha com data igual ou anterior", () => {
    expect(inserirPorData([A, C], B)).toEqual({ dias: [A, B, C], indice: 1 });
    expect(inserirPorData([B, C], A)).toEqual({ dias: [A, B, C], indice: 0 }); // antes de todas
    expect(inserirPorData([A, B], C)).toEqual({ dias: [A, B, C], indice: 2 }); // depois de todas
    expect(inserirPorData([], A)).toEqual({ dias: [A], indice: 0 });
  });

  it("com a mesma data fica depois das que já lá estão", () => {
    const B2 = dia("2026-11-03", "18:00", "23:00");
    expect(inserirPorData([A, B, C], B2).indice).toBe(2);
  });

  it("o descanso e as horas de recuperação ficam iguais aos da folha feita por ordem", () => {
    // Folha por ordem: 2/11 08:00–22:00, 3/11 06:00–16:00, 4/11 08:00–18:00.
    //   2/11: 14 h → 3 h de HE-A × 30 € = 90 €
    //   descanso 22:00 → 06:00 = 8 h; faltam 2 h para as 10 → 2 h de HR × 60 € = 120 €, no dia 2
    //   2/11 = 220 + 90 + 120 = 430 €; 3/11 = 220 €; 4/11 = 220 € → 870 € brutos
    const porOrdem = publicidade([A, B, C]);

    // A mesma folha só com o 2 e o 4; o dia 3 entra pelo registo rápido (acerto à mão)
    const folha = publicidade([A, C]);
    const foco = focarData(folha, "2026-11-03");
    expect(foco).toEqual({ data: "2026-11-03", indice: null, estado: "falta" });
    const agora = em(2026, 11, 5, 10, 0);
    const acao = { tipo: "manual", inicio: "06:00", fim: "16:00" } as const;
    expect(classificarRegisto(folha, foco, acao, agora)).toEqual({ tipo: "direto", criaLinha: true });
    const e = aplicarRegisto(folha, foco, acao, ctx(agora))!;
    expect(e.indice).toBe(1);
    expect(e.projeto.dias.map((d) => d.data)).toEqual(["2026-11-02", "2026-11-03", "2026-11-04"]);

    const c = calcProject(e.projeto);
    expect(c.calc).toEqual(calcProject(porOrdem).calc);
    expect(c.totais).toEqual(calcProject(porOrdem).totais);
    expect(c.calc[0].HEA_min).toBe(180);
    expect(c.calc[0].HEA_valor).toBe(90);
    expect(c.calc[0].HR_min).toBe(120);
    expect(c.calc[0].HR_valor).toBe(120);
    expect(c.calc[0].totalDia).toBe(430);
    expect(c.totais.ValorBruto).toBe(870);

    // O que a regra evita: o dia 3 acrescentado ao FIM ficava sem par e as 2 h
    // de recuperação (120 €) desapareciam — 310 + 220 + 220 = 750 €.
    const noFim = calcProject(publicidade([A, C, B]));
    expect(noFim.calc[0].HR_min).toBe(0);
    expect(noFim.totais.ValorBruto).toBe(750);
  });
});

/* ───────────────────────── Entrada e Saída ───────────────────────── */

describe("Entrada agora", () => {
  it("escreve o início, deixa a Saída VAZIA e o dia fica sem horas (em curso)", () => {
    // A linha de hoje tem só as horas por omissão (08:00–18:00): substitui-se sem perguntar
    const folha = publicidade([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "08:00", "18:00")]);
    const agora = em(2026, 11, 25, 8, 12, 40);
    const foco = focarData(folha, HOJE);
    expect(classificarRegisto(folha, foco, { tipo: "entrada" }, agora)).toEqual({ tipo: "direto", criaLinha: false });

    const e = aplicarRegisto(folha, foco, { tipo: "entrada" }, ctx(agora))!;
    expect(e.criada).toBe(false);
    expect(e.linha.inicio).toBe("08:12");
    expect(e.linha.fim).toBe(""); // nunca uma saída prevista
    expect(e.linha.registo).toEqual({ entradaEm: agora.toISOString() });
    // "dia com horário preenchido" é a pergunta do motor (diaComHoras): não
    expect(diaComHoras(e.linha)).toBe(false);
    expect(turnoAberto(e.linha)).toBe(true);
    const r = resumoDaLinha(e.linha, e.indice, false);
    expect(r.estado).toBe("em_curso");
    expect(r.duracaoMin).toBeNull();
    expect(r.registado).toBe(true);
    // só mudaram o início, o fim e a marca dessa linha
    expect({ ...e.linha, inicio: "08:00", fim: "18:00", registo: undefined }).toEqual({ ...folha.dias[1], registo: undefined });
    expect(e.projeto.dias[0]).toBe(folha.dias[0]);
    // a folha que entrou não foi mexida
    expect(folha.dias[1].inicio).toBe("08:00");
    expect(folha.dias[1].fim).toBe("18:00");
  });

  it("sem linha para hoje (publicidade): cria-a com as predefinições do dia novo e a Saída vazia, pela ordem das datas", () => {
    const folha = publicidade([dia("2026-11-23", "08:00", "19:00"), dia("2026-11-27", "08:00", "18:00")]);
    const agora = em(2026, 11, 25, 7, 58);
    const foco = focarData(folha, HOJE);
    expect(foco.estado).toBe("falta");
    expect(classificarRegisto(folha, foco, { tipo: "entrada" }, agora)).toEqual({ tipo: "direto", criaLinha: true });

    const e = aplicarRegisto(folha, foco, { tipo: "entrada" }, ctx(agora))!;
    expect(e.criada).toBe(true);
    expect(e.indice).toBe(1);
    expect(e.projeto.dias.map((d) => d.data)).toEqual(["2026-11-23", "2026-11-25", "2026-11-27"]);
    expect(e.linha).toEqual({
      ...novoDia(HOJE, { descricao: "Filmagem", inicio: "07:58", fim: "" }),
      registo: { entradaEm: agora.toISOString() },
    });
    expect(e.anular.anterior).toBeNull();
  });

  it("num dia que não é hoje não se escreve a hora de agora: pede-se a hora", () => {
    const folha = publicidade([dia(ONTEM, "", ""), dia(HOJE, "08:00", "18:00")]);
    const agora = em(2026, 11, 25, 8, 12);
    expect(classificarRegisto(folha, focarData(folha, ONTEM), { tipo: "entrada" }, agora)).toEqual({ tipo: "pedir_hora", motivo: "outro_dia", minutos: null });
    expect(aplicarRegisto(folha, focarData(folha, ONTEM), { tipo: "entrada" }, ctx(agora))).toBeNull();
    // e numa data sem linha, também
    expect(classificarRegisto(folha, focarData(folha, "2026-11-26"), { tipo: "entrada" }, agora)).toEqual({ tipo: "pedir_hora", motivo: "outro_dia", minutos: null });
  });
});

describe("Saída agora", () => {
  it("fecha o turno: o dia passa a ter horas e a duração", () => {
    const aberta = dia(HOJE, "08:12", "", { registo: { entradaEm: "2026-11-25T08:12:40.000Z" } });
    const folha = publicidade([aberta]);
    const agora = em(2026, 11, 25, 19, 47, 5);
    const foco = focarData(folha, HOJE);
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
    const e = aplicarRegisto(folha, foco, { tipo: "saida" }, ctx(agora))!;
    expect(e.linha.inicio).toBe("08:12");
    expect(e.linha.fim).toBe("19:47");
    expect(e.linha.registo).toEqual({ entradaEm: "2026-11-25T08:12:40.000Z", saidaEm: agora.toISOString() });
    expect(diaComHoras(e.linha)).toBe(true);
    // 08:12 → 19:47 = 11 h 35 = 695 min
    expect(resumoDaLinha(e.linha, 0, false)).toMatchObject({ estado: "completo", duracaoMin: 695, passaMeiaNoite: false });
    expect(formatarDuracao(695)).toBe("11h35");
  });

  it("à 01:30, um turno que começou às 08:00 da véspera fica na linha da VÉSPERA: 17h30", () => {
    const folha = publicidade([
      dia("2026-11-23", "08:00", "19:00"),
      dia(ONTEM, "08:00", "", { registo: { entradaEm: "2026-11-24T08:00:10.000Z" } }),
    ]);
    const agora = em(2026, 11, 25, 1, 30);
    // /hoje abre na linha do turno aberto (a de ontem), não no dia de calendário
    const alvo = alvoPorOmissao({ candidatas: [folha], agora })!;
    expect(alvo).toEqual({ projetoId: "p1", foco: { data: ONTEM, indice: 1, estado: "linha" }, origem: "turno_aberto" });
    // desde a Entrada: 24 h − 08:00 = 16 h, + 01:30 = 17 h 30 = 1050 min (≤ 20 h: grava-se)
    expect(minutosDesdeEntrada(folha.dias[1], agora)).toBe(1050);
    expect(classificarRegisto(folha, alvo.foco, { tipo: "saida" }, agora)).toEqual({ tipo: "direto", criaLinha: false });

    const e = aplicarRegisto(folha, alvo.foco, { tipo: "saida" }, ctx(agora))!;
    expect(e.indice).toBe(1);
    expect(e.linha.data).toBe(ONTEM); // a data é a do INÍCIO do turno
    expect(e.linha.fim).toBe("01:30");
    expect(e.projeto.dias).toHaveLength(2); // nenhuma linha nova para o dia 25
    const r = resumoDaLinha(e.linha, 1, false);
    expect(r).toMatchObject({ estado: "completo", duracaoMin: 1050, passaMeiaNoite: true });
    expect(formatarDuracao(r.duracaoMin!)).toBe("17h30");
    // e o motor conta o mesmo
    expect(calcProject(e.projeto).calc[1].HT_min).toBe(1050);
  });

  it("precisa de uma Entrada na linha", () => {
    const folha = publicidade([dia(HOJE, "", "")]);
    const agora = em(2026, 11, 25, 19, 0);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, agora)).toEqual({ tipo: "impedido", motivo: "falta_entrada" });
    expect(aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, ctx(agora))).toBeNull();
    // sem linha para o dia, a mesma coisa
    expect(classificarRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, agora)).toEqual({ tipo: "impedido", motivo: "falta_entrada" });
  });

  it("um turno aberto há mais de 20 h não se fecha com a hora de agora: pede-se a hora", () => {
    const folha = publicidade([dia(ONTEM, "08:00", "")]);
    const foco = focarData(folha, ONTEM);
    // 04:00 do dia seguinte = 16 h + 4 h = 20 h certas (1200 min): ainda se grava
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, em(2026, 11, 25, 4, 0))).toEqual({ tipo: "direto", criaLinha: false });
    // 04:01 = 1201 min: já não
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, em(2026, 11, 25, 4, 1))).toEqual({ tipo: "pedir_hora", motivo: "turno_longo", minutos: 1201 });
    // 10:00 = 26 h = 1560 min
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, em(2026, 11, 25, 10, 0))).toEqual({ tipo: "pedir_hora", motivo: "turno_longo", minutos: 1560 });
    expect(aplicarRegisto(folha, foco, { tipo: "saida" }, ctx(em(2026, 11, 25, 10, 0)))).toBeNull();
  });

  it("antes da hora de início não se escreve: o motor leria quase 24 h de turno", () => {
    // Início às 09:00 (escrito à mão); "Saída agora" às 08:30 do mesmo dia.
    // Escrito tal e qual, 08:30 < 09:00 era lido como dia seguinte: 23 h 30.
    const folha = publicidade([dia(HOJE, "09:00", "")]);
    const agora = em(2026, 11, 25, 8, 30);
    expect(duracaoMin("09:00", "08:30")).toBe(1410); // o que ficava na folha
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, agora)).toEqual({ tipo: "pedir_hora", motivo: "antes_da_entrada", minutos: -30 });
    expect(aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, ctx(agora))).toBeNull();
  });

  it("no mesmo minuto da Entrada não é um dia de trabalho", () => {
    const folha = publicidade([dia(HOJE, "08:12", "")]);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, em(2026, 11, 25, 8, 12, 50))).toEqual({ tipo: "impedido", motivo: "duracao_zero" });
  });

  it("sempre que se pode gravar, o motor conta exatamente os minutos passados desde a Entrada", () => {
    // Entrada no dia 24 a várias horas; Saída N minutos depois (até 20 h = 1200 min)
    for (const [h, mi] of [[0, 5], [8, 0], [13, 30], [23, 55]] as const) {
      const inicio = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
      const folha = publicidade([dia(ONTEM, inicio, "")]);
      const foco = focarData(folha, ONTEM);
      for (const passados of [1, 59, 600, 1199, 1200]) {
        const agora = em(2026, 11, 24, h, mi + passados);
        expect(classificarRegisto(folha, foco, { tipo: "saida" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
        const e = aplicarRegisto(folha, foco, { tipo: "saida" }, ctx(agora))!;
        expect(calcProject(e.projeto).calc[0].HT_min).toBe(passados);
        expect(resumoDaLinha(e.linha, 0, false).duracaoMin).toBe(passados);
      }
      for (const passados of [1201, 1440, 2000, 3000]) {
        const agora = em(2026, 11, 24, h, mi + passados);
        expect(classificarRegisto(folha, foco, { tipo: "saida" }, agora)).toEqual({ tipo: "pedir_hora", motivo: "turno_longo", minutos: passados });
        expect(aplicarRegisto(folha, foco, { tipo: "saida" }, ctx(agora))).toBeNull();
      }
    }
  });
});

/* ───────────────────────── Perguntas antes de escrever ───────────────────────── */

describe("o que pergunta antes de escrever", () => {
  const agora = em(2026, 11, 25, 8, 12);

  it("linha só com as horas por omissão: escreve sem perguntar (Entrada e Saída)", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, agora).tipo).toBe("direto");
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, em(2026, 11, 25, 19, 30)).tipo).toBe("direto");
    // no cinema as horas por omissão são 08:00–19:00
    const semana = cinema("2026-11-23");
    expect(classificarRegisto(semana, focarData(semana, HOJE), { tipo: "entrada" }, agora).tipo).toBe("direto");
  });

  it("08:00–18:00 numa folha de CINEMA não são as horas por omissão: foram escritas à mão", () => {
    const semana = cinema("2026-11-23");
    semana.dias[2] = { ...semana.dias[2], fim: "18:00" };
    expect(classificarRegisto(semana, focarData(semana, HOJE), { tipo: "entrada" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "substituir", inicio: "08:00", fim: "18:00" }],
    });
  });

  it("horas escritas à mão na folha (sem marca): 'Este dia já tem 09:00–20:00 na folha. Substituir?'", () => {
    const folha = publicidade([dia(HOJE, "09:00", "20:00")]);
    const pergunta = { tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "substituir", inicio: "09:00", fim: "20:00" }] };
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, agora)).toEqual(pergunta);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, em(2026, 11, 25, 20, 30))).toEqual(pergunta);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "manual", inicio: "09:00", fim: "21:00" }, agora)).toEqual(pergunta);
  });

  it("voltar a marcar uma Saída já marcada pergunta", () => {
    const folha = publicidade([dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "a", saidaEm: "b" } })]);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, em(2026, 11, 25, 20, 5))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "saida_ja_marcada", fim: "19:47" }],
    });
  });

  it("voltar a marcar a Entrada (que apagava a Saída) pergunta", () => {
    const completa = publicidade([dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "a", saidaEm: "b" } })]);
    expect(classificarRegisto(completa, focarData(completa, HOJE), { tipo: "entrada" }, em(2026, 11, 25, 20, 5))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "08:12", fim: "19:47" }],
    });
    const aberta = publicidade([dia(HOJE, "08:12", "", { registo: { entradaEm: "a" } })]);
    expect(classificarRegisto(aberta, focarData(aberta, HOJE), { tipo: "entrada" }, em(2026, 11, 25, 9, 0))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "08:12", fim: "" }],
    });
  });

  it("horas por omissão que o registo rápido escreveu (têm marca) já não se substituem sem perguntar", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00", { registo: { entradaEm: "a", saidaEm: "b" } })]);
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, em(2026, 11, 25, 18, 30)).tipo).toBe("confirmar");
  });

  it("publicidade, dia de outro mês: 'Esta folha é de 10/2026. Acrescentar o dia 25/11/2026?'", () => {
    const folha = publicidade([dia("2026-10-30", "08:00", "18:00")], { projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 10, ano: 2026 } });
    expect(classificarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: true, confirmacoes: [{ tipo: "outro_mes", data: HOJE, mes: 10, ano: 2026 }],
    });
    // o mesmo mês de outro ano também é outro mês
    const outroAno = publicidade([dia("2025-11-20", "08:00", "18:00")], { projeto: { titulo: "", filme: "", produtora: "", mes: 11, ano: 2025 } });
    expect(classificarRegisto(outroAno, focarData(outroAno, HOJE), { tipo: "entrada" }, agora).tipo).toBe("confirmar");
  });

  it("cinema: um dia fora da semana nunca cria linha", () => {
    const semana = cinema("2026-11-16"); // 16 a 22/11
    const foco = focarData(semana, HOJE); // 25/11 não é desta semana
    expect(foco.estado).toBe("falta");
    for (const acao of [{ tipo: "entrada" }, { tipo: "saida" }, { tipo: "manual", inicio: "08:00", fim: "19:00" }] as const) {
      expect(classificarRegisto(semana, foco, acao, agora)).toEqual({ tipo: "impedido", motivo: "fora_da_semana" });
      expect(aplicarRegisto(semana, foco, acao, ctx(agora))).toBeNull();
    }
  });

  it("acerto à mão: horas inválidas, saída sem entrada, duração zero, sem alteração", () => {
    const folha = publicidade([dia(HOJE, "08:12", "", { registo: { entradaEm: "a" } })]);
    const foco = focarData(folha, HOJE);
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "8:12", fim: "" }, agora)).toEqual({ tipo: "impedido", motivo: "hora_invalida" });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:12", fim: "25:00" }, agora)).toEqual({ tipo: "impedido", motivo: "hora_invalida" });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "", fim: "19:00" }, agora)).toEqual({ tipo: "impedido", motivo: "falta_entrada" });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:12", fim: "08:12" }, agora)).toEqual({ tipo: "impedido", motivo: "duracao_zero" });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:12", fim: "" }, agora)).toEqual({ tipo: "impedido", motivo: "sem_alteracao" });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:00", fim: "19:30" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
    // sem linha e sem horas: nada a criar
    expect(classificarRegisto(folha, focarData(folha, ONTEM), { tipo: "manual", inicio: "", fim: "" }, agora)).toEqual({ tipo: "impedido", motivo: "sem_alteracao" });
  });

  it("acerto à mão: só o campo que muda ganha a marca; apagar uma hora tira a marca dela", () => {
    const folha = publicidade([dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } })]);
    const foco = focarData(folha, HOJE);
    const agora2 = em(2026, 11, 25, 21, 0);
    // corrigir só a saída
    const a = aplicarRegisto(folha, foco, { tipo: "manual", inicio: "08:12", fim: "20:00" }, ctx(agora2))!;
    expect(a.linha).toMatchObject({ inicio: "08:12", fim: "20:00", registo: { entradaEm: "E", saidaEm: agora2.toISOString() } });
    // reabrir o turno (apagar a saída)
    const b = aplicarRegisto(folha, foco, { tipo: "manual", inicio: "08:12", fim: "" }, ctx(agora2))!;
    expect(b.linha.fim).toBe("");
    expect(b.linha.registo).toEqual({ entradaEm: "E" });
    // apagar as DUAS numa folha de publicidade já não se pode (revisão de 25/11):
    // a linha sem horas ficava "por registar" no ecrã e o motor pagava-lhe o dia
    // inteiro — tirar um dia é na folha
    const apagar = { tipo: "manual", inicio: "", fim: "" } as const;
    expect(classificarRegisto(folha, foco, apagar, agora2)).toEqual({ tipo: "impedido", motivo: "apagar_na_folha" });
    expect(aplicarRegisto(folha, foco, apagar, ctx(agora2))).toBeNull();
    // no cinema continua a poder-se (um dia sem horas vale 0 €), e a linha fica sem a chave da marca
    const semana = cinema("2026-11-23");
    semana.dias[2] = { ...semana.dias[2], inicio: "08:12", fim: "19:47", registo: { entradaEm: "E", saidaEm: "S" } };
    const c = aplicarRegisto(semana, focarData(semana, HOJE), apagar, ctx(agora2))!;
    expect(c.linha.inicio).toBe("");
    expect(c.linha.fim).toBe("");
    expect("registo" in c.linha).toBe(false);
  });

  it("um 'dia sem trabalho' e a folha de exemplo não se escrevem por aqui", () => {
    const off = publicidade([dia(HOJE, "08:00", "18:00", { diaSemTrabalho: true })]);
    expect(classificarRegisto(off, focarData(off, HOJE), { tipo: "entrada" }, agora)).toEqual({ tipo: "impedido", motivo: "dia_sem_trabalho" });
    const exemplo = publicidade(
      HORAS_EXEMPLO.map(([i, f], n) => dia(andarData(HOJE, n - 3), i, f)),
      { exemplo: true, projeto: { titulo: "Exemplo — Spot", filme: "Exemplo — Spot", produtora: "", mes: 11, ano: 2026 } }
    );
    expect(classificarRegisto(exemplo, focarData(exemplo, HOJE), { tipo: "entrada" }, agora)).toEqual({ tipo: "impedido", motivo: "exemplo" });
    expect(aplicarRegisto(exemplo, focarData(exemplo, HOJE), { tipo: "entrada" }, ctx(agora))).toBeNull();
  });
});

/* ───────────────────────── Folga e feriado ───────────────────────── */

describe("cinema: folga e feriado nunca são mexidos", () => {
  it("folga sem horas: pergunta (passa a ser paga a dobrar) e a linha continua folga", () => {
    const semana = cinema("2026-11-16"); // sábado 21/11 = folga
    const sabado = em(2026, 11, 21, 8, 5);
    const foco = focarData(semana, "2026-11-21");
    expect(foco).toEqual({ data: "2026-11-21", indice: 5, estado: "linha" });
    expect(classificarRegisto(semana, foco, { tipo: "entrada" }, sabado)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "folga", data: "2026-11-21" }],
    });
    // antes: descanso, 0 €
    expect(calcProject(semana).calc[5]).toMatchObject({ totalDia: 0, descanso: true });

    const e1 = aplicarRegisto(semana, foco, { tipo: "entrada" }, ctx(sabado))!;
    expect(e1.linha.folga).toBe(true);
    expect(e1.linha.feriado).toBeUndefined();
    expect(e1.linha.descricao).toBe("FOLGA");
    // a Saída já não pergunta outra vez pela folga
    const fim = em(2026, 11, 21, 18, 5);
    expect(classificarRegisto(e1.projeto, foco, { tipo: "saida" }, fim)).toEqual({ tipo: "direto", criaLinha: false });
    const e2 = aplicarRegisto(e1.projeto, foco, { tipo: "saida" }, ctx(fim))!;
    expect(e2.linha).toMatchObject({ folga: true, inicio: "08:05", fim: "18:05" });
    // depois: folga trabalhada, a dobrar — 1250 € ÷ 5 dias = 250 € × 2 = 500 € (10 h, sem extras)
    expect(calcProject(e2.projeto).calc[5]).toMatchObject({ salarioDia: 500, totalDia: 500, dobra: 2, descanso: false });
    // as outras linhas da semana são as mesmas
    e2.projeto.dias.forEach((d, i) => { if (i !== 5) expect(d).toBe(semana.dias[i]); });
  });

  it("acerto à mão numa folga sem horas também pergunta", () => {
    const semana = cinema("2026-11-16");
    expect(classificarRegisto(semana, focarData(semana, "2026-11-22"), { tipo: "manual", inicio: "09:00", fim: "13:00" }, em(2026, 11, 23, 9, 0))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "folga", data: "2026-11-22" }],
    });
  });

  it("feriado: a Entrada e a Saída não lhe tocam", () => {
    const semana = cinema("2026-12-07"); // terça 8/12 nasce com feriado: true
    expect(semana.dias[1].feriado).toBe(true);
    const foco = focarData(semana, "2026-12-08");
    const e1 = aplicarRegisto(semana, foco, { tipo: "entrada" }, ctx(em(2026, 12, 8, 8, 5)))!;
    expect(e1.linha.feriado).toBe(true);
    expect(e1.linha.folga).toBeUndefined();
    const e2 = aplicarRegisto(e1.projeto, foco, { tipo: "saida" }, ctx(em(2026, 12, 8, 19, 5)))!;
    expect(e2.linha).toMatchObject({ feriado: true, inicio: "08:05", fim: "19:05" });
    // um feriado desligado à mão na folha também fica desligado
    const semFeriado = cinema("2026-12-07");
    semFeriado.dias[1] = { ...semFeriado.dias[1], feriado: undefined };
    const e3 = aplicarRegisto(semFeriado, foco, { tipo: "entrada" }, ctx(em(2026, 12, 8, 8, 5)))!;
    expect(e3.linha.feriado).toBeUndefined();
  });
});

/* ───────────────────────── Encontrar a linha ───────────────────────── */

describe("encontrar a linha que o ecrã mostrou", () => {
  it("duas linhas com a mesma data: pela data é ambíguo (não se escreve), pelo índice é exato", () => {
    // um dia duplicado no editor ("ws:dupDay") fica com a mesma data
    const folha = publicidade([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "08:00", "13:00"), dia(HOJE, "14:00", "20:00")]);
    const agora = em(2026, 11, 25, 20, 30);
    const porData = focarData(folha, HOJE);
    expect(porData).toEqual({ data: HOJE, indice: null, estado: "varias" });
    expect(refDoFoco(folha, porData)).toBeNull();
    expect(classificarRegisto(folha, porData, { tipo: "saida" }, agora)).toEqual({ tipo: "impedido", motivo: "varias_linhas" });
    expect(aplicarRegisto(folha, porData, { tipo: "saida" }, ctx(agora))).toBeNull();

    // tocar na segunda linha do dia: alvo exato
    const porLinha = focarLinha(folha, 2)!;
    expect(porLinha).toEqual({ data: HOJE, indice: 2, estado: "linha" });
    const ref = refDoFoco(folha, porLinha)!;
    expect(localizarLinha(folha.dias, ref)).toEqual({ estado: "ok", foco: porLinha });
    // e a primeira também, pelo seu índice
    expect(localizarLinha(folha.dias, refDoFoco(folha, focarLinha(folha, 1)!)!)).toEqual({ estado: "ok", foco: { data: HOJE, indice: 1, estado: "linha" } });
    expect(focarLinha(folha, 9)).toBeNull();
  });

  it("(a escrita numa das duas linhas só mexe nessa)", () => {
    const folha = publicidade([dia(HOJE, "08:00", "13:00"), dia(HOJE, "14:00", "", { registo: { entradaEm: "E" } })]);
    const agora = em(2026, 11, 25, 20, 30);
    const e = aplicarRegisto(folha, focarLinha(folha, 1)!, { tipo: "saida" }, ctx(agora))!;
    expect(e.indice).toBe(1);
    expect(e.projeto.dias[0]).toBe(folha.dias[0]);
    expect(e.projeto.dias[1].fim).toBe("20:30");
  });

  it("com duas linhas da mesma data, se o índice já não bate certo não se adivinha", () => {
    const folha = publicidade([dia(HOJE, "08:00", "13:00"), dia(HOJE, "14:00", "20:00")]);
    const ref = refDoFoco(folha, focarLinha(folha, 1)!)!;
    // entretanto entrou uma linha antes (outro aparelho): os índices andaram
    const depois = [dia(ONTEM, "08:00", "18:00"), ...folha.dias];
    expect(localizarLinha(depois, ref)).toEqual({ estado: "alterado", motivo: "linha_ambigua" });
  });

  it("a linha mudou entretanto (outra hora de fim): alterado", () => {
    const folha = publicidade([dia(HOJE, "08:12", "")]);
    const ref = refDoFoco(folha, focarData(folha, HOJE))!;
    expect(localizarLinha([dia(HOJE, "08:12", "19:00")], ref)).toEqual({ estado: "alterado", motivo: "linha_mudou" });
    expect(localizarLinha([dia(HOJE, "08:12", "", { folga: true })], ref)).toEqual({ estado: "alterado", motivo: "linha_mudou" });
    expect(localizarLinha([dia(HOJE, "08:12", "", { registo: { entradaEm: "x" } })], ref)).toEqual({ estado: "alterado", motivo: "linha_mudou" });
    // desapareceu
    expect(localizarLinha([dia(ONTEM, "08:12", "")], ref)).toEqual({ estado: "alterado", motivo: "linha_mudou" });
  });

  it("a linha só mudou de sítio (entrou outra antes) e é a única com a data: encontra-a", () => {
    const folha = publicidade([dia(HOJE, "08:12", "")]);
    const ref = refDoFoco(folha, focarData(folha, HOJE))!;
    expect(localizarLinha([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "08:12", "")], ref)).toEqual({
      estado: "ok", foco: { data: HOJE, indice: 1, estado: "linha" },
    });
  });

  it("o que o registo não toca (descrição, ajudas, pago) não conta como mudança", () => {
    const folha = publicidade([dia(HOJE, "08:12", "")]);
    const ref = refDoFoco(folha, focarData(folha, HOJE))!;
    const mexida = dia(HOJE, "08:12", "", { descricao: "Rodagem ext.", ajRefeicao: 15, pago: true });
    expect(localizarLinha([mexida], ref).estado).toBe("ok");
    expect(impressaoDaLinha(mexida)).toBe(impressaoDaLinha(folha.dias[0]));
  });

  it("sem linha no ecrã: só serve se continuar a não haver nenhuma com essa data", () => {
    const ref = { data: HOJE, indice: null };
    expect(localizarLinha([dia(ONTEM, "08:00", "18:00")], ref)).toEqual({ estado: "ok", foco: { data: HOJE, indice: null, estado: "falta" } });
    expect(localizarLinha([dia(HOJE, "08:00", "18:00")], ref)).toEqual({ estado: "alterado", motivo: "linha_apareceu" });
  });
});

/* ───────────────────────── Anular ───────────────────────── */

describe("Anular", () => {
  it("repõe a linha exatamente como era", () => {
    const folha = publicidade([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "09:00", "20:00", { descricao: "Rodagem", ajRefeicao: 15 })]);
    const agora = em(2026, 11, 25, 8, 12);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(agora))!;
    expect(e.projeto.dias[1]).not.toEqual(folha.dias[1]);
    const a = aplicarAnulacao(e.projeto, e.anular);
    expect(a.estado).toBe("ok");
    if (a.estado !== "ok") return;
    expect(a.projeto.dias).toEqual(folha.dias);
    expect("registo" in a.projeto.dias[1]).toBe(false);
    expect(JSON.stringify(a.projeto.dias)).toBe(JSON.stringify(folha.dias));
  });

  it("tira a linha que a escrita criou", () => {
    const folha = publicidade([dia("2026-11-23", "08:00", "19:00"), dia("2026-11-27", "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 7, 58)))!;
    expect(e.projeto.dias).toHaveLength(3);
    const a = aplicarAnulacao(e.projeto, e.anular);
    expect(a.estado).toBe("ok");
    if (a.estado !== "ok") return;
    expect(a.projeto.dias).toEqual(folha.dias);
  });

  it("anular a Saída volta ao turno aberto, com a marca da Entrada intacta", () => {
    const folha = publicidade([dia(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 19, 47)))!;
    const a = aplicarAnulacao(e.projeto, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(a.projeto.dias[0]).toEqual(folha.dias[0]);
    expect(turnoAberto(a.projeto.dias[0])).toBe(true);
  });

  it("se a linha já não está como ficou escrita, não anula por cima", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 8, 12)))!;
    // alguém marcou entretanto a saída na folha
    const mexida = { ...e.projeto, dias: [{ ...e.projeto.dias[0], fim: "19:00" }] };
    expect(aplicarAnulacao(mexida, e.anular)).toEqual({ estado: "alterado" });
    // ou mudou outro campo qualquer da linha (repor a anterior apagava-o)
    const descricao = { ...e.projeto, dias: [{ ...e.projeto.dias[0], descricao: "Rodagem" }] };
    expect(aplicarAnulacao(descricao, e.anular)).toEqual({ estado: "alterado" });
    // ou a linha foi apagada
    expect(aplicarAnulacao({ ...e.projeto, dias: [dia(ONTEM, "08:00", "18:00")] }, e.anular)).toEqual({ estado: "alterado" });
  });

  it("a linha mudou de sítio mas continua igual: anula na mesma", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 8, 12)))!;
    const comOutra = { ...e.projeto, dias: [dia(ONTEM, "08:00", "18:00"), ...e.projeto.dias] };
    const a = aplicarAnulacao(comOutra, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(a.indice).toBe(1);
    expect(a.projeto.dias).toEqual([comOutra.dias[0], folha.dias[0]]);
  });

  it("ler a folha do armazenamento (chaves a undefined, outra ordem) não impede o anular", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 8, 12)))!;
    const { descricao, ...resto } = e.projeto.dias[0];
    const relida = { ...e.projeto, dias: [{ ...resto, descricao, cont: undefined } as Dia] };
    expect(aplicarAnulacao(relida, e.anular).estado).toBe("ok");
  });

  it("a única linha de uma folha não se tira", () => {
    const folha = publicidade([dia(ONTEM, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 8, 12)))!;
    const soEla = { ...e.projeto, dias: [e.projeto.dias[e.indice]] };
    expect(aplicarAnulacao(soEla, e.anular)).toEqual({ estado: "alterado" });
  });
});

/* ───────────────────────── Que folhas, que folha ───────────────────────── */

describe("as folhas onde se pode registar", () => {
  const minha = publicidade([dia(HOJE, "08:00", "18:00")], { id: "minha", updatedAt: "2026-11-20T10:00:00.000Z" });
  const antiga = publicidade([dia(HOJE, "08:00", "18:00")], { id: "antiga", profileId: undefined, updatedAt: "2026-11-01T10:00:00.000Z" });
  const deOutro = publicidade([dia(HOJE, "08:00", "18:00")], { id: "outro", profileId: "perfil-2", updatedAt: "2026-11-24T10:00:00.000Z" });
  const arquivada = publicidade([dia(HOJE, "08:00", "18:00")], { id: "arq", updatedAt: "2026-11-23T10:00:00.000Z" });
  const exemplo = publicidade(
    HORAS_EXEMPLO.map(([i, f], n) => dia(andarData(HOJE, n - 3), i, f)),
    { id: "ex", exemplo: true, updatedAt: "2026-11-25T07:00:00.000Z", projeto: { titulo: "Exemplo — Spot", filme: "Exemplo — Spot", produtora: "", mes: 11, ano: 2026 } }
  );
  // a folha de exemplo usada a sério (com outro nome) já é uma folha como as outras
  const exemploUsado = { ...exemplo, id: "exu", updatedAt: "2026-11-10T10:00:00.000Z", projeto: { ...exemplo.projeto, titulo: "Spot Vodafone" } };
  const todas = [antiga, deOutro, exemplo, arquivada, minha, exemploUsado];

  it("nunca a folha de exemplo, as de outro perfil nem as arquivadas", () => {
    const c = folhasCandidatas(todas, { perfilId: "perfil-1", arquivadas: ["arq"] });
    expect(c.map((p) => p.id)).toEqual(["minha", "exu", "antiga"]);
  });

  it("folhas antigas sem perfil contam como do perfil ativo; sem perfil ativo contam todas (menos exemplo e arquivadas)", () => {
    expect(folhasCandidatas(todas, { perfilId: "perfil-2", arquivadas: ["arq"] }).map((p) => p.id)).toEqual(["outro", "antiga"]);
    expect(folhasCandidatas(todas, { perfilId: "", arquivadas: ["arq"] }).map((p) => p.id)).toEqual(["outro", "minha", "exu", "antiga"]);
  });

  it("por ordem de uso: a última gravação ou a última vez que foi escolhida em /hoje", () => {
    // "antiga" foi gravada a 1/11 mas escolhida em /hoje a 24/11 → passa para a frente
    const escolha = { id: "antiga", em: "2026-11-24T20:00:00.000Z" };
    expect(usadaEm(antiga, escolha)).toBe(Date.parse("2026-11-24T20:00:00.000Z"));
    expect(usadaEm(minha, escolha)).toBe(Date.parse("2026-11-20T10:00:00.000Z"));
    expect(folhasCandidatas(todas, { perfilId: "perfil-1", arquivadas: ["arq"], escolha }).map((p) => p.id)).toEqual(["antiga", "minha", "exu"]);
    // uma gravação mais recente do que a escolha volta a ganhar
    const editada = { ...minha, updatedAt: "2026-11-25T07:30:00.000Z" };
    expect(folhasCandidatas([antiga, editada], { perfilId: "perfil-1", escolha }).map((p) => p.id)).toEqual(["minha", "antiga"]);
  });

  it("sem folhas nenhumas (só a de exemplo e arquivadas): lista vazia e alvo nulo", () => {
    const c = folhasCandidatas([exemplo, arquivada], { perfilId: "perfil-1", arquivadas: ["arq"] });
    expect(c).toEqual([]);
    expect(alvoPorOmissao({ candidatas: c, agora: em(2026, 11, 25, 9, 0) })).toBeNull();
  });
});

describe("a folha e o dia com que /hoje abre", () => {
  const agora = em(2026, 11, 25, 9, 0);
  // candidatas já por ordem de uso: A (a última usada), B, C
  const A = publicidade([dia("2026-11-23", "08:00", "18:00"), dia(HOJE, "08:00", "18:00")], { id: "A" });
  const B = publicidade([dia(ONTEM, "08:00", "", { registo: { entradaEm: "E" } })], { id: "B" });
  const C = publicidade([dia("2026-11-20", "08:00", "18:00")], { id: "C" });

  it("sem turno aberto: a última usada, no dia de hoje", () => {
    expect(alvoPorOmissao({ candidatas: [A, C], agora })).toEqual({ projetoId: "A", foco: { data: HOJE, indice: 1, estado: "linha" }, origem: "ultima_usada" });
    // sem linha para hoje nessa folha: "falta" (publicidade cria-a ao escrever)
    expect(alvoPorOmissao({ candidatas: [C, A], agora })).toEqual({ projetoId: "C", foco: { data: HOJE, indice: null, estado: "falta" }, origem: "ultima_usada" });
  });

  it("um turno aberto de ontem ganha à última usada: essa folha e essa linha", () => {
    expect(alvoPorOmissao({ candidatas: [A, B, C], agora })).toEqual({ projetoId: "B", foco: { data: ONTEM, indice: 0, estado: "linha" }, origem: "turno_aberto" });
  });

  it("com dois turnos abertos, o mais recente (o de hoje antes do de ontem; no mesmo dia, o que começou mais tarde)", () => {
    const D = publicidade([dia(HOJE, "07:00", "")], { id: "D" });
    expect(alvoPorOmissao({ candidatas: [A, B, D], agora })!.projetoId).toBe("D");
    const E = publicidade([dia(HOJE, "08:30", "")], { id: "E" });
    expect(turnosAbertos([A, B, D, E], agora)).toEqual([
      { projetoId: "E", indice: 0, data: HOJE, inicio: "08:30" },
      { projetoId: "D", indice: 0, data: HOJE, inicio: "07:00" },
      { projetoId: "B", indice: 0, data: ONTEM, inicio: "08:00" },
    ]);
  });

  it("um turno aberto de anteontem já não é um turno em curso", () => {
    const velho = publicidade([dia("2026-11-23", "08:00", "")], { id: "V" });
    expect(turnosAbertos([velho], agora)).toEqual([]);
    expect(alvoPorOmissao({ candidatas: [A, velho], agora })!.origem).toBe("ultima_usada");
  });

  it("antes das 06:00: sem turno aberto é hoje (o dia de calendário); com turno aberto de ontem é a linha de ontem", () => {
    const madrugada = em(2026, 11, 25, 3, 0);
    expect(alvoPorOmissao({ candidatas: [A, C], agora: madrugada })!.foco).toEqual({ data: HOJE, indice: 1, estado: "linha" });
    expect(alvoPorOmissao({ candidatas: [A, B], agora: madrugada })).toEqual({ projetoId: "B", foco: { data: ONTEM, indice: 0, estado: "linha" }, origem: "turno_aberto" });
  });

  it("?dia= (do lembrete) muda o dia em foco; um dia inválido é ignorado", () => {
    expect(alvoPorOmissao({ candidatas: [A, C], agora, params: { dia: "2026-11-23" } })).toEqual({ projetoId: "A", foco: { data: "2026-11-23", indice: 0, estado: "linha" }, origem: "ultima_usada" });
    expect(alvoPorOmissao({ candidatas: [A, C], agora, params: { dia: "ontem" } })!.foco.data).toBe(HOJE);
    // com um turno aberto: a folha é a do turno, o dia é o pedido
    expect(alvoPorOmissao({ candidatas: [A, B], agora, params: { dia: HOJE } })).toEqual({ projetoId: "B", foco: { data: HOJE, indice: null, estado: "falta" }, origem: "turno_aberto" });
    // o dia pedido É o do turno aberto: a linha dele
    expect(alvoPorOmissao({ candidatas: [A, B], agora, params: { dia: ONTEM } })!.foco).toEqual({ data: ONTEM, indice: 0, estado: "linha" });
  });

  it("?projeto= escolhe a folha (se for candidata); o turno aberto que conta é o dessa folha", () => {
    expect(alvoPorOmissao({ candidatas: [A, B, C], agora, params: { projeto: "C" } })).toEqual({ projetoId: "C", foco: { data: HOJE, indice: null, estado: "falta" }, origem: "parametro" });
    expect(alvoPorOmissao({ candidatas: [A, B, C], agora, params: { projeto: "B" } })).toEqual({ projetoId: "B", foco: { data: ONTEM, indice: 0, estado: "linha" }, origem: "parametro" });
    // uma folha que não é candidata (apagada, de exemplo, de outro perfil) é ignorada
    expect(alvoPorOmissao({ candidatas: [A, C], agora, params: { projeto: "nao-existe" } })!.projetoId).toBe("A");
  });

  it("várias linhas com a data de hoje: nenhuma é escolhida sozinha", () => {
    const dup = publicidade([dia(HOJE, "08:00", "13:00"), dia(HOJE, "14:00", "20:00")], { id: "dup" });
    expect(alvoPorOmissao({ candidatas: [dup], agora })!.foco).toEqual({ data: HOJE, indice: null, estado: "varias" });
  });

  it("cinema: as folhas que têm o dia (para propor a mudança de folha)", () => {
    const s1 = cinema("2026-11-16", { id: "s1" });
    const s2 = cinema("2026-11-23", { id: "s2" });
    expect(folhasComData([s1, s2, A], HOJE).map((p) => p.id)).toEqual(["s2", "A"]);
    expect(folhasComData([s1], HOJE)).toEqual([]);
  });
});

describe("a folha de exemplo usada a sério", () => {
  it("com outro nome já é uma folha como as outras, e a escrita tira-lhe a marca de exemplo (passa a contar nos totais)", () => {
    const usada = publicidade([dia(HOJE, "08:00", "18:00")], {
      exemplo: true, projeto: { titulo: "Spot Vodafone", filme: "Exemplo — Spot", produtora: "", mes: 11, ano: 2026 },
    });
    const agora = em(2026, 11, 25, 8, 12);
    expect(classificarRegisto(usada, focarData(usada, HOJE), { tipo: "entrada" }, agora).tipo).toBe("direto");
    const e = aplicarRegisto(usada, focarData(usada, HOJE), { tipo: "entrada" }, ctx(agora))!;
    expect("exemplo" in e.projeto).toBe(false);
    expect(e.projeto.projeto.titulo).toBe("Spot Vodafone");
  });
});

describe("uma folha com um turno aberto tem o total provisório", () => {
  it("temTurnoAberto: qualquer linha com início e sem fim (menos os dias sem trabalho)", () => {
    expect(temTurnoAberto(publicidade([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "08:12", "")]))).toBe(true);
    expect(temTurnoAberto(publicidade([dia(ONTEM, "08:00", "18:00"), dia(HOJE, "", "")]))).toBe(false);
    expect(temTurnoAberto(publicidade([dia("2026-10-01", "08:12", "")]))).toBe(true); // de qualquer dia, não só de hoje
    expect(temTurnoAberto(publicidade([dia(HOJE, "08:12", "", { diaSemTrabalho: true })]))).toBe(false);
    expect(temTurnoAberto(cinema("2026-11-23"))).toBe(false);
  });
});

/* ───────────────────────── O que o ecrã mostra ───────────────────────── */

describe("o resumo das linhas de uma folha", () => {
  it("cinema: dias por omissão, folgas por registar, etiquetas de folga e feriado", () => {
    const semana = cinema("2026-12-07");
    const l = linhasDaFolha(semana);
    expect(l).toHaveLength(7);
    expect(l[0]).toMatchObject({ indice: 0, data: "2026-12-07", diaSemana: 1, inicio: "08:00", fim: "19:00", estado: "completo", duracaoMin: 660, porOmissao: true, registado: false, folga: false, feriado: false });
    expect(l[1]).toMatchObject({ data: "2026-12-08", feriado: true });
    expect(l[5]).toMatchObject({ data: "2026-12-12", diaSemana: 6, estado: "por_registar", duracaoMin: null, folga: true, porOmissao: false });
    expect(l[6]).toMatchObject({ data: "2026-12-13", diaSemana: 0, folga: true });
    expect(l[3].impressao).toBe(impressaoDaLinha(semana.dias[3]));
  });

  it("08:00–18:00 só é 'por omissão' na publicidade e sem marca", () => {
    expect(resumoDaLinha(dia(HOJE, "08:00", "18:00"), 0, false).porOmissao).toBe(true);
    expect(resumoDaLinha(dia(HOJE, "08:00", "18:00"), 0, true).porOmissao).toBe(false);
    expect(resumoDaLinha(dia(HOJE, "08:00", "18:00", { registo: { entradaEm: "E" } }), 0, false).porOmissao).toBe(false);
  });

  it("início igual ao fim, ou só o fim: por registar", () => {
    expect(resumoDaLinha(dia(HOJE, "08:00", "08:00"), 0, false).estado).toBe("por_registar");
    expect(resumoDaLinha(dia(HOJE, "", "18:00"), 0, false).estado).toBe("por_registar");
    expect(resumoDaLinha(dia(HOJE, "", ""), 0, false).estado).toBe("por_registar");
  });
});

/* ───────────────────────── A marca nas cópias ───────────────────────── */

describe("a marca do registo rápido", () => {
  it("semRegisto tira a marca e mais nada; sem marca devolve a própria linha", () => {
    const marcada = dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } });
    expect(temRegisto(marcada)).toBe(true);
    const limpa = semRegisto(marcada);
    expect("registo" in limpa).toBe(false);
    expect(limpa).toEqual(dia(HOJE, "08:12", "19:47"));
    expect(temRegisto(limpa)).toBe(false);
    const semMarca = dia(HOJE, "08:00", "18:00");
    expect(semRegisto(semMarca)).toBe(semMarca);
    expect(temRegisto({ registo: {} })).toBe(false);
  });

  it("a cópia de um dia (o que o 'duplicar dia' do editor faz) não se confunde com um dia registado", () => {
    const marcada = dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } });
    const copia: Dia = { ...semRegisto(marcada), pago: false };
    const folha = publicidade([marcada, copia]);
    // a cópia tem horas que não são as por omissão e não tem marca: são "escritas à mão" → pergunta
    const foco: Foco = focarLinha(folha, 1)!;
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, em(2026, 11, 25, 20, 0))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "substituir", inicio: "08:12", fim: "19:47" }],
    });
  });
});
