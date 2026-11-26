import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { avisoTurnoAbertoNoPdf } from "../ui/hojeTexto";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import {
  alvoPorOmissao,
  andarData,
  anulacaoReabreDia,
  aplicarRegisto,
  classificarRegisto,
  entradaPorOmissao,
  focarData,
  folhasCandidatas,
  necessidadeDoRegisto,
} from "./registoHoje";

// Registo rápido (/hoje), correções de 25/11/2026 — as contas puras:
//   • a Saída marcada num dia cuja Entrada é só a hora com que a folha nasce
//     pergunta primeiro (necessidadeDoRegisto);
//   • uma folha marcada como PAGA nunca é alvo;
//   • anular a escrita que tinha completado o dia volta a deixá-lo por registar
//     para o lembrete diário (anulacaoReabreDia);
//   • exportar o PDF com um turno aberto diz qual é o dia, nas 9 línguas.
// Hora LOCAL do aparelho, como em registoHoje.test.ts. 25/11/2026 é quarta-feira;
// a semana de cinema usada é a de segunda 23/11.

const em = (ano: number, mes: number, d: number, h: number, mi: number, s = 0) => new Date(ano, mes - 1, d, h, mi, s);
const HOJE = "2026-11-25";
const ONTEM = "2026-11-24";

const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
  ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
  ...extra,
});

function publicidade(dias: Dia[], extra: Record<string, unknown> = {}) {
  return {
    id: "p1",
    profileId: "perfil-1",
    updatedAt: "2026-11-24T18:00:00.000Z",
    projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 11, ano: 2026 },
    dias,
    ...extra,
  };
}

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
    projeto: { titulo: "Longa", filme: "", produtora: "", mes: 11, ano: 2026 },
    dias,
    ...extra,
  };
}

