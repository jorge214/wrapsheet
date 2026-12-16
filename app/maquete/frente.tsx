// app/maquete/frente.tsx
//
// MAQUETE "WrapSheet Produção" — FOLHA DA FRENTE (lado da produtora).
// /maquete/frente?id=<produção>&dep=<departamento opcional>
//
// Uma linha por técnico, as colunas da folha de papel, com os valores da
// ÚLTIMA versão ENVIADA (a produtora nunca vê a folha "ao vivo"). Os números
// vêm todos de src/maquete/frente.ts (que soma o que o motor calculou); aqui
// só se mostram. No computador é uma tabela larga; no telemóvel, cartões.
//
// "Tirar PDF" usa a impressão do browser (src/maquete/imprimir.ts) com o HTML
// de src/maquete/frenteHtml.ts — nunca o exportPDF nem a api/pdf.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";

import { fmtNum } from "../../src/export/buildPdfHtml";
import {
  agoraIso,
  eFase2,
  fmtData,
  fmtPeriodo,
  logosDaProducao,
  MESES,
  periodosDaProducao,
  type Periodo,
  type Producao,
} from "../../src/maquete/dados";
import { useProducao } from "../../src/maquete/estado";
import {
  foraDoTotal,
  frenteDaProducao,
  frenteDoDepartamento,
  type FrenteDepartamento,
  type LinhaFrente,
  type LinhaValores,
  type TotaisFrente,
} from "../../src/maquete/frente";
import { frenteHtml } from "../../src/maquete/frenteHtml";
import { imprimirHtml } from "../../src/maquete/imprimir";
import { LogosProducao } from "../../src/maquete/logos";
import {
  Botao,
  Cabecalho,
  Cartao,
  COR,
  cursorWeb,
  CustoEquipa,
  dinheiro,
  EstadoChip,
  Etiqueta,
  ir,
  LinkTexto,
  PaginaMaquete,
  RotuloSecao,
  TagFase2,
  useToast,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";

type Cores = ReturnType<typeof useTheme>["COLORS"];

const pct = (n: number) => `${fmtNum(n, Number.isInteger(n) ? 0 : 1)} %`;
const dias = (n: number) => fmtNum(n, Number.isInteger(n) ? 0 : 1);

// ─── Colunas da tabela (as da folha da frente em papel) ───────────────────────

type Coluna = {
  rotulo: string;
  /** Largura fixa; sem ela a coluna estica (nome e função), com `flex` e `min` */
  w?: number;
  flex?: number;
  min?: number;
  alinhar: "left" | "right" | "center";
};

// Afinado para caber inteiro num ecrã de 1280 px (abaixo disso desliza)
const COLUNAS: Coluna[] = [
  { rotulo: "Nº", w: 28, alinhar: "center" },
  { rotulo: "Nome", flex: 1.2, min: 128, alinhar: "left" },
  { rotulo: "Função", flex: 1, min: 104, alinhar: "left" },
  { rotulo: "Salário dia", w: 78, alinhar: "right" },
  { rotulo: "Dias", w: 40, alinhar: "right" },
  { rotulo: "Valor", w: 84, alinhar: "right" },
  { rotulo: "Refeição", w: 74, alinhar: "right" },
  { rotulo: "Viatura", w: 74, alinhar: "right" },
  { rotulo: "Material", w: 74, alinhar: "right" },
  { rotulo: "Telefone", w: 74, alinhar: "right" },
  { rotulo: "Hora extra A", w: 80, alinhar: "right" },
  { rotulo: "Hora extra B", w: 80, alinhar: "right" },
  { rotulo: "Hora de recuperação", w: 92, alinhar: "right" },
  { rotulo: "IRS %", w: 44, alinhar: "center" },
  { rotulo: "IVA %", w: 44, alinhar: "center" },
  { rotulo: "Valor final", w: 100, alinhar: "right" },
];

/** Largura mínima da tabela (abaixo disto, desliza para o lado). */
const LARGURA_MIN = COLUNAS.reduce((s, c) => s + (c.w ?? c.min ?? 0), 0) + 16;

/** As células de valores de uma linha (colunas 4 a 16), já como texto. */
function textosValores(v: LinhaValores): string[] {
  return [
    dinheiro(v.salarioDia), dias(v.dias), dinheiro(v.valor), dinheiro(v.refeicao), dinheiro(v.viatura),
    dinheiro(v.material), dinheiro(v.telefone), dinheiro(v.heA), dinheiro(v.heB), dinheiro(v.hr),
    pct(v.irsPct), pct(v.ivaPct), dinheiro(v.valorFinal),
  ];
}

function textosTotais(t: TotaisFrente): string[] {
  return [
    "", dias(t.dias), dinheiro(t.valor), dinheiro(t.refeicao), dinheiro(t.viatura),
    dinheiro(t.material), dinheiro(t.telefone), dinheiro(t.heA), dinheiro(t.heB), dinheiro(t.hr),
    "", "", dinheiro(t.valorFinal),
  ];
}

const estiloCol = (c: Coluna) =>
  c.w != null ? { width: c.w } : { flex: c.flex ?? 1, minWidth: c.min };

/** Um zero não chama a atenção (fica cinzento); um valor sim. */
const eZero = (s: string) => /^0,00\s/.test(s);

// ─── Ecrã ─────────────────────────────────────────────────────────────────────

export default function FolhaDaFrente() {
  const { COLORS } = useTheme();
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  const params = useLocalSearchParams<{ id?: string; dep?: string }>();
  const id = typeof params.id === "string" ? params.id : undefined;
  const depParam = typeof params.dep === "string" && params.dep ? params.dep : undefined;
  const prod = useProducao(id);
  const toast = useToast(3200);

  const periodos = useMemo(() => (prod ? periodosDaProducao(prod) : []), [prod]);
  /** -1 = toda a produção */
  const [iPeriodo, setIPeriodo] = useState(-1);
  const periodo: Periodo | undefined = periodos[iPeriodo];

  // Departamento escolhido (só se existir nesta produção)
  const depId = prod?.departamentos.some((d) => d.id === depParam) ? depParam : undefined;

  const dados = useMemo(() => {
    if (!prod) return null;
    if (depId) {
      const b = frenteDoDepartamento(prod, depId, periodo);
      return b ? { blocos: [b], totais: b.totais, umDep: true } : null;
    }
    const fp = frenteDaProducao(prod, periodo);
    return { blocos: fp.blocos, totais: fp.totais, umDep: false };
  }, [prod, depId, periodo]);

  if (!prod || !dados) {
    return (
      <PaginaMaquete>
        <Cabecalho titulo="Produção não encontrada" voltarPara="/maquete/producoes" voltarTexto="Produções" />
        <Text style={{ color: COLORS.sub, fontSize: 15, marginBottom: 14 }}>
          Esta produção não existe (ou foi criada antes de recarregar a página — na maquete nada fica gravado).
        </Text>
        <LinkTexto texto="Ver as produções" onPress={() => router.replace("/maquete/producoes" as any)} />
      </PaginaMaquete>
    );
  }

  const escolherDep = (novo?: string) => router.setParams({ dep: novo ?? "" } as any);
  const abrirFolha = (lugarId: string) => ir(`/maquete/folha?id=${encodeURIComponent(prod.id)}&lugar=${encodeURIComponent(lugarId)}`);

  const tirarPdf = () => {
    imprimirHtml(frenteHtml(prod, { depId, periodo }));
    toast.mostrar("A abrir a impressão: escolha «Guardar como PDF».");
  };

  const nomeDep = depId ? dados.blocos[0]?.departamento ?? "" : "Todos os departamentos";
  const t = dados.totais;

  return (
    <PaginaMaquete maxWidth={1400} sobreposto={toast.elemento}>
      <Cabecalho
        titulo="Folha da frente"
        subtitulo={`${prod.nome} · ${nomeDep}`}
        voltarPara={`/maquete/producao?id=${encodeURIComponent(prod.id)}`}
        voltarTexto="Produção"
        direita={<Botao titulo="Tirar PDF" icone="download-outline" onPress={tirarPdf} />}
      />

      <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20, marginBottom: 4, maxWidth: 820 }}>
        Uma linha por técnico, com os valores da última folha que cada um enviou. Quem ainda não enviou aparece com o
        estado e sem valores. As folhas devolvidas aparecem a cinzento e não entram nos totais.
      </Text>

      {/* ── Filtros ── */}
      <View style={{ flexDirection: largo ? "row" : "column", gap: largo ? 28 : 0, flexWrap: "wrap" }}>
        <View>
          <RotuloSecao texto="Departamento" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Escolha texto="Todos" ativo={!depId} onPress={() => escolherDep(undefined)} />
            {prod.departamentos.map((d) => (
              <Escolha key={d.id} texto={d.nome} ativo={depId === d.id} onPress={() => escolherDep(d.id)} />
            ))}
          </View>
        </View>
        <View>
          <RotuloSecao texto="Período" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Escolha texto="Toda a produção" ativo={iPeriodo < 0} onPress={() => setIPeriodo(-1)} />
            {periodos.map((p, i) => (
              <Escolha key={p.de} texto={p.rotulo} ativo={iPeriodo === i} onPress={() => setIPeriodo(i)} />
            ))}
          </View>
        </View>
      </View>

      {/* ── O número que interessa à produtora ── */}
      <CustoEquipa totais={t} detalhe={depId ? nomeDep : undefined} style={{ marginTop: 18 }} />

      {/* ── Cabeçalho da folha (como no papel) ── */}
      <RotuloSecao texto="Cabeçalho" />
      {logosDaProducao(prod).length > 0 && (
        <View style={{ marginBottom: 10 }}>
          <LogosProducao p={prod} />
        </View>
      )}
      <CabecalhoFolha prod={prod} departamento={depId ? nomeDep : "Todos"} periodo={periodo} COLORS={COLORS} />

      {dados.blocos.length === 0 && (
        <Cartao style={{ marginTop: 18 }}>
          <Text style={{ color: COLORS.sub, fontSize: 15, lineHeight: 21 }}>
            Esta produção não tem departamentos. Acrescente-os na página da produção.
          </Text>
        </Cartao>
      )}

      {/* ── Um bloco por departamento ── */}
      {dados.blocos.map((b) => (
        <View key={b.depId}>
          <RotuloSecao
            texto={b.departamento}
            direita={
              <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>
                {b.totais.comFolha} de {b.totais.lugares} folhas enviadas
                {b.totais.porCorrigir.folhas > 0 && (
                  <Text style={{ color: COR.ambar }}> · por corrigir: {dinheiro(b.totais.porCorrigir.bruto)} sem IVA</Text>
                )}
              </Text>
            }
          />
          {largo ? (
            <TabelaDepartamento bloco={b} COLORS={COLORS} onAbrir={abrirFolha} />
          ) : (
            <CartoesDepartamento bloco={b} COLORS={COLORS} onAbrir={abrirFolha} />
          )}
        </View>
      ))}

      {/* ── Total geral (produção inteira) ── */}
      {!dados.umDep && dados.blocos.length > 0 && (
        <>
          <RotuloSecao texto="Total da produção" />
          {/* Total geral por coluna: um "departamento" sem linhas, só com a
              linha dos totais (rótulo "Total geral") */}
          {largo ? (
            <TabelaDepartamento bloco={{ depId: "__geral", departamento: "geral", linhas: [], totais: t }} COLORS={COLORS} onAbrir={abrirFolha} />
          ) : (
            <CartoesDepartamento bloco={{ depId: "__geral", departamento: "geral", linhas: [], totais: t }} COLORS={COLORS} onAbrir={abrirFolha} />
          )}
          <ResumoPorDepartamento blocos={dados.blocos} totais={t} COLORS={COLORS} largo={largo} />
        </>
      )}

      {/* ── Notas para quem aprova o desenho ── */}
      <Cartao style={{ marginTop: 24, backgroundColor: COLORS.bg }}>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <Ionicons name="information-circle-outline" size={20} color={COLORS.sub} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "800" }}>Como sai o PDF</Text>
            <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>
              Folha A4 deitada. Cada departamento começa numa página, com os totais no fim, e continua na seguinte se
              tiver muitos lugares. Com todos os departamentos, o PDF acaba com o total da produção.
            </Text>
            <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>
              No topo vão os logótipos da produção (produtora, agência e cliente) ou, se não houver nenhum, o nome. Em
              baixo, pequena e a cinzento, a marca da WrapSheet.
            </Text>
            <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>
              Custo da equipa = o valor das folhas antes de IRS e IVA. A transferir = custo − IRS + IVA, a soma dos
              valores finais que estão na folha de cada técnico.
            </Text>
          </View>
        </View>
      </Cartao>
    </PaginaMaquete>
  );
}

