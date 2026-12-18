// src/producao/produtora/lugares.tsx
//
// Escrever os lugares de um departamento (quantos, e quem se espera em cada um),
// com a "equipa habitual": quem já trabalhou com a mesma produtora entra com um
// toque. Só nomes e funções, nunca valores. Usado ao criar a produção, ao juntar
// lugares e ao trocar uma pessoa.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { sugestoesPara, type PessoaHabitual } from "../procurar";
import { estiloCampo, estiloToque, LinkTexto } from "../ui/pecas";
import { quantos } from "./comum";
import type { LugarForm } from "./formulario";

/** Quantas pessoas se mostram antes do "Ver mais". */
const POUCAS = 4;

/** As pessoas sugeridas para um departamento. Vazia = não aparece nada. */
export function EquipaHabitual({ equipa, departamento, produtora, escolher }: { equipa: PessoaHabitual[]; departamento: string; produtora: string; escolher: (p: PessoaHabitual) => void }) {
  const { COLORS } = useTheme();
  const [todas, setTodas] = useState(false);
  const { doDepartamento, outros } = sugestoesPara(equipa, departamento);
  const pessoas = [...doDepartamento, ...outros];
  if (!pessoas.length) return null;
  const visiveis = todas ? pessoas : pessoas.slice(0, POUCAS);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>Equipa habitual: já {pessoas.length === 1 ? "trabalhou" : "trabalharam"} com {produtora.trim()}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {visiveis.map((p) => {
          const noutro = !doDepartamento.includes(p) && p.departamento;
          return (
            <Pressable
              key={p.nome}
              onPress={() => escolher(p)}
              accessibilityRole="button"
              accessibilityLabel={`Juntar ${p.nome}`}
              style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 })}
            >
              <Ionicons name="person-add-outline" size={15} color={COLORS.text} />
              <View style={{ flexShrink: 1 }}>
                <Text numberOfLines={1} style={{ color: COLORS.text, fontSize: 14, fontWeight: "800" }}>{p.nome}</Text>
                <Text numberOfLines={1} style={{ color: COLORS.sub, fontSize: 12 }}>
                  {[p.funcao || noutro, noutro && p.funcao ? noutro : "", quantos(p.vezes, "produção", "produções")].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {pessoas.length > POUCAS && (
        <LinkTexto tamanho={13} cor={COLORS.sub} texto={todas ? "Ver menos" : `Ver mais (${pessoas.length - POUCAS})`} onPress={() => setTodas(!todas)} />
      )}
    </View>
  );
}

/** Uma linha por lugar: nome e função, os dois opcionais. `primeiro` = o número
 *  do primeiro (num departamento que já tem lugares, não começa em 1). */
export function ListaLugares({ lugares, mudar, primeiro = 1 }: { lugares: LugarForm[]; mudar: (l: LugarForm[]) => void; primeiro?: number }) {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const escrever = (i: number, campo: keyof LugarForm, v: string) => mudar(lugares.map((l, j) => (j === i ? { ...l, [campo]: v } : l)));
  const caixa = (i: number, campo: keyof LugarForm, exemplo: string, rotulo: string) => (
    <TextInput
      value={lugares[i][campo]}
      onChangeText={(v) => escrever(i, campo, v)}
      placeholder={exemplo}
      placeholderTextColor={COLORS.sub}
      accessibilityLabel={`Lugar ${primeiro + i}: ${rotulo}`}
      maxLength={80}
      style={[estiloCampo(COLORS), largo ? { flex: 1 } : { width: "100%" }, { fontSize: 16, paddingVertical: 8 }]}
    />
  );
  return (
    <View style={{ gap: largo ? 8 : 14 }}>
      {lugares.map((_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: largo ? "center" : "flex-start", gap: 8 }}>
          <Text style={{ width: 22, color: COLORS.sub, fontWeight: "800", fontSize: 14, textAlign: "center", paddingTop: largo ? 0 : 10 }}>{primeiro + i}</Text>
          <View style={{ flex: 1, minWidth: 0, flexDirection: largo ? "row" : "column", gap: largo ? 8 : 6 }}>
            {caixa(i, "nome", "Nome (opcional)", "nome")}
            {caixa(i, "funcao", "Função (opcional)", "função")}
          </View>
          {lugares.length > 1 && (
            <Pressable
              onPress={() => mudar(lugares.filter((_x, j) => j !== i))}
              accessibilityRole="button"
              accessibilityLabel={`Tirar o lugar ${primeiro + i}`}
              hitSlop={4}
              style={estiloToque({ width: 32, height: 40, alignItems: "center", justifyContent: "center" })}
            >
              <Ionicons name="close" size={18} color={COLORS.sub} />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

