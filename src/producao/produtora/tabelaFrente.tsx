// src/producao/produtora/tabelaFrente.tsx
//
// A tabela da folha da frente: uma linha por técnico, com o subtotal de cada
// departamento. É larga de propósito (são as colunas da folha de papel): quando
// não cabe, desliza dentro da caixa. Ficam sempre à vista o nome, à esquerda, e
// à direita o valor a transferir e o estado (no telemóvel não há largura para os
// três: o estado passa para baixo do nome).
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { foraDoTotal } from "../estados";
import type { FrenteDepartamento, LinhaFrente, LinhaValores, TotaisFrente } from "../frente";
import { Cartao, COR, cursorWeb, dinheiro, EstadoChip } from "../ui/pecas";
import { quantos } from "./comum";

type Campo = Exclude<keyof LinhaValores, "honorarios" | "ivaPct" | "retencaoPct">;
type Coluna = { k: Campo; titulo: string; /** O que o título precisa */ min: number; forte?: boolean; seHouver?: boolean };

/** A ordem é a da folha em papel. `seHouver` = só aparece com algum valor. "A
 *  transferir" aparece sempre: é o que a produtora paga. */
const COLUNAS: Coluna[] = [
  { k: "salarioDia", titulo: "Salário/dia", min: 70 },
  { k: "dias", titulo: "Dias", min: 36 },
  { k: "valor", titulo: "Valor", min: 56 },
  { k: "refeicao", titulo: "Refeição", min: 57 },
  { k: "viatura", titulo: "Viatura", min: 57 },
  { k: "material", titulo: "Material", min: 57 },
  { k: "telefone", titulo: "Telefone", min: 57 },
  { k: "heA", titulo: "HE A", min: 57 },
  { k: "heB", titulo: "HE B", min: 57 },
  { k: "hr", titulo: "HR", min: 57 },
  { k: "outros", titulo: "Outros", min: 57, seHouver: true },
  { k: "despesas", titulo: "Despesas", min: 62, seHouver: true },
  { k: "base", titulo: "Base\n(sem IVA)", min: 66, forte: true },
  { k: "iva", titulo: "IVA", min: 60, forte: true },
  { k: "retencao", titulo: "IRS", min: 64, forte: true },
  { k: "liquido", titulo: "Líquido", min: 60, forte: true },
  { k: "reembolsos", titulo: "Reembolsos", min: 76, seHouver: true },
  { k: "transferir", titulo: "A transferir", min: 74, forte: true },
];
const FUNCAO = 102;
const ESTADO = 112;
/** Largura de um algarismo em negrito e as margens da célula: um valor cortado
 *  a meio lia-se como outro, por isso a coluna mede-se pelo maior que leva. */
const POR_LETRA = 6.4, MARGEM = 9;

const numero = (n: number) => String(n).replace(".", ",");
const escrever = (k: Campo, n: number) => (k === "dias" ? numero(n) : dinheiro(n));

/** Os blocos a mostrar. Com mais do que um, cada departamento leva o seu título
 *  e há um total geral no fim. `total` = null não mostra totais (por corrigir). */