// ─── Peças ────────────────────────────────────────────────────────────────────

/** Botão de escolha (filtro): cheio quando está escolhido. */
function Escolha({ texto, ativo, onPress }: { texto: string; ativo: boolean; onPress: () => void }) {
  const { COLORS } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      style={({ pressed, hovered }: any) => [
        {
          borderRadius: 999,
          borderWidth: 1.5,
          borderColor: ativo ? COLORS.text : COLORS.border,
          backgroundColor: ativo ? COLORS.text : COLORS.card,
          paddingHorizontal: 14,
          paddingVertical: 7,
        },
        hovered && !ativo ? { borderColor: COLORS.sub } : null,
        pressed ? { opacity: 0.7 } : null,
        cursorWeb,
      ]}
    >
      <Text style={{ color: ativo ? COLORS.bg : COLORS.text, fontSize: 13, fontWeight: "800" }}>{texto}</Text>
    </Pressable>
  );
}

/** Os campos do cabeçalho da folha da frente (Departamento, Filme, Produtora…). */
function CabecalhoFolha({
  prod,
  departamento,
  periodo,
  COLORS,
}: {
  prod: Producao;
  departamento: string;
  periodo?: Periodo;
  COLORS: Cores;
}) {
  const de = periodo?.de ?? prod.inicio;
  const ate = periodo?.ate ?? prod.fim;
  const [ano, mes] = de.split("-").map(Number);
  const campos: [string, string][] = [
    ["Departamento", departamento],
    ["Filme", prod.nome],
    ["Produtora", prod.produtora],
    ...(prod.agencia ? ([["Agência", prod.agencia]] as [string, string][]) : []),
    ...(prod.cliente ? ([["Cliente / produto", prod.cliente]] as [string, string][]) : []),
    ["NIF", prod.nif],
    ["Data", fmtData(agoraIso())],
    ["Período", fmtPeriodo(de, ate)],
    ["Mês", MESES[mes - 1] ?? ""],
    ["Ano", String(ano || "")],
  ];
  return (
    <Cartao style={{ padding: 0, flexDirection: "row", flexWrap: "wrap", overflow: "hidden" }}>
      {campos.map(([r, v]) => (
        <View
          key={r}
          style={{
            flexGrow: 1,
            flexBasis: 150,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRightWidth: 1,
            borderBottomWidth: 1,
            borderColor: COLORS.border,
            marginRight: -1,
            marginBottom: -1,
          }}
        >
          <Text style={{ color: COLORS.sub, fontSize: 11, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{r}</Text>
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "700", marginTop: 3 }}>{v || "—"}</Text>
        </View>
      ))}
    </Cartao>
  );
}