const ctx = (agora: Date) => ({ agora, descricao: "Filmagem", regiaoPT: true });
const direto = { tipo: "direto", criaLinha: false };
const pergunta = (inicio: string) => ({ tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_por_omissao", inicio }] });

/* ───────────────────────── A Entrada que ninguém marcou ───────────────────────── */

describe("Saída agora num dia cuja Entrada é só a hora com que a folha nasce", () => {
  const as1947 = em(2026, 11, 25, 19, 47);

  it("linha que nasceu com 08:00–18:00 e ninguém registou: 'A Entrada deste dia está como 08:00… Está certa?'", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, as1947)).toEqual(pergunta("08:00"));
  });

  it("linha só com o início de nascença (08:00, sem Saída e sem marca de Entrada): também pergunta", () => {
    const folha = publicidade([dia(HOJE, "08:00", "")]);
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, as1947)).toEqual(pergunta("08:00"));
    // uma marca só de Saída (ficou de uma Saída apagada no acerto) não é uma Entrada marcada
    const soSaida = publicidade([dia(HOJE, "08:00", "", { registo: { saidaEm: "S" } })]);
    expect(necessidadeDoRegisto(soSaida, focarData(soSaida, HOJE), { tipo: "saida" }, as1947)).toEqual(pergunta("08:00"));
  });

  it("cinema: as horas de nascença são 08:00–19:00 e a pergunta é a mesma", () => {
    const semana = cinema("2026-11-23");
    expect(semana.dias[2]).toMatchObject({ data: HOJE, inicio: "08:00", fim: "19:00" });
    expect(necessidadeDoRegisto(semana, focarData(semana, HOJE), { tipo: "saida" }, as1947)).toEqual(pergunta("08:00"));
  });

  it("com a Entrada marcada pelo registo rápido não há nada a perguntar — nem às 08:00 em ponto", () => {
    const folha = publicidade([dia(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]);
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, as1947)).toEqual(direto);
    const emPonto = publicidade([dia(HOJE, "08:00", "", { registo: { entradaEm: "E" } })]);
    expect(necessidadeDoRegisto(emPonto, focarData(emPonto, HOJE), { tipo: "saida" }, as1947)).toEqual(direto);
  });

  it("um início escrito à mão que não é o de nascença (09:00) grava com um toque", () => {
    const folha = publicidade([dia(HOJE, "09:00", "")]);
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, as1947)).toEqual(direto);
  });

  it("o que já tinha a sua pergunta, ou não se pode gravar, fica como estava", () => {
    // horas escritas à mão (08:00–20:00): a pergunta é a que mostra as horas que lá estão
    const aMao = publicidade([dia(HOJE, "08:00", "20:00")]);
    const substituir = { tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "substituir", inicio: "08:00", fim: "20:00" }] };
    expect(necessidadeDoRegisto(aMao, focarData(aMao, HOJE), { tipo: "saida" }, em(2026, 11, 25, 20, 30))).toEqual(substituir);
    // a Saída já foi marcada depois de confirmar as 08:00 (marca só de Saída): pergunta pela Saída, não outra vez pela Entrada
    const jaSaiu = publicidade([dia(HOJE, "08:00", "19:47", { registo: { saidaEm: "S" } })]);
    expect(necessidadeDoRegisto(jaSaiu, focarData(jaSaiu, HOJE), { tipo: "saida" }, em(2026, 11, 25, 20, 5))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "saida_ja_marcada", fim: "19:47" }],
    });
    // antes das 08:00 e com mais de 20 h continua a pedir-se a hora (não se pergunta por uma Saída que não se escreve)
    const nascenca = publicidade([dia(HOJE, "08:00", "18:00")]);
    expect(necessidadeDoRegisto(nascenca, focarData(nascenca, HOJE), { tipo: "saida" }, em(2026, 11, 25, 7, 30))).toEqual({
      tipo: "pedir_hora", motivo: "antes_da_entrada", minutos: -30,
    });
    const deOntem = publicidade([dia(ONTEM, "08:00", "")]);
    // 08:00 de ontem → 10:00 de hoje = 26 h = 1560 min
    expect(necessidadeDoRegisto(deOntem, focarData(deOntem, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 10, 0))).toEqual({
      tipo: "pedir_hora", motivo: "turno_longo", minutos: 1560,
    });
    // sem Entrada nenhuma
    const vazia = publicidade([dia(HOJE, "", "")]);
    expect(necessidadeDoRegisto(vazia, focarData(vazia, HOJE), { tipo: "saida" }, as1947)).toEqual({ tipo: "impedido", motivo: "falta_entrada" });
  });

  it("só a Saída: a Entrada e o acerto à mão são o que classificarRegisto diz", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const foco = focarData(folha, HOJE);
    const as0812 = em(2026, 11, 25, 8, 12);
    for (const acao of [{ tipo: "entrada" }, { tipo: "manual", inicio: "07:30", fim: "19:47" }, { tipo: "manual", inicio: "08:00", fim: "19:47" }] as const) {
      expect(necessidadeDoRegisto(folha, foco, acao, as0812)).toEqual(classificarRegisto(folha, foco, acao, as0812));
      expect(necessidadeDoRegisto(folha, foco, acao, as0812)).toEqual(direto);
    }
    // sem linha para o dia (publicidade): a Saída continua a precisar de uma Entrada
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, as1947)).toEqual({ tipo: "impedido", motivo: "falta_entrada" });
  });

  it("confirmada, a Saída fica escrita e a Entrada continua 08:00 — sem marca de Entrada, que ninguém a marcou", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, ctx(as1947))!;
    expect(e.linha).toMatchObject({ inicio: "08:00", fim: "19:47", registo: { saidaEm: as1947.toISOString() } });
    expect(e.linha.registo?.entradaEm).toBeUndefined();
  });

  it("entradaPorOmissao: o início de nascença do formato, sem marca de Entrada", () => {
    expect(entradaPorOmissao(dia(HOJE, "08:00", "18:00"), false)).toBe(true);
    expect(entradaPorOmissao(dia(HOJE, "08:00", ""), true)).toBe(true);
    expect(entradaPorOmissao(dia(HOJE, "08:00", "", { registo: { saidaEm: "S" } }), false)).toBe(true);
    expect(entradaPorOmissao(dia(HOJE, "08:00", "", { registo: { entradaEm: "E" } }), false)).toBe(false);
    expect(entradaPorOmissao(dia(HOJE, "08:12", ""), false)).toBe(false);
    expect(entradaPorOmissao(dia(HOJE, "", ""), false)).toBe(false);
  });
});

/* ───────────────────────── Folhas pagas ───────────────────────── */

