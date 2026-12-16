// app/maquete/producoes.tsx
//
// MAQUETE "WrapSheet Produção" — lado da PRODUTORA: a lista das produções, com
// uma caixa para procurar (filme, produtora, agência, cliente/produto, datas).
// Dados de exemplo em memória (src/maquete/estado.ts): nada é gravado.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, Platform, Text, TextInput, View } from "react-native";

import { fmtPeriodo, logosDaProducao, procurarProducoes, type EstadoLugar, type Producao } from "../../src/maquete/dados";
import { reporMaquete, useProducoes } from "../../src/maquete/estado";
import { resumoProducao } from "../../src/maquete/frente";
import {
  Botao,
  Cabecalho,
  Cartao,
  COR,
  corDoEstado,
  CustoEquipa,
  Etiqueta,
  ir,
  LinkTexto,
  PaginaMaquete,
  RotuloSecao,
  TagFase2,
  useToast,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";
import { useIsWide } from "../../src/ui/useBreakpoint";

/** "2 enviadas", "1 convidado"… (plural simples) */
const PLURAL: Record<EstadoLugar, [string, string]> = {
  convidado: ["convidado", "convidados"],
  aceite: ["aceite", "aceites"],
  enviada: ["enviada", "enviadas"],
  aprovada: ["aprovada", "aprovadas"],

  devolvida: ["devolvida", "devolvidas"],
};
const ORDEM: EstadoLugar[] = ["convidado", "aceite", "enviada", "devolvida", "aprovada"];

export default function MaqueteProducoes() {
  const todas = useProducoes();
  const [procura, setProcura] = useState("");
  const producoes = procurarProducoes(todas, procura);
  const wide = useIsWide();
  const toast = useToast();
  const { COLORS } = useTheme();

  // Dois cartões por fila no computador, um no telemóvel
  const filas: Producao[][] = [];
  const porFila = wide ? 2 : 1;
  for (let i = 0; i < producoes.length; i += porFila) filas.push(producoes.slice(i, i + porFila));

  return (
    <PaginaMaquete sobreposto={toast.elemento}>
      <Cabecalho
        titulo="Produções"
        subtitulo="Maré Alta Filmes · área da produtora (só no computador, em wrapsheet-app.com)"
        direita={<Botao titulo="Nova produção" icone="add" onPress={() => ir("/maquete/nova")} />}
      />

      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14 }}>
        <Ionicons name="information-circle-outline" size={20} color={COLORS.sub} style={{ marginTop: 1 }} />
        <Text style={{ flex: 1, color: COLORS.text, fontSize: 14, lineHeight: 20 }}>
          Cada produção tem departamentos e, em cada departamento, um lugar por técnico. Cada lugar tem um
          convite. O técnico preenche a folha dele na app, como sempre, e envia-a. Aqui só aparece o que ele
          enviou.
        </Text>
      </View>

      {/* ── Procurar ── */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, marginTop: 14 }}>
        <Ionicons name="search" size={18} color={COLORS.sub} />
        <TextInput
          value={procura}
          onChangeText={setProcura}
          placeholder={wide ? "Procurar por filme, agência, cliente ou mês" : "Filme, agência, cliente, mês…"}
          placeholderTextColor={COLORS.sub}
          accessibilityLabel="Procurar produções"
          autoCorrect={false}
          style={[{ flex: 1, minWidth: 0, fontSize: 16, color: COLORS.text, paddingVertical: 12 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null]}
        />
        {!!procura && <LinkTexto texto="Limpar" cor={COLORS.sub} onPress={() => setProcura("")} />}
      </View>

      <RotuloSecao
        texto={
          procura.trim()
            ? `${producoes.length} de ${todas.length} produções`
            : `${producoes.length} ${producoes.length === 1 ? "produção" : "produções"}`
        }
      />

      <View style={{ gap: 14 }}>
        {filas.map((fila, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 14 }}>
            {fila.map((p) => (
              <View key={p.id} style={{ flex: 1 }}>
                <CartaoProducao p={p} />
              </View>
            ))}
            {fila.length < porFila && <View style={{ flex: 1 }} />}
          </View>
        ))}
        {producoes.length === 0 && (
          <Cartao>
            <Text style={{ color: COLORS.sub }}>
              {todas.length ? `Nenhuma produção com «${procura.trim()}».` : "Ainda não há produções."}
            </Text>
          </Cartao>
        )}
      </View>

      <View style={{ marginTop: 28, alignItems: "center", gap: 6 }}>
        <Text style={{ color: COLORS.sub, fontSize: 13, textAlign: "center" }}>
          Mexeu nas coisas e quer ver tudo como estava no início?
        </Text>
        <View style={{ alignSelf: "center" }}>
          <LinkTexto
            texto="Repor os dados de exemplo"
            cor={COLORS.sub}
            onPress={() => {
              reporMaquete();
              setProcura("");
              toast.mostrar("Dados de exemplo repostos");
            }}
          />
        </View>
      </View>
    </PaginaMaquete>
  );
}

