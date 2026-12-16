// app/maquete/convite.tsx — /maquete/convite?c=K7Q2MA
//
// O que o técnico vê ao abrir o link do convite: que produção, que lugar, o
// código bem grande, "Abrir na app" e "Ainda não tenho a app". Página
// pública (a sério também será: o técnico pode ainda não ter conta).
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Text, View } from "react-native";

import {
  codigoAnulado,
  encontrarPorCodigo,
  fmtPeriodo,
  funcaoDoLugar,
  linkConviteReal,
  normalizarCodigo,
} from "../../src/maquete/dados";
import { useProducoes } from "../../src/maquete/estado";
import { Botao, Cartao, ir, LinkTexto, PaginaMaquete, RotuloSecao } from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";

export default function MaqueteConvite() {
  const { COLORS } = useTheme();
  const params = useLocalSearchParams<{ c?: string }>();
  const codigo = normalizarCodigo(String(params.c ?? ""));
  const producoes = useProducoes();
  const achado = encontrarPorCodigo(producoes, codigo);
  const [semApp, setSemApp] = useState(false);

  const marca = (
    <View style={{ alignItems: "center", marginBottom: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="film-outline" size={22} color={COLORS.text} />
        <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text }}>WrapSheet</Text>
      </View>
      <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 2 }}>Folhas de horas para cinema e publicidade</Text>
    </View>
  );

  if (!achado) {
    const anulado = codigoAnulado(producoes, codigo);
    return (
      <PaginaMaquete maxWidth={560}>
        {marca}
        <Cartao style={{ alignItems: "center", gap: 10, paddingVertical: 28 }}>
          <Ionicons name="help-circle-outline" size={40} color={COLORS.sub} />
          <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text, textAlign: "center" }}>
            {anulado ? "Este convite já não é válido" : "Convite não encontrado"}
          </Text>
          <Text style={{ fontSize: 15, color: COLORS.sub, textAlign: "center", lineHeight: 21 }}>
            {anulado
              ? `A produção cancelou o convite ${codigo}. Pede-lhe um link novo.`
              : `${codigo ? `Não há nenhum convite com o código ${codigo}.` : "Este link não traz código."} Confirma o link com quem to mandou, ou escreve o código na app.`}
          </Text>
          {/* Na maquete nada é gravado: um convite criado agora só existe no separador onde nasceu */}
          {!anulado && (
            <Text style={{ fontSize: 13, color: COLORS.sub, textAlign: "center", lineHeight: 19 }}>
              Isto é uma maquete: os convites criados nela só abrem no mesmo separador. Para ver um, usa "Ver convite" na
              página da produção.
            </Text>
          )}
          <View style={{ marginTop: 6 }}>
            <Botao titulo="Escrever o código" icone="keypad-outline" onPress={() => ir("/maquete/tecnico")} />
          </View>
        </Cartao>
      </PaginaMaquete>
    );
  }

  const { producao, departamento, lugar, indice } = achado;
  // Aceite já conta como usado (igual ao ecrã da produtora e ao do técnico)
  const usado = lugar.estado !== "convidado";
  const funcao = funcaoDoLugar(lugar);
  // Só o nome que a produtora escreveu, nunca o da folha enviada: quem abre o
  // link de outro não fica a saber quem ficou com o lugar
  const nomeIndicado = usado ? "" : lugar.nome;

  const linha = (rotulo: string, valor: string) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border }}>
      <Text style={{ fontSize: 14, color: COLORS.sub }}>{rotulo}</Text>
      <Text style={{ fontSize: 14, fontWeight: "800", color: COLORS.text, flexShrink: 1, textAlign: "right" }}>{valor}</Text>
    </View>
  );

  return (
    <PaginaMaquete maxWidth={560}>
      {marca}

      <Cartao style={{ padding: 22 }}>
        <Text style={{ fontSize: 13, fontWeight: "900", color: COLORS.sub, textTransform: "uppercase", letterSpacing: 0.4, textAlign: "center" }}>
          Tens um convite para uma produção
        </Text>
        <Text style={{ fontSize: 28, fontWeight: "900", color: COLORS.text, textAlign: "center", marginTop: 8 }}>{producao.nome}</Text>
        <Text style={{ fontSize: 15, color: COLORS.sub, textAlign: "center", marginTop: 4 }}>
          {producao.produtora} · {fmtPeriodo(producao.inicio, producao.fim)}
        </Text>

        <View style={{ marginTop: 18 }}>
          {linha("Departamento", departamento.nome)}
          {linha("Lugar", funcao || `Lugar ${indice + 1}`)}
          {!!nomeIndicado && linha("Indicado para", nomeIndicado)}
        </View>

        <RotuloSecao texto="Código do convite" />
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
          {lugar.codigo.split("").map((letra, i) => (
            <View
              key={i}
              style={{ width: 44, height: 54, borderRadius: 12, borderWidth: 1.5, borderColor: COLORS.text, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.bg }}
            >
              <Text style={{ fontSize: 26, fontWeight: "900", color: COLORS.text }}>{letra}</Text>
            </View>
          ))}
        </View>
        <Text style={{ fontSize: 12, color: COLORS.sub, textAlign: "center", marginTop: 8 }}>{linkConviteReal(lugar.codigo)}</Text>

        {usado ? (
          <View style={{ marginTop: 20, flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: COLORS.bg, borderRadius: 12, padding: 12 }}>
            <Ionicons name="information-circle-outline" size={20} color={COLORS.sub} />
            <Text style={{ flex: 1, fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
              Este convite já foi aceite. Cada convite serve a uma pessoa só: se foste tu a aceitá-lo, a folha já está
              na tua lista, na app.
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 22, gap: 10 }}>
            <Botao titulo="Abrir na app" icone="open-outline" larguraToda onPress={() => ir(`/maquete/tecnico?c=${lugar.codigo}`)} />
            <Botao titulo="Ainda não tenho a app" tipo="contorno" icone="download-outline" larguraToda onPress={() => setSemApp((v) => !v)} />
          </View>
        )}

        {semApp && !usado && (
          <View style={{ marginTop: 14, backgroundColor: COLORS.bg, borderRadius: 12, padding: 14, gap: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>A conta é grátis</Text>
            <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
              Para entrares numa produção basta uma conta WrapSheet gratuita. Podes usar a app no iPhone ou no Android,
              ou no computador, no site.
            </Text>
            <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
              Depois de criares a conta, abre este link outra vez (ou escreve o código) e a folha da produção aparece já
              com o nome do filme, a produtora e as datas.
            </Text>
            <View style={{ marginTop: 4 }}>
              <LinkTexto texto="Criar conta e continuar" onPress={() => ir(`/maquete/tecnico?c=${lugar.codigo}`)} />
            </View>
          </View>
        )}
      </Cartao>

      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 16, paddingHorizontal: 4 }}>
        <Ionicons name="lock-closed-outline" size={16} color={COLORS.sub} style={{ marginTop: 2 }} />
        <Text style={{ flex: 1, fontSize: 13, color: COLORS.sub, lineHeight: 19 }}>
          Só tu preenches a tua folha. A produtora não a vê enquanto a preenches: vê apenas o que enviares, quando
          carregares em "Enviar à produção". Os outros técnicos nunca veem a tua folha.
        </Text>
      </View>
    </PaginaMaquete>
  );
}