describe("uma folha marcada como paga nunca é alvo do registo rápido", () => {
  const agora = em(2026, 11, 25, 9, 0);
  const aberta = publicidade([dia(HOJE, "08:00", "18:00")], { id: "aberta", updatedAt: "2026-11-20T10:00:00.000Z" });
  // a mais recentemente usada, e até com um turno aberto de hoje — mas paga
  const paga = publicidade([dia(HOJE, "08:12", "", { registo: { entradaEm: "E" } })], { id: "paga", pago: true, updatedAt: "2026-11-25T08:13:00.000Z" });
  const outra = publicidade([dia(ONTEM, "08:00", "18:00")], { id: "outra", pago: false, updatedAt: "2026-11-10T10:00:00.000Z" });

  it("fica fora das candidatas (a lista de folhas do ecrã)", () => {
    expect(folhasCandidatas([paga, aberta, outra], { perfilId: "perfil-1" }).map((p) => p.id)).toEqual(["aberta", "outra"]);
  });

  it("não é a folha por omissão, nem pelo turno aberto que tem, nem pedida no endereço (?projeto=)", () => {
    const candidatas = folhasCandidatas([paga, aberta, outra], { perfilId: "perfil-1" });
    expect(alvoPorOmissao({ candidatas, agora })).toEqual({ projetoId: "aberta", foco: { data: HOJE, indice: 0, estado: "linha" }, origem: "ultima_usada" });
    expect(alvoPorOmissao({ candidatas, agora, params: { projeto: "paga" } })?.projetoId).toBe("aberta");
    // nem por ter sido a última escolhida em /hoje, antes de ser paga
    const escolhida = folhasCandidatas([paga, aberta, outra], { perfilId: "perfil-1", escolha: { id: "paga", em: "2026-11-25T08:50:00.000Z" } });
    expect(escolhida.map((p) => p.id)).toEqual(["aberta", "outra"]);
  });

  it("só folhas pagas: não há onde registar — é o estado 'cria primeiro uma folha'", () => {
    const candidatas = folhasCandidatas([paga, { ...aberta, pago: true }], { perfilId: "perfil-1" });
    expect(candidatas).toEqual([]);
    expect(alvoPorOmissao({ candidatas, agora })).toBeNull();
  });

  it("voltar a pôr a folha 'A Receber' (pago: false) devolve-a às candidatas", () => {
    expect(folhasCandidatas([{ ...paga, pago: false }, aberta], { perfilId: "perfil-1" }).map((p) => p.id)).toEqual(["paga", "aberta"]);
  });
});

/* ───────────────────────── Anular e o lembrete ───────────────────────── */

describe("anular a escrita que completou o dia volta a deixá-lo por registar (para o lembrete)", () => {
  const completa = dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } });
  const soEntrada = dia(HOJE, "08:12", "", { registo: { entradaEm: "E" } });

  it("a Saída anulada volta ao turno aberto: o dia deixa de estar preenchido", () => {
    expect(anulacaoReabreDia({ escrito: completa, anterior: soEntrada }, false)).toBe(true);
  });

  it("a linha criada pela escrita (com as duas horas, no acerto à mão) sai da folha: deixa de estar preenchido", () => {
    expect(anulacaoReabreDia({ escrito: completa, anterior: null }, false)).toBe(true);
  });

  it("a linha volta a estar vazia, ou só com as horas com que a folha nasce: deixa de estar preenchido", () => {
    expect(anulacaoReabreDia({ escrito: completa, anterior: dia(HOJE, "", "") }, false)).toBe(true);
    expect(anulacaoReabreDia({ escrito: dia(HOJE, "08:00", "19:47", { registo: { saidaEm: "S" } }), anterior: dia(HOJE, "08:00", "18:00") }, false)).toBe(true);
    // cinema: de nascença são 08:00–19:00
    expect(anulacaoReabreDia({ escrito: completa, anterior: dia(HOJE, "08:00", "19:00") }, true)).toBe(true);
  });

  it("a linha volta a umas horas completas que alguém escreveu: o dia continua preenchido", () => {
    // escritas à mão na folha
    expect(anulacaoReabreDia({ escrito: completa, anterior: dia(HOJE, "09:00", "20:00") }, false)).toBe(false);
    // 08:00–18:00 numa folha de cinema não são as de nascença: foram escritas
    expect(anulacaoReabreDia({ escrito: completa, anterior: dia(HOJE, "08:00", "18:00") }, true)).toBe(false);
    // registadas antes pelo registo rápido (anula-se só o acerto do fim)
    expect(anulacaoReabreDia({ escrito: { ...completa, fim: "20:10" }, anterior: completa }, false)).toBe(false);
  });

  it("a escrita anulada não tinha completado o dia (só a Entrada): nunca calou o lembrete, não há nada a desfazer", () => {
    expect(anulacaoReabreDia({ escrito: soEntrada, anterior: dia(HOJE, "08:00", "18:00") }, false)).toBe(false);
    expect(anulacaoReabreDia({ escrito: soEntrada, anterior: null }, false)).toBe(false);
    // a Entrada marcada outra vez por cima de um dia completo (apaga a Saída): o dia volta a estar completo
    expect(anulacaoReabreDia({ escrito: soEntrada, anterior: completa }, false)).toBe(false);
  });

  it("com o que a escrita devolve para anular (aplicarRegisto)", () => {
    const folha = publicidade([soEntrada]);
    const saida = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 19, 47)))!;
    expect(anulacaoReabreDia(saida.anular, false)).toBe(true);
    const nascenca = publicidade([dia(HOJE, "08:00", "18:00")]);
    const entrada = aplicarRegisto(nascenca, focarData(nascenca, HOJE), { tipo: "entrada" }, ctx(em(2026, 11, 25, 8, 12)))!;
    expect(anulacaoReabreDia(entrada.anular, false)).toBe(false);
  });
});

