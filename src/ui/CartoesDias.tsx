// O editor da folha num telemóvel: um cartão por dia, com os campos do tamanho
// de um dedo. A tabela inteira (a WebView de sempre) continua a um toque, para o
// que aqui não está: dados pessoais, impostos, condições, horas extra à mão.
//
// Aqui não há contas nem gravações: cada campo manda a MESMA mensagem que a
// célula da tabela mandaria ("ws:edit" com o índice e a data da linha), e é o
// ecrã do projeto que a aplica, com as regras todas num sítio só.
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { minutesToHM } from "../calc/engine";
import type { CalcDia, Dia } from "../calc/types";
import { fmtNum, formatDatePT, weekdayShort } from "../export/buildPdfHtml";
import { escreverHora, horaCompleta, horaEscrita, textoDinheiro } from "./cartoesRegras";

const C = { bg: "#F6F7F9", card: "#FFFFFF", campo: "#F2F3F5", border: "#E5E6EA", text: "#1C1C1E", sub: "#6B6B72", danger: "#C6281C", folga: "#B3261E" };

export type Mensagem = { type: string; [k: string]: unknown };

/** Os rótulos da folha (getStrings / getCinemaStrings), já na língua dela. */
type Rotulos = Record<string, any>;

type Props = {
  dias: Dia[];
  calculos: CalcDia[];
  cinema: boolean;
  /** Salário de um dia, quando a linha não tem o seu */
  salarioDia: number;
  taxas: { rateHEA: number; rateHEB: number; rateHR: number };
  /** Salário da semana (cinema) */
  salarioSemana: number;
  notas: string;
  simbolo: string;
  lingua: string;
  rotulos: Rotulos;
  t: (k: string, o?: any) => string;
  dinheiro: (n: number) => string;
  soVer: boolean;
  /** O único dia da folha também se pode remover (folhas de uma produção) */
  podeFicarVazia: boolean;
  /** Aplica a mensagem. Devolve o índice do dia que ficou em foco, se mudou. */
  editar: (m: Mensagem) => number | void;
  confirmarRemover: (dia: string, sim: () => void) => void;
  campoData: (valor: string, mudar: (iso: string) => void, rotulo: string) => React.ReactNode;
};

const limpo = (s: unknown) => String(s ?? "").replace(/\s*:$/, "");

/** Um campo de texto que guarda o que se escreve e só larga o texto ao sair. */
function Campo({ rotulo, valor, mostra, gravar, aoSair, tipo = "texto", flex = 1, soVer, linhas }: {
  rotulo?: string;
  valor: string;
  /** O que se lê a cinzento com o campo vazio (o valor automático) */
  mostra?: string;
  /** A cada tecla */
  gravar?: (texto: string) => void;
  aoSair?: (texto: string) => void;
  tipo?: "texto" | "dinheiro" | "hora";
  flex?: number;
  soVer?: boolean;
  linhas?: boolean;
}) {
  const [texto, setTexto] = useState(valor);
  const [ativo, setAtivo] = useState(false);
  // Fechar o editor com o campo aberto desmonta-o sem "blur": grava-se aí
  const porGravar = useRef<string | null>(null);
  const sair = useRef(aoSair);
  // A função do momento em que se entrou no campo: leva a data que a linha tinha
  const aoEntrar = useRef<{ gravar?: (t: string) => void; aoSair?: (t: string) => void }>({});
  sair.current = ativo ? aoEntrar.current.aoSair : aoSair;
  useEffect(() => { if (!ativo) setTexto(valor); }, [valor, ativo]);
  useEffect(() => () => { if (porGravar.current != null) sair.current?.(porGravar.current); }, []);
  const escreve = (v: string) => {
    const novo = tipo === "hora" ? escreverHora(texto, v) : v;
    setTexto(novo);
    porGravar.current = novo;
    aoEntrar.current.gravar?.(novo);
  };
  return (
    <View style={{ flex, minWidth: 0 }}>
      {!!rotulo && <Text style={s.rotulo} numberOfLines={1}>{rotulo}</Text>}
      <TextInput
        value={texto}
        editable={!soVer}
        accessibilityLabel={rotulo}
        onFocus={() => { aoEntrar.current = { gravar, aoSair }; porGravar.current = null; setAtivo(true); }}
        onBlur={() => {
          const t = porGravar.current;
          porGravar.current = null;
          if (t != null) aoEntrar.current.aoSair?.(t);
          setAtivo(false);
        }}
        onChangeText={escreve}
        placeholder={mostra}
        placeholderTextColor={C.sub}
        keyboardType={tipo === "dinheiro" ? "decimal-pad" : tipo === "hora" ? "number-pad" : "default"}
        selectTextOnFocus={tipo !== "texto"}
        maxLength={tipo === "hora" ? 5 : undefined}
        multiline={linhas}
        style={[s.campo, tipo !== "texto" && { fontVariant: ["tabular-nums"] }, linhas && { minHeight: 90, textAlignVertical: "top" }, ativo && { borderColor: C.text }]}
      />
    </View>
  );
}

