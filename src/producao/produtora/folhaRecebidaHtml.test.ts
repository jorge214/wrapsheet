// src/producao/produtora/folhaRecebidaHtml.test.ts
//
// A folha de outra pessoa, aberta no browser da produtora: os valores são os que
// o motor dá, e nada do que ela traga escrito corre como código.
import { describe, expect, it } from "vitest";

import { envioTeste, folhaTeste } from "../exemplosDeTeste";
import type { Envio, FolhaEnviada } from "../tipos";
import { folhaRecebidaHtml } from "./folhaRecebidaHtml";

const texto = (h: string) => h.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ");
const IMAGEM = "data:image/png;base64,iVBORw0KGgo=";

const folha = (o: Partial<FolhaEnviada> = {}): FolhaEnviada => ({
  // 12 h num dia de 11: 1 h de HE A a 320 ÷ 11 × 1,5 = 43,64 → 320 + 15 + 43,64 = 378,64
  ...folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "20:00", ref: 15 }], { salarioDia: 320, nome: "Miguel Faria" }),
  idioma: "pt", regiao: "pt", moeda: "EUR", ...o,
});

describe("a folha como o técnico a enviou", () => {
  it("os valores do motor, as notas e as condições", () => {
    const { pdf } = folhaRecebidaHtml(envioTeste(folha({ notas: "Nota da folha", condTitulo: "Condições da Ana", condBoxes: [{ titulo: "Pagamento", texto: "A 30 dias", img: IMAGEM }] })));
    const t = texto(pdf);
    for (const s of ["Miguel Faria", "43,64 €", "378,64 €", "Nota da folha", "Condições da Ana", "A 30 dias"]) expect(t).toContain(s);
    expect(pdf).toContain(IMAGEM);
  });

  it("o acordo da produção sai antes das condições do técnico", () => {
    const t = texto(folhaRecebidaHtml(envioTeste(folha({ condBoxes: [{ titulo: "Extras", texto: "A partir da 10.ª hora" }] }))).pdf);
    expect(t.indexOf("ACORDO DESTA PRODUÇÃO")).toBeGreaterThan(0);
    expect(t.indexOf("ACORDO DESTA PRODUÇÃO")).toBeLessThan(t.indexOf("A partir da 10.ª hora"));
    // e o texto corrido das folhas antigas continua lá
    expect(texto(folhaRecebidaHtml(envioTeste(folha({ condicoes: "Pagamento a 30 dias" }))).pdf)).toContain("Pagamento a 30 dias");
  });

  it("na língua da folha, com o aviso fiscal nessa língua", () => {
    const t = texto(folhaRecebidaHtml(envioTeste(folha({ idioma: "it", regiao: "it" }))).pdf);
    expect(t).toContain("Importo netto");
    expect(t).toContain("Le aliquote fiscali");
    // Uma língua que não há cai no português
    expect(texto(folhaRecebidaHtml(envioTeste(folha({ idioma: "xx" }))).pdf)).toContain("As taxas fiscais");
  });

  it("sem a marca, se o técnico a desligou", () => {
    expect(texto(folhaRecebidaHtml(envioTeste(folha())).pdf)).toContain("Feito com WrapSheet");
    expect(texto(folhaRecebidaHtml(envioTeste(folha({ semMarca: true }))).pdf)).not.toContain("Feito com");
  });

  it("o PDF não leva script; o ecrã é a mesma folha com o ajuste à largura", () => {
    const { pdf, ecra } = folhaRecebidaHtml(envioTeste(folha()));
    expect(pdf).not.toMatch(/<script/i);
    expect(ecra.match(/<script/gi)).toHaveLength(1);
    expect(texto(ecra)).toBe(texto(pdf));
    // Corre num iframe sem allow-same-origin: não pode tocar em nada de fora
    expect(ecra).not.toMatch(/\b(parent|top|localStorage|cookie)\b\s*[.(=]/);
  });
});

describe("uma folha feita para estragar", () => {
  const MAU = `"><img src=x onerror=alert(1)><script>alert(2)</script>`;

  /** O que fica vivo: etiquetas com atributos on…, scripts, imagens que não são
   *  data:image e o MAU tal e qual. */
  function vivo(h: string): string[] {
    const semCss = h.replace(/<style[\s\S]*?<\/style>/g, "");
    return [
      ...(semCss.match(/<script[\s\S]*?>/gi) ?? []),
      ...(semCss.match(/<[a-z][^<>]*\son[a-z]+\s*=[^<>]*>/gi) ?? []),
      ...[...semCss.matchAll(/<img[^>]*src="([^"]*)"/gi)].map((m) => m[1]).filter((s) => !s.startsWith("data:image/")),
      ...(semCss.match(/<(iframe|object|embed|form|base|meta http-equiv)[^>]*>/gi) ?? []),
      ...(h.includes(MAU) ? [MAU] : []),
    ];
  }

  it("cada campo de texto, um de cada vez", () => {
    const campos: ((f: any) => void)[] = [
      ...["nome", "funcao", "email", "telefone", "departamento", "empresa", "nif", "iban", "swift"].map((k) => (f: any) => { f.perfil[k] = MAU; }),
      ...["titulo", "folhaTitulo", "filme", "produtora", "nifProdutora", "semana", "mes", "ano", "totalDias"].map((k) => (f: any) => { f.projeto[k] = MAU; }),
      ...["descricao", "cont", "data", "inicio", "fim", "refeicaoTrabalho", "jantarTrabalho", "salarioDia", "ajRefeicao", "heaHoras", "heaValor", "totalDia", "tempoTransporteMin"].map((k) => (f: any) => { f.dias[0][k] = MAU; }),
      ...["salarioDia", "rateHEA", "multHEB", "limiar_A", "H_dia"].map((k) => (f: any) => { f.tabela[k] = MAU; }),
      ...["notas", "condicoes", "condTitulo", "idioma", "regiao", "moeda"].map((k) => (f: any) => { f[k] = MAU; }),
      (f) => { f.fiscal.IRS_percent = MAU; },
      (f) => { f.condBoxes = [{ titulo: MAU, texto: MAU, img: MAU }]; },
      (f) => { f.condBoxes = [{ titulo: "T", texto: "x", img: `${IMAGEM}" onerror="alert(1)` }]; },
      (f) => { f.tabela.ajudas = { refeicao: MAU }; },
    ];
    for (const estraga of campos) {
      const f = JSON.parse(JSON.stringify(folha()));
      estraga(f);
      const { pdf } = folhaRecebidaHtml({ ...envioTeste(folha()), folha: f });
      expect(vivo(pdf), estraga.toString()).toEqual([]);
    }
  });

  it("um texto com cifrões não estraga a folha ao juntar o ajuste", () => {
    // "$&" e "$`" são especiais no replace() do JavaScript
    const { ecra } = folhaRecebidaHtml(envioTeste(folha({ notas: "Pago $& e $` e $'" })));
    expect(ecra).toContain("Pago $&amp; e $` e $'");
    expect(ecra.match(/<\/body>/g)).toHaveLength(1);
  });

  it("uma folha que nem é uma folha não rebenta", () => {
    for (const f of [null, {}, "x", { dias: [null, 3] }]) expect(() => folhaRecebidaHtml({ versao: 1, folha: f } as unknown as Envio)).not.toThrow();
  });
});

describe("a data da folha recebida", () => {
  it('"Emitido a" é o dia em que foi enviada, não o dia em que se abre', () => {
    const e: Envio = { ...envioTeste(folha()), enviadoEm: "2026-11-30T15:20:00Z" };
    expect(texto(folhaRecebidaHtml(e).pdf)).toMatch(/Emitido a 30-11-2026/);
  });
});