/** Computador: a tabela larga, com todas as colunas. Desliza para o lado se não couber. */
function TabelaDepartamento({
  bloco,
  COLORS,
  onAbrir,
}: {
  bloco: FrenteDepartamento;
  COLORS: Cores;
  onAbrir: (lugarId: string) => void;
}) {
  const [largura, setLargura] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setLargura(e.nativeEvent.layout.width);
  const larguraTabela = Math.max(LARGURA_MIN, largura);

  const celula = (c: Coluna, conteudo: React.ReactNode, extra?: object) => (
    <View style={[estiloCol(c), { paddingHorizontal: 4, justifyContent: "center" }, extra]}>{conteudo}</View>
  );
  const textoCel = (c: Coluna, s: string, estilo?: object) => (
    <Text
      style={[{ fontSize: 13, color: eZero(s) ? COLORS.sub : COLORS.text, textAlign: c.alinhar, fontVariant: ["tabular-nums"] }, estilo]}
      numberOfLines={1}
    >
      {s}
    </Text>
  );

  return (
    <Cartao style={{ padding: 0, overflow: "hidden" }}>
      <View onLayout={onLayout}>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View style={{ width: larguraTabela, paddingHorizontal: 8 }}>
            {/* Cabeçalho das colunas */}
            <View style={{ flexDirection: "row", paddingVertical: 10, borderBottomWidth: 1.5, borderColor: COLORS.text }}>
              {COLUNAS.map((c) =>
                <React.Fragment key={c.rotulo}>
                  {celula(c,
                    <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", lineHeight: 15, textAlign: c.alinhar }}>
                      {c.rotulo}
                    </Text>,
                    { justifyContent: "flex-end" }
                  )}
                </React.Fragment>
              )}
            </View>

            {/* Uma linha por lugar */}
            {bloco.linhas.map((l) => (
              <LinhaTabela key={l.lugarId} linha={l} COLORS={COLORS} onAbrir={onAbrir} celula={celula} textoCel={textoCel} />
            ))}

            {/* Totais do departamento */}
            <View style={{ flexDirection: "row", paddingVertical: 11, borderTopWidth: 1.5, borderColor: COLORS.text }}>
              {celula(COLUNAS[0], null)}
              {celula(COLUNAS[1], textoCel(COLUNAS[1], `Total ${bloco.departamento}`, { fontWeight: "900" }))}
              {celula(COLUNAS[2], textoCel(COLUNAS[2], `${bloco.totais.comFolha} de ${bloco.totais.lugares} enviadas`, { color: COLORS.sub, fontWeight: "700" }))}
              {textosTotais(bloco.totais).map((s, i) => (
                <React.Fragment key={i}>{celula(COLUNAS[i + 3], textoCel(COLUNAS[i + 3], s, { fontWeight: "900" }))}</React.Fragment>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>
    </Cartao>
  );
}

function LinhaTabela({
  linha: l,
  COLORS,
  onAbrir,
  celula,
  textoCel,
}: {
  linha: LinhaFrente;
  COLORS: Cores;
  onAbrir: (lugarId: string) => void;
  celula: (c: Coluna, conteudo: React.ReactNode, extra?: object) => React.ReactElement;
  textoCel: (c: Coluna, s: string, estilo?: object) => React.ReactElement;
}) {
  const v = l.valores;
  const fora = !!v && foraDoTotal(l.estado);
  const conteudo = (
    <>
      {celula(COLUNAS[0], textoCel(COLUNAS[0], String(l.n), { color: COLORS.sub }))}
      {celula(
        COLUNAS[1],
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: COLORS.text }} numberOfLines={2}>{l.nome}</Text>
          {/* Estado + versão + "Fase 2": descem de linha se a coluna for estreita */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
            <EstadoChip estado={l.estado} semFase2 />
            {l.versao != null && l.versao > 1 && <Etiqueta texto={`v${l.versao}`} cor={COLORS.sub} />}
            {eFase2(l.estado) && <TagFase2 />}
          </View>
          {fora && <Text style={{ color: COR.ambar, fontSize: 12, fontWeight: "800" }}>Por corrigir, fora do total</Text>}
        </View>
      )}
      {celula(COLUNAS[2], <Text style={{ fontSize: 13, color: COLORS.text }} numberOfLines={2}>{l.funcao || "—"}</Text>)}
      {v
        ? textosValores(v).map((s, i) => (
            <React.Fragment key={i}>
              {celula(COLUNAS[i + 3], textoCel(COLUNAS[i + 3], s, fora ? { color: COLORS.sub } : i === 12 ? { fontWeight: "900" } : undefined))}
            </React.Fragment>
          ))
        : COLUNAS.slice(3).map((c) => (
            <React.Fragment key={c.rotulo}>{celula(c, textoCel(c, "—", { color: COLORS.sub, textAlign: "center" }))}</React.Fragment>
          ))}
    </>
  );
  const base = { flexDirection: "row" as const, paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border };
  // Só se abre a folha de quem já enviou alguma coisa
  if (!v) return <View style={base}>{conteudo}</View>;
  return (
    <Pressable
      onPress={() => onAbrir(l.lugarId)}
      accessibilityRole="link"
      accessibilityLabel={`Abrir a folha de ${l.nome}`}
      style={({ pressed, hovered }: any) => [base, hovered ? { backgroundColor: COLORS.bg } : null, pressed ? { opacity: 0.7 } : null, cursorWeb]}
    >
      {conteudo}
    </Pressable>
  );
}

/** Telemóvel: um cartão por técnico, com as mesmas colunas em grelha. */
function CartoesDepartamento({
  bloco,
  COLORS,
  onAbrir,
}: {
  bloco: FrenteDepartamento;
  COLORS: Cores;
  onAbrir: (lugarId: string) => void;
}) {
  return (
    <View style={{ gap: 10 }}>
      {bloco.linhas.map((l) => {
        const v = l.valores;
        const corpo = (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <Text style={{ color: COLORS.sub, fontSize: 14, fontWeight: "800", minWidth: 18 }}>{l.n}</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 16, fontWeight: "900", color: COLORS.text, flexShrink: 1 }} numberOfLines={1}>{l.nome}</Text>
                  {l.versao != null && l.versao > 1 && <Etiqueta texto={`v${l.versao}`} cor={COLORS.sub} />}
                </View>
                {!!l.funcao && <Text style={{ fontSize: 13, color: COLORS.sub }}>{l.funcao}</Text>}
                <EstadoChip estado={l.estado} />
                {v && foraDoTotal(l.estado) && (
                  <Text style={{ color: COR.ambar, fontSize: 13, fontWeight: "800" }}>Por corrigir: {dinheiro(v.bruto)} sem IVA, fora do total</Text>
                )}
              </View>
              {v && <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />}
            </View>
            {v ? (
              <>
                <Grelha
                  COLORS={COLORS}
                  itens={[
                    ["Salário dia", dinheiro(v.salarioDia)],
                    ["Dias", dias(v.dias)],
                    ["Valor", dinheiro(v.valor)],
                    ["Refeição", dinheiro(v.refeicao)],
                    ["Viatura", dinheiro(v.viatura)],
                    ["Material", dinheiro(v.material)],
                    ["Telefone", dinheiro(v.telefone)],
                    ["Hora extra A", dinheiro(v.heA)],
                    ["Hora extra B", dinheiro(v.heB)],
                    ["Recuperação", dinheiro(v.hr)],
                    ["IRS %", pct(v.irsPct)],
                    ["IVA %", pct(v.ivaPct)],
                  ]}
                />
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 10 }}>
                  <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase" }}>Valor final</Text>
                  <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: "900" }}>{dinheiro(v.valorFinal)}</Text>
                </View>
              </>
            ) : (
              <Text style={{ color: COLORS.sub, fontSize: 13 }}>Ainda sem folha enviada — sem valores.</Text>
            )}
          </View>
        );
        return (
          <Cartao key={l.lugarId} onPress={v ? () => onAbrir(l.lugarId) : undefined} style={{ padding: 14 }}>
            {corpo}
          </Cartao>
        );
      })}

      {/* Totais do departamento */}
      <Cartao style={{ padding: 14, borderColor: COLORS.text, borderWidth: 1.5 }}>
        <Text style={{ fontSize: 15, fontWeight: "900", color: COLORS.text, marginBottom: 8 }}>
          Total {bloco.departamento} · {bloco.totais.comFolha} de {bloco.totais.lugares} enviadas
        </Text>
        <Grelha
          COLORS={COLORS}
          itens={[
            ["Dias", dias(bloco.totais.dias)],
            ["Valor", dinheiro(bloco.totais.valor)],
            ["Refeição", dinheiro(bloco.totais.refeicao)],
            ["Viatura", dinheiro(bloco.totais.viatura)],
            ["Material", dinheiro(bloco.totais.material)],
            ["Telefone", dinheiro(bloco.totais.telefone)],
            ["Hora extra A", dinheiro(bloco.totais.heA)],
            ["Hora extra B", dinheiro(bloco.totais.heB)],
            ["Recuperação", dinheiro(bloco.totais.hr)],
          ]}
        />
        <CustoEquipa
          compacto
          totais={bloco.totais}
          style={{ borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 10, marginTop: 10 }}
        />
      </Cartao>
    </View>
  );
}