/* ───────────────────────── Exportar com um turno aberto ───────────────────────── */

describe("exportar o PDF com um turno aberto: o aviso diz qual é o dia", () => {
  // t a fingir: devolve o texto por omissão com as variáveis no sítio
  const t = (_k: string, o?: Record<string, unknown>) =>
    String(o?.defaultValue ?? _k).replace(/\{\{(\w+)\}\}/g, (_m, v) => String(o?.[v] ?? ""));

  it("Entrada sem Saída: 'O dia 25/11 tem entrada sem saída. Marca a saída antes de exportar.'", () => {
    expect(avisoTurnoAbertoNoPdf(dia(HOJE, "08:12", ""), 3, t)).toBe("O dia 25/11 tem entrada sem saída. Marca a saída antes de exportar.");
    // linha sem data: vai o número da linha
    expect(avisoTurnoAbertoNoPdf({ data: "", inicio: "08:12", fim: "" }, 3, t)).toBe("O dia 3 tem entrada sem saída. Marca a saída antes de exportar.");
  });

  it("o que não é um turno aberto não tem este aviso (fica o de sempre, de quem escreveu mal uma hora)", () => {
    expect(avisoTurnoAbertoNoPdf(dia(HOJE, "08:12", "19:47"), 1, t)).toBeNull();
    expect(avisoTurnoAbertoNoPdf(dia(HOJE, "", ""), 1, t)).toBeNull();
    expect(avisoTurnoAbertoNoPdf(dia(HOJE, "", "19:47"), 1, t)).toBeNull();
    expect(avisoTurnoAbertoNoPdf(dia(HOJE, "08:12", "25h"), 1, t)).toBeNull();
  });

  it("pede a chave hoje_export_sem_saida com o dia em dd/mm", () => {
    const pedidos: [string, Record<string, unknown> | undefined][] = [];
    avisoTurnoAbertoNoPdf(dia("2026-12-03", "07:00", ""), 1, (k, o) => { pedidos.push([k, o]); return ""; });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0][0]).toBe("hoje_export_sem_saida");
    expect(pedidos[0][1]).toMatchObject({ data: "03/12" });
  });
});

/* ───────────────────────── Os textos novos, nas 9 línguas ───────────────────────── */