function CartaoProducao({ p }: { p: Producao }) {
  const { COLORS } = useTheme();
  const r = resumoProducao(p);
  const fracao = r.lugares ? r.enviadas / r.lugares : 0;
  const ninguem = r.enviadas === 0 && r.porEstado.aceite === 0;
  // No cartão cabe um: o do cliente, que é o que mais depressa se reconhece
  const logos = logosDaProducao(p);
  const logo = logos.find((l) => l.dono === "cliente") ?? logos[0];
  const gente = [p.agencia, p.cliente].filter(Boolean).join(" · ");

  return (
    <Cartao onPress={() => ir(`/maquete/producao?id=${encodeURIComponent(p.id)}`)} style={{ gap: 12, height: "100%" }}>
      {/* Nome, produtora, datas */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        {logo ? (
          <View style={{ borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: "#fff", padding: 4 }}>
            <Image source={{ uri: logo.uri }} accessibilityLabel={`Logótipo: ${logo.rotulo}`} style={{ width: 84, height: 34 }} resizeMode="contain" />
          </View>
        ) : (
          <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="film-outline" size={22} color={COLORS.text} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 18, fontWeight: "900", color: COLORS.text }} numberOfLines={2}>{p.nome}</Text>
          <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 3 }}>
            {fmtPeriodo(p.inicio, p.fim)} · {p.departamentos.map((d) => d.nome).join(" · ") || "sem departamentos"}
          </Text>
          {!!gente && <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 2 }}>{gente}</Text>}
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.sub} style={{ marginTop: 2 }} />
      </View>

      {/* Estado geral */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {r.tudoAprovado ? (
          <>
            <Etiqueta texto="Tudo aprovado" cor={COR.verde} cheia icone="checkmark-done" />
            <TagFase2 />
          </>
        ) : r.lugares === 0 ? (
          <Etiqueta texto="Sem lugares" cor={COLORS.sub} icone="people-outline" />
        ) : ninguem ? (
          <Etiqueta texto="À espera dos técnicos" cor={COLORS.sub} icone="hourglass-outline" />
        ) : (
          <Etiqueta texto="Em curso" cor={COLORS.text} icone="time-outline" />
        )}
      </View>

      {/* Folhas enviadas */}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "800", color: COLORS.text }}>
            {r.enviadas} de {r.lugares} folhas enviadas
          </Text>
          {r.emFalta > 0 && <Text style={{ fontSize: 13, color: COLORS.sub }}>{r.emFalta} em falta</Text>}
        </View>
        <View style={{ height: 6, borderRadius: 999, backgroundColor: COLORS.border, overflow: "hidden" }}>
          <View style={{ width: `${Math.round(fracao * 100)}%`, height: "100%", borderRadius: 999, backgroundColor: r.tudoAprovado ? COR.verde : COLORS.text }} />
        </View>
      </View>

      {/* Lugares por estado */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {ORDEM.filter((e) => r.porEstado[e] > 0).map((e) => {
          const m = corDoEstado(e, COLORS);
          const n = r.porEstado[e];
          return <Etiqueta key={e} texto={`${n} ${PLURAL[e][n === 1 ? 0 : 1]}`} cor={m.cor} cheia={m.cheia} fundo={m.fundo} icone={m.icone} />;
        })}
        {r.temFase2 && !r.tudoAprovado && (
          <View style={{ justifyContent: "center" }}>
            <TagFase2 />
          </View>
        )}
      </View>

      {/* Dinheiro */}
      <CustoEquipa
        compacto
        totais={r.totais}
        style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, marginTop: "auto" as any }}
      />
    </Cartao>
  );
}