/** Grelha de rótulo/valor em 3 colunas (telemóvel). */
function Grelha({ itens, COLORS }: { itens: [string, string][]; COLORS: Cores }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
      {itens.map(([r, v]) => (
        <View key={r} style={{ width: "33.33%", paddingRight: 6 }}>
          <Text style={{ color: COLORS.sub, fontSize: 11, fontWeight: "800" }} numberOfLines={1}>{r}</Text>
          <Text style={{ color: eZero(v) ? COLORS.sub : COLORS.text, fontSize: 13, fontWeight: "700", marginTop: 1 }} numberOfLines={1}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/** O total de cada departamento e o total geral, numa tabela curta. */
function ResumoPorDepartamento({ blocos, totais, COLORS, largo }: { blocos: FrenteDepartamento[]; totais: TotaisFrente; COLORS: Cores; largo: boolean }) {
  const colunas: [string, number, "left" | "right"][] = [
    ["Departamento", 1.4, "left"],
    ["Enviadas", 1, "right"],
    ["Custo (sem IVA)", 1.3, "right"],
    ...(largo ? ([["A transferir", 1.3, "right"]] as [string, number, "right"][]) : []),
  ];
  const linha = (nome: string, t: TotaisFrente, forte = false) => (
    <View
      key={nome}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderTopWidth: forte ? 1.5 : 1,
        borderColor: forte ? COLORS.text : COLORS.border,
        gap: 8,
      }}
    >
      <Text style={{ flex: 1.4, fontSize: 14, fontWeight: forte ? "900" : "700", color: COLORS.text }} numberOfLines={1}>{nome}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: COLORS.sub, textAlign: "right" }} numberOfLines={1}>{t.comFolha} de {t.lugares}</Text>
      <Text style={{ flex: 1.3, fontSize: 14, fontWeight: forte ? "900" : "700", color: COLORS.text, textAlign: "right" }} numberOfLines={1}>{dinheiro(t.bruto)}</Text>
      {largo && <Text style={{ flex: 1.3, fontSize: 14, color: COLORS.sub, textAlign: "right" }} numberOfLines={1}>{dinheiro(t.valorFinal)}</Text>}
    </View>
  );
  return (
    <Cartao style={{ padding: 0, marginTop: 10, overflow: "hidden" }}>
      <View style={{ flexDirection: "row", paddingVertical: 10, paddingHorizontal: 14, gap: 8 }}>
        {colunas.map(([r, f, a]) => (
          <Text key={r} style={{ flex: f, color: COLORS.sub, fontSize: 11, fontWeight: "900", textTransform: "uppercase", textAlign: a }}>
            {r}
          </Text>
        ))}
      </View>
      {blocos.map((b) => linha(b.departamento, b.totais))}
      {linha("Total geral", totais, true)}
    </Cartao>
  );
}