export function TabelaFrente({ blocos, total, abrir }: { blocos: Pick<FrenteDepartamento, "depId" | "departamento" | "linhas" | "totais">[]; total: TotaisFrente | null; abrir: (lugarId: string) => void }) {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const [caixa, setCaixa] = useState(0);
  const linhas = blocos.flatMap((b) => b.linhas);
  const tem = (k: Campo) => linhas.some((l) => !!l.valores?.[k]);
  const todos = [...linhas.map((l) => l.valores), ...blocos.map((b) => b.totais), total];
  const medidas = COLUNAS.filter((c) => !c.seHouver || tem(c.k)).map((c) => ({
    ...c,
    w: Math.ceil(Math.max(c.min, ...todos.map((v) => (v && c.k in v ? escrever(c.k, (v as LinhaValores)[c.k]).length * POR_LETRA + MARGEM : 0)))),
  }));
  const colunas = medidas.filter((c) => c.k !== "transferir");
  const transferir = medidas.find((c) => c.k === "transferir")!;
  const wEstado = largo ? ESTADO : 0;
  const nome = largo ? 140 : 124;
  const minimo = nome + FUNCAO + wEstado + medidas.reduce((s, c) => s + c.w, 0);
  const largura = Math.max(minimo, caixa);
  // O que sobra vai para o nome e para a função
  const sobra = largura - minimo;
  const wNome = nome + Math.round(sobra / 2), wFuncao = FUNCAO + sobra - Math.round(sobra / 2);

  const fixo = (fundo: string): ViewStyle => ({ position: "sticky" as any, left: 0, zIndex: 1, width: wNome, backgroundColor: fundo, paddingLeft: 12, paddingRight: 6, justifyContent: "center" });
  const celulaNumero = (c: Coluna & { w: number }, texto: (c: Coluna) => React.ReactNode, alt: boolean) => (
    <View key={c.k} style={{ width: c.w, paddingHorizontal: 4, justifyContent: alt ? "flex-end" : "center", alignItems: "flex-end" }}>{texto(c)}</View>
  );
  /** As colunas que deslizam e, presas à direita, "A transferir" e o estado */
  const numeros = (fundo: string, texto: (c: Coluna) => React.ReactNode, estado: React.ReactNode, alt = false) => (
    <>
      {colunas.map((c) => celulaNumero(c, texto, alt))}
      <View style={{ position: "sticky" as any, right: 0, zIndex: 1, flexDirection: "row", backgroundColor: fundo, borderLeftWidth: 1, borderLeftColor: COLORS.border }}>
        {celulaNumero({ ...transferir, w: transferir.w - 1 }, texto, alt)}
        {largo && <View style={{ width: ESTADO, paddingLeft: 10, paddingRight: 6, justifyContent: alt ? "flex-end" : "center", gap: 2 }}>{estado}</View>}
      </View>
    </>
  );
  const valor = (texto: string, o: { forte?: boolean; cor?: string } = {}) => (
    <Text numberOfLines={1} style={{ color: o.cor ?? COLORS.text, fontSize: 12, fontWeight: o.forte ? "800" : "400", fontVariant: ["tabular-nums"] }}>{texto}</Text>
  );
  const miudo = (texto: string) => <Text style={{ color: COLORS.sub, fontSize: 11 }}>{texto}</Text>;
  const cabeca = { color: COLORS.sub, fontSize: 11, lineHeight: 14, fontWeight: "900" } as const;

  const celula = (l: LinhaFrente, c: Coluna) => {
    const v = l.valores;
    const cor = l.estado === "devolvida" ? COLORS.sub : undefined;
    if (!v) return valor("—", { cor: COLORS.sub });
    if (c.k === "iva" && !v.ivaPct) return valor("Isento", { cor: COLORS.sub });
    if (c.k === "retencao" && !v.retencaoPct) return valor("Dispensa", { cor: COLORS.sub });
    const pct = c.k === "iva" ? v.ivaPct : c.k === "retencao" ? v.retencaoPct : 0;
    return (
      <>
        {valor(escrever(c.k, v[c.k]), { forte: c.forte, cor: cor ?? (v[c.k] ? undefined : COLORS.sub) })}
        {!!pct && miudo(`${numero(pct)} %`)}
      </>
    );
  };

  const linha = (l: LinhaFrente) => {
    const estado = (
      <>
        <EstadoChip estado={l.estado} semIcone={!largo} />
        {l.versao != null && miudo(`v${l.versao}${l.conviteFechado ? " · convite cancelado" : ""}`)}
      </>
    );
    const conteudo = (fundo: string) => (
      <>
        <View style={[fixo(fundo), { flexDirection: "row", gap: 6, justifyContent: "flex-start", alignItems: "center" }]}>
          <Text style={{ width: 16, color: COLORS.sub, fontSize: 12, textAlign: "right" }}>{l.n}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ color: COLORS.text, fontSize: 13, lineHeight: 17, fontWeight: "800" }}>{l.nome}</Text>
            {l.naoConfere && <Text style={{ color: COR.ambar, fontSize: 11, fontWeight: "700" }}>valores por confirmar *</Text>}
            {!largo && <View style={{ marginTop: 3, gap: 2 }}>{estado}</View>}
          </View>
        </View>
        <View style={{ width: wFuncao, paddingHorizontal: 4, justifyContent: "center" }}>
          <Text numberOfLines={2} style={{ color: COLORS.text, fontSize: 12, lineHeight: 16 }}>{l.funcao || "—"}</Text>
        </View>
        {numeros(fundo, (c) => celula(l, c), estado)}
      </>
    );
    const base: ViewStyle = { flexDirection: "row", minHeight: 48, paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border };
    if (!l.valores) return <View key={l.lugarId} style={base}>{conteudo(COLORS.card)}</View>;
    return (
      <Pressable
        key={l.lugarId}
        onPress={() => abrir(l.lugarId)}
        accessibilityRole="link"
        accessibilityLabel={`Abrir a folha de ${l.nome}`}
        style={({ hovered, pressed }: any) => [base, hovered && { backgroundColor: COLORS.bg }, pressed && { opacity: 0.7 }, cursorWeb]}
      >
        {({ hovered }: any) => conteudo(hovered ? COLORS.bg : COLORS.card)}
      </Pressable>
    );
  };

  const somas = (rotulo: string, t: TotaisFrente, geral = false) => {
    const fundo = geral ? COLORS.text : COLORS.bg;
    const cor = geral ? COLORS.bg : COLORS.text;
    return (
      <View style={{ flexDirection: "row", minHeight: geral ? 44 : 36, backgroundColor: fundo, borderTopWidth: 1, borderTopColor: geral ? COLORS.text : COLORS.border }}>
        <View style={fixo(fundo)}><Text numberOfLines={2} style={{ color: cor, fontSize: 13, lineHeight: 16, fontWeight: "900" }}>{rotulo}</Text></View>
        <View style={{ width: wFuncao }} />
        {numeros(fundo, (c) => (c.k === "salarioDia" ? null : valor(t.contadas ? escrever(c.k, t[c.k]) : "—", { forte: true, cor })), null)}
      </View>
    );
  };

  return (
    <Cartao style={{ padding: 0, overflow: "hidden" }}>
      <View onLayout={(e) => setCaixa(e.nativeEvent.layout.width)}>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={{ width: largura }}>
            <View style={{ flexDirection: "row", paddingTop: 10, paddingBottom: 8 }}>
              <View style={[fixo(COLORS.card), { justifyContent: "flex-end" }]}><Text style={cabeca}>Nº  Nome</Text></View>
              <View style={{ width: wFuncao, paddingHorizontal: 4, justifyContent: "flex-end" }}><Text style={cabeca}>Função</Text></View>
              {numeros(
                COLORS.card,
                (c) => <Text style={[cabeca, { textAlign: "right" }, c.forte && { color: COLORS.text }]}>{c.titulo}</Text>,
                <Text style={cabeca}>Estado</Text>,
                true
              )}
            </View>
            {blocos.map((b) => (
              <View key={b.depId}>
                {blocos.length > 1 && (
                  <View style={{ flexDirection: "row", paddingTop: 12, paddingBottom: 6, borderTopWidth: 1, borderTopColor: COLORS.border }}>
                    <View style={{ position: "sticky" as any, left: 0, paddingLeft: 12, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                      <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "900" }}>{b.departamento}</Text>
                      {!!total && <Text style={{ color: COLORS.sub, fontSize: 12 }}>{b.totais.lugares ? `${b.totais.comFolha} de ${quantos(b.totais.lugares, "folha", "folhas")}` : "sem lugares"}</Text>}
                    </View>
                  </View>
                )}
                {b.linhas.map(linha)}
                {!!total && somas(`Total ${b.departamento}`, b.totais)}
              </View>
            ))}
            {!!total && blocos.length > 1 && somas("Total da produção", total, true)}
          </View>
        </ScrollView>
      </View>
    </Cartao>
  );
}

/** As linhas que contam e, à parte, as devolvidas. */
export function separarPorCorrigir(blocos: FrenteDepartamento[]): { contam: FrenteDepartamento[]; porCorrigir: FrenteDepartamento[] } {
  const com = (fora: boolean) => blocos.map((b) => ({ ...b, linhas: b.linhas.filter((l) => foraDoTotal(l.estado) === fora) }));
  return { contam: com(false), porCorrigir: com(true).filter((b) => b.linhas.length) };
}
