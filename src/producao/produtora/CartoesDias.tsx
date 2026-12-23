// src/producao/produtora/CartoesDias.tsx
//
// A folha recebida, no telefone: um cartão por dia, com os valores que o motor
// dá. A folha inteira encolhida a 360 px não se lia; continua a um toque.
import React from "react";
import { Text, View } from "react-native";

import { calcProject } from "../../calc/project";
import type { CalcDia, Dia } from "../../calc/types";
import { useTheme } from "../../theme/ThemeProvider";
import { fmtData } from "../datas";
import { folhaSegura } from "../folhaSegura";
import type { Envio } from "../tipos";
import { Cartao, dinheiro, Linha } from "../ui/pecas";

const h = (n: number) => `${String(n).replace(".", ",")} h`;

/** As linhas de um dia: só o que tem valor. */
function linhas(d: Dia, c: CalcDia): { rotulo: string; valor: string }[] {
  const emTrabalho = (x: string | undefined) => (x && x !== "00:00" ? x : "");
  return [
    { rotulo: "Refeição em trabalho", valor: emTrabalho(d.refeicaoTrabalho) },
    { rotulo: "2.ª refeição em trabalho", valor: emTrabalho(d.jantarTrabalho) },
    { rotulo: "Transporte", valor: d.tempoTransporteMin ? `${d.tempoTransporteMin} min` : "" },
    { rotulo: d.meioDia ? "Salário (meio dia)" : "Salário", valor: c.salarioDia ? dinheiro(c.salarioDia) : "" },
    { rotulo: `Hora extra A${c.HEA_h ? ` (${h(c.HEA_h)})` : ""}`, valor: c.HEA_valor ? dinheiro(c.HEA_valor) : "" },
    { rotulo: `Hora extra B${c.HEB_h ? ` (${h(c.HEB_h)})` : ""}`, valor: c.HEB_valor ? dinheiro(c.HEB_valor) : "" },
    { rotulo: `Recuperação${c.HR_h ? ` (${h(c.HR_h)})` : ""}`, valor: c.HR_valor ? dinheiro(c.HR_valor) : "" },
    { rotulo: "Refeição", valor: c.ajRef ? dinheiro(c.ajRef) : "" },
    { rotulo: "Viatura", valor: c.ajViat ? dinheiro(c.ajViat) : "" },
    { rotulo: "Material", valor: c.ajMat ? dinheiro(c.ajMat) : "" },
    { rotulo: "Telefone", valor: c.ajTel ? dinheiro(c.ajTel) : "" },
    { rotulo: "Per diem", valor: c.ajPer ? dinheiro(c.ajPer) : "" },
  ].filter((x) => x.valor);
}

export function CartoesDias({ e }: { e: Envio }) {
  const { COLORS } = useTheme();
  const f = folhaSegura(e.folha);
  const { calc } = calcProject({ formato: f.formato, dias: f.dias, tabela: f.tabela, fiscal: f.fiscal });
  return (
    <View style={{ gap: 12 }}>
      {f.dias.map((d, i) => (
        <Cartao key={i} style={{ paddingVertical: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Text accessibilityRole="header" style={{ color: COLORS.text, fontSize: 16, fontWeight: "900" }}>{d.data ? fmtData(d.data) : "Sem data"}</Text>
            <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "900" }}>{d.inicio && d.fim ? `${d.inicio} – ${d.fim}` : "Sem horas"}</Text>
          </View>
          {!!(d.descricao || d.continuo) && (
            <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20, marginTop: 2 }}>{[d.descricao, d.continuo && "horário contínuo"].filter(Boolean).join(" · ")}</Text>
          )}
          <View style={{ marginTop: 4 }}>
            {linhas(d, calc[i]).map((x) => <Linha key={x.rotulo} {...x} />)}
            <Linha rotulo="Total do dia" valor={dinheiro(calc[i].totalDia)} forte ultima />
          </View>
        </Cartao>
      ))}
    </View>
  );
}