function Fila({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 10 }}>{children}</View>;
}

function Alternar({ texto, ligado, onPress, soVer }: { texto: string; ligado: boolean; onPress: () => void; soVer: boolean }) {
  return (
    <Pressable
      disabled={soVer}
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: ligado, disabled: soVer }}
      style={({ pressed }) => [s.alternar, ligado && { backgroundColor: C.folga, borderColor: C.folga }, pressed && { opacity: 0.8 }]}
    >
      <Text style={{ fontSize: 14, fontWeight: "800", color: ligado ? "#fff" : C.text }}>{texto}</Text>
    </Pressable>
  );
}

function Acao({ icone, texto, cor = C.text, onPress }: { icone: React.ComponentProps<typeof Ionicons>["name"]; texto: string; cor?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.acao, { borderColor: cor === C.text ? C.border : cor }, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icone} size={16} color={cor} />
      <Text style={{ color: cor, fontSize: 14, fontWeight: "800" }}>{texto}</Text>
    </Pressable>
  );
}

export function CartoesDias(p: Props) {
  const { dias, calculos, t, rotulos: r, soVer } = p;
  const [aberto, setAberto] = useState<number | null>(dias.length === 1 ? 0 : null);
  const [taxas, setTaxas] = useState(false);

  /** Uma mensagem que muda a lista: o dia que passou a estar em foco abre-se. */
  const mudarLista = (m: Mensagem) => {
    Keyboard.dismiss();
    const i = p.editar(m);
    setAberto(typeof i === "number" ? i : null);
  };
  const taxa = (campo: string, rotulo: string, valor: number) => (
    <Campo
      tipo="dinheiro" rotulo={`${rotulo} (${p.simbolo})`} valor={textoDinheiro(valor)} soVer={soVer}
      gravar={(v) => p.editar({ type: "ws:edit", k: "tabela", f: campo, value: v })}
    />
  );

  return (
    <View style={{ gap: 10 }}>
      {!dias.length && <Text style={s.vazio}>{t("cards_empty")}</Text>}
      {dias.map((d, i) => (
        <Cartao key={i} {...p} d={d} i={i} c={calculos[i] ?? ({} as CalcDia)} aberto={aberto === i} abrir={() => { Keyboard.dismiss(); setAberto(aberto === i ? null : i); }} mudarLista={mudarLista} />
      ))}
      {!soVer && (
        <Pressable onPress={() => mudarLista({ type: "ws:addDay" })} accessibilityRole="button" style={({ pressed }) => [s.juntar, pressed && { opacity: 0.8 }]}>
          <Ionicons name="add" size={19} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "900" }}>{t("add_day")}</Text>
        </Pressable>
      )}

      <View style={[s.cartao, { marginTop: 8 }]}>
        <Pressable onPress={() => setTaxas((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: taxas }} style={s.cabeca}>
          <Text style={[s.dia, { flex: 1 }]}>{t("cards_rates")}</Text>
          <Ionicons name={taxas ? "chevron-up" : "chevron-down"} size={18} color={C.sub} />
        </Pressable>
        {taxas && (
          <View style={s.corpo}>
            <Fila>
              {p.cinema ? taxa("salarioSemana", `${limpo(r.salary)} · ${r.weekWord}`, p.salarioSemana) : taxa("salarioDia", limpo(r.salary), p.salarioDia)}
              {taxa("rateHEA", limpo(r.overtimeA), p.taxas.rateHEA)}
            </Fila>
            <Fila>
              {taxa("rateHEB", limpo(r.overtimeB), p.taxas.rateHEB)}
              {taxa("rateHR", limpo(r.recoveryHours), p.taxas.rateHR)}
            </Fila>
          </View>
        )}
      </View>
      <View style={[s.cartao, { padding: 14 }]}>
        <Campo linhas rotulo={limpo(r.notes)} valor={p.notas} soVer={soVer} gravar={(v) => p.editar({ type: "ws:edit", k: "notas", f: "notas", value: v })} />
      </View>
      <Text style={s.ajuda}>{t("cards_rest")}</Text>
    </View>
  );
}

