import { describe, expect, it } from "vitest";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import {
  acabaNoDiaSeguinte,
  andarData,
  duracaoMin,
  focarData,
  focarLinha,
  proximoPasso,
  refocar,
  situacaoDoFoco,
  type Foco,
} from "./registoHoje";

// Registo rápido (/hoje): o que o ECRÃ mostra para o foco — as três contas
// que o ecrã e o cartão da página inicial usam e que não podem viver dentro
// dos componentes (refocar, situacaoDoFoco, proximoPasso).
//
// Calendário: 16/11/2026 é segunda-feira → 21/11 sábado e 22/11 domingo (as
// folgas da semana de 5 dias); 24/11 terça; 25/11 quarta.

const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
  ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
  ...extra,
});

const publicidade = (dias: Dia[]) => ({
  id: "p1",
  projeto: { mes: 11, ano: 2026 },
  dias,
});

// Semana de cinema de 5 dias: segunda a sexta com as horas predefinidas
// (08:00–19:00), sábado e domingo de folga (sem horas).
const cinema = (segunda: string, mexe: (dias: Dia[]) => void = () => {}) => {
  const dias: Dia[] = [];
  for (let i = 0; i < 7; i++) {
    const data = andarData(segunda, i);
    dias.push(i >= 5 ? novaFolga(data, "FOLGA") : novoDia(data, { descricao: "Filmagem", cinema: true, regiaoPT: true }));
  }
  mexe(dias);
  return { id: "c1", formato: "cinema" as const, projeto: { mes: 11, ano: 2026 }, dias };
};

const MARCA = { entradaEm: "2026-11-25T08:12:00.000Z" };

describe("acabaNoDiaSeguinte: o fim antes do início é lido como dia seguinte", () => {
  it("fim depois do início: mesmo dia", () => {
    expect(acabaNoDiaSeguinte("08:00", "19:00")).toBe(false);
    // e a duração é a diferença simples: 19:00 − 08:00 = 11 h = 660 min
    expect(duracaoMin("08:00", "19:00")).toBe(660);
  });

  it("fim antes do início: acaba no dia seguinte, com +24 h na duração", () => {
    expect(acabaNoDiaSeguinte("18:00", "02:30")).toBe(true);
    // 18:00 → 24:00 são 6 h; mais 2 h 30 depois da meia-noite = 8 h 30 = 510 min
    expect(duracaoMin("18:00", "02:30")).toBe(510);
    // o engano que isto existe para mostrar: início 08:00, fim "07:00" = 23 h = 1380 min
    expect(acabaNoDiaSeguinte("08:00", "07:00")).toBe(true);
    expect(duracaoMin("08:00", "07:00")).toBe(1380);
  });

  it("horas iguais ou em falta: não", () => {
    expect(acabaNoDiaSeguinte("08:00", "08:00")).toBe(false);
    expect(acabaNoDiaSeguinte("08:00", "")).toBe(false);
    expect(acabaNoDiaSeguinte("", "02:00")).toBe(false);
  });
});

describe("refocar: o mesmo foco sobre a folha relida", () => {
  const antes = publicidade([dia("2026-11-23", "08:00", "18:00"), dia("2026-11-25", "08:12", "")]);

  it("a linha continua no sítio com a mesma data: fica nela", () => {
    const foco = focarLinha(antes, 1) as Foco;
    // outro aparelho mudou a hora dessa linha: o foco é o mesmo, o ecrã mostra a hora nova
    const depois = publicidade([dia("2026-11-23", "08:00", "18:00"), dia("2026-11-25", "08:30", "")]);
    expect(refocar(depois, foco)).toEqual({ data: "2026-11-25", indice: 1, estado: "linha" });
  });

  it("entrou uma linha antes: segue a data para o índice novo", () => {
    const foco = focarLinha(antes, 1) as Foco;
    // o dia 24 entrou no meio → o dia 25 passou do índice 1 para o 2
    const depois = publicidade([dia("2026-11-23", "08:00", "18:00"), dia("2026-11-24", "09:00", "19:00"), dia("2026-11-25", "08:12", "")]);
    expect(refocar(depois, foco)).toEqual({ data: "2026-11-25", indice: 2, estado: "linha" });
  });

  it("a linha desapareceu: o dia fica em falta", () => {
    const foco = focarLinha(antes, 1) as Foco;
    const depois = publicidade([dia("2026-11-23", "08:00", "18:00")]);
    expect(refocar(depois, foco)).toEqual({ data: "2026-11-25", indice: null, estado: "falta" });
  });

  it("o dia passou a ter duas linhas e a focada mudou de sítio: escolher na lista", () => {
    const foco = focarLinha(antes, 1) as Foco;
    // índice 1 é agora o dia 24; o dia 25 está nos índices 2 e 3 → não se adivinha
    const depois = publicidade([
      dia("2026-11-23", "08:00", "18:00"), dia("2026-11-24", "09:00", "19:00"),
      dia("2026-11-25", "08:12", ""), dia("2026-11-25", "08:12", ""),
    ]);
    expect(refocar(depois, foco)).toEqual({ data: "2026-11-25", indice: null, estado: "varias" });
  });

  it("uma linha ESCOLHIDA entre duas com a mesma data continua escolhida", () => {
    const dupla = publicidade([dia("2026-11-25", "08:00", "12:00"), dia("2026-11-25", "14:00", "")]);
    const foco = focarLinha(dupla, 1) as Foco;
    expect(refocar(dupla, foco)).toEqual({ data: "2026-11-25", indice: 1, estado: "linha" });
  });

  it("o dia estava em falta e apareceu uma linha (criada noutro aparelho): foca-a", () => {
    const foco = focarData(publicidade([dia("2026-11-23", "08:00", "18:00")]), "2026-11-25");
    expect(foco.estado).toBe("falta");
    expect(refocar(antes, foco)).toEqual({ data: "2026-11-25", indice: 1, estado: "linha" });
  });
});