describe("os textos novos existem nas 9 línguas, com as mesmas variáveis", () => {
  const LINGUAS = ["pt", "pt-BR", "en", "es", "fr", "it", "de", "nl", "pl"] as const;
  // chave → as variáveis que o texto tem de trazer
  const CHAVES: Record<string, string[]> = {
    hoje_conf_entrada_omissao: ["inicio"],
    hoje_conf_entrada_omissao_sim: [],
    hoje_conf_escrever_horas: [],
    hoje_acerto_entrada_omissao: ["fim"],
    hoje_export_sem_saida: ["data"],
    // fase 2 da revisão de 25/11 (as perguntas novas e o acerto à mão)
    hoje_conf_saida_ontem: ["duracao", "inicio"],
    hoje_entrada_de_ontem: ["inicio"],
    hoje_conf_nascenca: ["data", "fim", "inicio", "novo"],
    hoje_conf_nascenca_usar: ["novo"],
    hoje_conf_nascenca_acrescentar: ["novo"],
    hoje_apagar_na_folha: [],
    hoje_conf_entrada_outro_dia: ["data", "inicio"],
    // textos que já existiam e foram reescritos
    hoje_acerto_hint: [],
    hoje_guardado_local: [],
    hoje_anulado_local: [],
  };
  const ler = (lingua: string): Record<string, unknown> =>
    JSON.parse(readFileSync(fileURLToPath(new URL(`../i18n/${lingua}.json`, import.meta.url).href), "utf8"));
  // (cada variável uma vez: um texto pode usar a mesma duas vezes)
  const variaveis = (texto: string) => [...new Set([...texto.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort();

  for (const lingua of LINGUAS) {
    it(lingua, () => {
      const textos = ler(lingua);
      for (const [chave, vars] of Object.entries(CHAVES)) {
        const texto = textos[chave];
        expect(typeof texto, `${lingua}: ${chave}`).toBe("string");
        expect(String(texto).trim().length, `${lingua}: ${chave}`).toBeGreaterThan(0);
        expect(variaveis(String(texto)), `${lingua}: ${chave}`).toEqual(vars);
      }
    });
  }

  it("em português são os textos que o ecrã leva por omissão", () => {
    const pt = ler("pt");
    expect(pt.hoje_conf_entrada_omissao).toBe("A Entrada deste dia está como {{inicio}}, a hora com que a folha nasce. Está certa?");
    expect(pt.hoje_export_sem_saida).toBe("O dia {{data}} tem entrada sem saída. Marca a saída antes de exportar.");
    const ecra = readFileSync(fileURLToPath(new URL("../../app/hoje.tsx", import.meta.url).href), "utf8");
    for (const chave of ["hoje_conf_entrada_omissao", "hoje_conf_entrada_omissao_sim", "hoje_conf_escrever_horas", "hoje_acerto_entrada_omissao"]) {
      expect(ecra, chave).toContain(`tx("${chave}", "${pt[chave]}"`);
    }
  });

  it("a pergunta da linha de nascença: a ÚLTIMA frase diz que o dia que JÁ lá está ({{data}}) fica e é pago se se acrescentar o {{novo}}", () => {
    // Dizia "se acrescentares outro dia, ESSE fica na folha e é pago" — esse
    // apontava para o dia novo, e quem fica (e é pago) é o dia de nascença.
    expect(ler("pt").hoje_conf_nascenca).toBe(
      "Esta folha só tem o dia {{data}}, ainda com as horas com que nasceu ({{inicio}}–{{fim}}). Se não trabalhaste nesse dia, muda-o para {{novo}}. Se acrescentares o dia {{novo}}, o dia {{data}} continua na folha e é pago.",
    );
    for (const lingua of LINGUAS) {
      const frases = String(ler(lingua).hoje_conf_nascenca).split(/(?<=\.)\s+/);
      const ultima = frases[frases.length - 1];
      expect(frases.length, lingua).toBe(3);
      // o dia acrescentado vem primeiro, o que fica (o de nascença) depois
      expect(ultima.indexOf("{{novo}}"), `${lingua}: ${ultima}`).toBeGreaterThanOrEqual(0);
      expect(ultima.indexOf("{{data}}"), `${lingua}: ${ultima}`).toBeGreaterThan(ultima.indexOf("{{novo}}"));
    }
  });

  it("os da fase 2 também: o ecrã leva por omissão o que está em pt.json", () => {
    const pt = ler("pt");
    const ecra = readFileSync(fileURLToPath(new URL("../../app/hoje.tsx", import.meta.url).href), "utf8");
    for (const chave of [
      "hoje_conf_saida_ontem",
      "hoje_entrada_de_ontem",
      "hoje_conf_nascenca",
      "hoje_conf_nascenca_usar",
      "hoje_conf_nascenca_acrescentar",
      "hoje_apagar_na_folha",
      "hoje_conf_entrada_outro_dia",
      "hoje_acerto_hint",
      "hoje_guardado_local",
      "hoje_anulado_local",
    ]) {
      expect(ecra, chave).toContain(`tx("${chave}", "${pt[chave]}"`);
    }
  });

  it("guardado só neste aparelho: nenhuma língua manda a pessoa enviar, nem promete o envio 'quando houver rede'", () => {
    // O envio acontece quando a app volta a ser aberta com rede — é isso que se diz.
    const pt = ler("pt");
    expect(pt.hoje_guardado_local).toBe("Guardado neste aparelho. É enviado quando abrires a app com rede.");
    expect(pt.hoje_anulado_local).toBe("Anulado neste aparelho. É enviado quando abrires a app com rede.");
    // todas falam de ABRIR a app (a palavra de cada língua)
    const abrir: Record<(typeof LINGUAS)[number], string> = {
      pt: "abrires a app", "pt-BR": "abrir o app", en: "open the app", es: "abras la app", fr: "ouverture de l'app",
      it: "apri l'app", de: "App das nächste Mal", nl: "de app opent", pl: "otworzysz aplikację",
    };
    for (const lingua of LINGUAS) {
      const textos = ler(lingua);
      for (const chave of ["hoje_guardado_local", "hoje_anulado_local"]) {
        expect(String(textos[chave]), `${lingua}: ${chave}`).toContain(abrir[lingua]);
      }
    }
  });

  it("a dica do acerto à mão já não promete que um campo vazio apaga a hora", () => {
    expect(ler("pt").hoje_acerto_hint).toBe("Só os números: 0830 fica 08:30. Fim vazio = saída por marcar.");
  });
});