function Cartao({ d, i, c, aberto, abrir, mudarLista, cinema, salarioDia, simbolo, lingua, rotulos: r, t, dinheiro, soVer, podeFicarVazia, dias, editar, confirmarRemover, campoData }: Props & {
  d: Dia; i: number; c: CalcDia; aberto: boolean; abrir: () => void; mudarLista: (m: Mensagem) => void;
}) {
  // A data que a linha tem AGORA vai com cada edição: se a lista mudou por fora,
  // o ecrã deita fora a que já não é deste dia (ver export/edicaoDaLinha.ts)
  const dd = formatDatePT(d.data);
  const manda = (f: string) => (value: unknown) => void editar({ type: "ws:edit", k: "dia", i, dd, f, value });
  const diaMes = dd.slice(0, 5);
  const titulo = [weekdayShort(d.data, lingua), diaMes].filter(Boolean).join(", ") || `${t("day")} ${i + 1}`;
  const descanso = !!c.descanso;
  const horas = d.inicio || d.fim ? `${d.inicio || "…"} – ${d.fim || "…"}` : descanso ? r.toggleDayOff : "—";

  const hora = (f: "inicio" | "refeicaoTrabalho" | "fim", rotulo: string) => (
    <Campo
      tipo="hora" rotulo={rotulo} valor={d[f] ?? ""} mostra="00:00" soVer={soVer}
      gravar={(v) => { if (horaCompleta(v)) manda(f)(v); }}
      aoSair={(v) => { const h = horaEscrita(v, f === "refeicaoTrabalho"); if (h != null) manda(f)(h); }}
    />
  );
  const euros = (f: keyof Dia, rotulo: string, automatico: number) => (
    <Campo tipo="dinheiro" rotulo={`${rotulo} (${simbolo})`} valor={textoDinheiro(d[f] as number | undefined)} mostra={textoDinheiro(automatico)} soVer={soVer} gravar={manda(f)} />
  );
  const conta = (rotulo: string, valor: string) => (
    <View key={rotulo} style={s.conta}>
      <Text style={{ color: C.sub, fontSize: 13, flexShrink: 1 }}>{rotulo}</Text>
      <Text style={{ color: C.text, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{valor}</Text>
    </View>
  );
  const extra = (rotulo: string, min: number, valor: number) => (min > 0 || valor > 0 ? conta(rotulo, `${fmtNum(min / 60, 1)} h · ${dinheiro(valor)}`) : null);

  return (
    <View style={s.cartao}>
      <Pressable onPress={abrir} accessibilityRole="button" accessibilityState={{ expanded: aberto }} style={({ pressed }) => [s.cabeca, pressed && { opacity: 0.7 }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[s.dia, (d.folga || d.feriado) && { color: C.folga }]} numberOfLines={1}>{titulo}{d.feriado ? "  ★" : ""}</Text>
          <Text style={s.resumo} numberOfLines={1}>{[horas, d.descricao].filter(Boolean).join(" · ")}</Text>
        </View>
        <Text style={s.total}>{dinheiro(c.totalDia ?? 0)}</Text>
        <Ionicons name={aberto ? "chevron-up" : "chevron-down"} size={18} color={C.sub} />
      </Pressable>
      {aberto && (
        <View style={s.corpo}>
          <Fila>
            {hora("inicio", limpo(r.start))}
            {hora("refeicaoTrabalho", limpo(r.mealBreak))}
            {hora("fim", limpo(r.end))}
          </Fila>
          <Fila>
            {euros("salarioDia", limpo(r.salary), descanso ? 0 : cinema ? c.salarioDia ?? salarioDia : salarioDia)}
            {euros("ajRefeicao", limpo(r.meal), c.ajRef ?? 0)}
          </Fila>
          <Fila>
            {euros("ajViatura", limpo(r.vehicle), c.ajViat ?? 0)}
            {euros("ajMaterial", limpo(r.material), c.ajMat ?? 0)}
          </Fila>
          <Fila>
            {euros("ajTelefone", limpo(r.telephone), c.ajTel ?? 0)}
            {cinema ? <View style={{ flex: 1 }} /> : euros("ajPerDiem", limpo(r.perDiem), c.ajPer ?? 0)}
          </Fila>
          <Fila>
            <View style={{ flex: 1, minWidth: 0 }} pointerEvents={soVer ? "none" : "auto"}>
              {campoData(d.data, (iso) => { Keyboard.dismiss(); manda("data")(formatDatePT(iso)); }, limpo(r.date))}
            </View>
            <Campo rotulo={limpo(r.description)} valor={d.descricao ?? ""} soVer={soVer} gravar={manda("descricao")} />
          </Fila>
          {cinema && (
            <Fila>
              <Alternar soVer={soVer} texto={r.toggleDayOff} ligado={!!d.folga} onPress={() => { Keyboard.dismiss(); editar({ type: "ws:toggleFolga", i, dd }); }} />
              <Alternar soVer={soVer} texto={r.toggleHoliday} ligado={!!d.feriado} onPress={() => { Keyboard.dismiss(); editar({ type: "ws:toggleFeriado", i, dd }); }} />
            </Fila>
          )}
          <View style={s.contas}>
            {!descanso && conta(limpo(r.workHours), minutesToHM(c.HT_min ?? 0))}
            {!descanso && conta(limpo(r.restHours), minutesToHM(c.HD_min ?? 0))}
            {extra(limpo(r.overtimeA), c.HEA_min ?? 0, c.HEA_valor ?? 0)}
            {extra(limpo(r.overtimeB), c.HEB_min ?? 0, c.HEB_valor ?? 0)}
            {extra(limpo(r.recoveryHours), c.HR_min ?? 0, c.HR_valor ?? 0)}
          </View>
          {!soVer && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Acao icone="copy-outline" texto={t("cards_repeat")} onPress={() => mudarLista({ type: "ws:repeatDay", i, dd })} />
              {(dias.length > 1 || podeFicarVazia) && (
                <Acao icone="trash-outline" texto={t("remove_day")} cor={C.danger} onPress={() => { Keyboard.dismiss(); confirmarRemover(diaMes, () => mudarLista({ type: "ws:removeDay", i, dd })); }} />
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 16 },
  cabeca: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  corpo: { paddingHorizontal: 14, paddingBottom: 14, gap: 12 },
  dia: { color: C.text, fontSize: 16, fontWeight: "900" },
  resumo: { color: C.sub, fontSize: 14 },
  total: { color: C.text, fontSize: 16, fontWeight: "900", fontVariant: ["tabular-nums"] },
  rotulo: { color: C.sub, fontSize: 11, fontWeight: "800", marginBottom: 5 },
  // 16 px: abaixo disso o Safari do iPhone aumenta a página ao entrar no campo
  campo: { width: "100%", minHeight: 44, borderRadius: 11, borderWidth: 1.5, borderColor: C.campo, backgroundColor: C.campo, paddingHorizontal: 11, paddingVertical: 9, fontSize: 16, fontWeight: "600", color: C.text },
  alternar: { flex: 1, minHeight: 44, borderRadius: 11, borderWidth: 1.5, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  contas: { borderTopWidth: 1, borderColor: C.border, paddingTop: 10, gap: 5 },
  conta: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  acao: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1.5, borderRadius: 999, minHeight: 40, paddingHorizontal: 14 },
  juntar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 50, borderRadius: 999, backgroundColor: C.text },
  vazio: { color: C.sub, fontSize: 15, lineHeight: 21, textAlign: "center", paddingVertical: 18, paddingHorizontal: 12 },
  ajuda: { color: C.sub, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