describe("situacaoDoFoco e proximoPasso: o que há para o dia e qual é o passo seguinte", () => {
  const passo = (p: Parameters<typeof situacaoDoFoco>[0], foco: Foco) => {
    const s = situacaoDoFoco(p, foco);
    return { tipo: s.tipo, passo: proximoPasso(s) };
  };

  it("publicidade sem linha para o dia: falta, e o passo é a Entrada (que a cria)", () => {
    const p = publicidade([dia("2026-11-23", "08:00", "18:00")]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "falta", passo: "entrada" });
  });

  it("cinema, dia fora da semana: nunca se cria a linha — só ver", () => {
    const c = cinema("2026-11-16");
    // 25/11 é da semana seguinte (a folha vai de 16/11 a 22/11)
    expect(passo(c, focarData(c, "2026-11-25"))).toEqual({ tipo: "fora_da_semana", passo: "ver" });
  });

  it("várias linhas com a data: só ver (escolhe-se na lista)", () => {
    const p = publicidade([dia("2026-11-25", "08:00", "12:00"), dia("2026-11-25", "14:00", "")]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "varias", passo: "ver" });
  });

  it("linha vazia: Entrada", () => {
    const p = publicidade([dia("2026-11-25", "", "")]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "linha", passo: "entrada" });
  });

  it("linha só com as horas predefinidas do formato, sem marca: ainda é a Entrada", () => {
    // publicidade nasce 08:00–18:00; cinema 08:00–19:00 — ninguém as registou
    const p = publicidade([dia("2026-11-25", "08:00", "18:00")]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "linha", passo: "entrada" });
    const c = cinema("2026-11-23");
    expect(passo(c, focarData(c, "2026-11-25"))).toEqual({ tipo: "linha", passo: "entrada" });
  });

  it("as mesmas horas predefinidas COM a marca do registo: dia feito, só ver", () => {
    const p = publicidade([dia("2026-11-25", "08:00", "18:00", { registo: { ...MARCA, saidaEm: "2026-11-25T18:00:00.000Z" } })]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "linha", passo: "ver" });
  });

  it("Entrada marcada e Saída por marcar: o passo é a Saída", () => {
    const p = publicidade([dia("2026-11-25", "08:12", "", { registo: MARCA })]);
    const s = situacaoDoFoco(p, focarData(p, "2026-11-25"));
    expect(s.tipo === "linha" && s.linha.estado).toBe("em_curso");
    expect(proximoPasso(s)).toBe("saida");
  });

  it("horas escritas à mão na folha (09:00–20:00): dia feito, só ver", () => {
    const p = publicidade([dia("2026-11-25", "09:00", "20:00")]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "linha", passo: "ver" });
  });

  it("cinema, folga sem horas: só ver — não se sugere uma entrada num dia de descanso", () => {
    const c = cinema("2026-11-16");
    // 21/11 é o sábado da semana: folga, sem horas
    const s = situacaoDoFoco(c, focarData(c, "2026-11-21"));
    expect(s.tipo === "linha" && s.linha.folga && s.linha.estado).toBe("por_registar");
    expect(proximoPasso(s)).toBe("ver");
  });

  it("cinema, folga com a Entrada já marcada: falta a Saída", () => {
    const c = cinema("2026-11-16", (dias) => {
      dias[5] = { ...dias[5], inicio: "09:00", registo: MARCA };
    });
    expect(passo(c, focarData(c, "2026-11-21"))).toEqual({ tipo: "linha", passo: "saida" });
  });

  it("linha marcada 'dia sem trabalho': só ver (o motor ignora as horas dela)", () => {
    const p = publicidade([dia("2026-11-25", "", "", { diaSemTrabalho: true })]);
    expect(passo(p, focarData(p, "2026-11-25"))).toEqual({ tipo: "linha", passo: "ver" });
  });
});
