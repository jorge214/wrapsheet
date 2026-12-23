// src/ui/HojeCartao.tsx
// Cartão "Hoje" (25/11/2026): a porta do registo rápido. Mostra a folha em
// que se vai registar e como está o dia (por registar / em curso desde as
// 08:12 / 08:12 – 19:47), e leva a /hoje.
//
// NUNCA grava nada: o toque só abre o ecrã, e é lá — onde se vê QUE folha e
// QUE dia vão ser escritos — que um toque marca a hora. Um botão que gravasse
// daqui escrevia numa folha que a pessoa não chegou a ver.
//
// Esconde-se sem sessão e quando não há nenhuma folha onde registar (só a de
// exemplo, ou só arquivadas): primeiro cria-se a folha, pelo caminho de sempre.
// Telemóvel: na página inicial. Ecrã largo: no topo da lista de projetos.
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";
import { useAuth } from "../auth/AuthContext";
import i18n from "../i18n/i18n";
import { atualizarFolha, carregarHoje } from "../storage/gravarRegisto";
import type { ProjectState } from "../storage/projects";
import { hojeISO, proximoPasso, situacaoDoFoco, type ProximoPasso, type SituacaoFoco } from "../storage/registoHoje";
import { useSync } from "../sync/SyncProvider";
import { useTheme } from "../theme/ThemeProvider";
import { dataMedia, estadoDaLinha, nomeDaFolha } from "./hojeTexto";
import { rotaHoje } from "./rotaHoje";

const VERDE = "#137a3a";

type Resumo = {
  folha: ProjectState;
  situacao: SituacaoFoco;
  passo: ProximoPasso;
  /** O dia do alvo (hoje, ou ontem quando há um turno aberto que passou a meia-noite) */
  data: string;
  hoje: string;
};

export function HojeCartao({ style }: { style?: any }) {
  const { COLORS } = useTheme();
  const { t } = useTranslation();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { versaoDados } = useSync();
  // undefined = ainda a ler (o cartão não ocupa lugar até se saber se aparece)
  const [resumo, setResumo] = useState<Resumo | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setResumo(null);
        return;
      }
      let vivo = true;
      const ler = async (): Promise<string | null> => {
        const agora = new Date();
        const d = await carregarHoje({ agora });
        if (!vivo) return null;
        const folha = d.alvo ? d.candidatas.find((p) => p.id === d.alvo!.projetoId) : undefined;
        if (!d.alvo || !folha) {
          setResumo(null);
          return null;
        }
        const situacao = situacaoDoFoco(folha, d.alvo.foco);
        setResumo({ folha, situacao, passo: proximoPasso(situacao), data: d.alvo.foco.data, hoje: hojeISO(agora) });
        return folha.id;
      };
      (async () => {
        try {
          const id = await ler();
          // A Entrada pode ter sido marcada noutro aparelho: traz-se a cópia da
          // cloud dessa folha (um pedido pequeno, no máximo a cada 30 s) e, se
          // mudou, o cartão diz a verdade em vez de "por registar".
          if (id && (await atualizarFolha(userId, id)) && vivo) await ler();
        } catch {
          /* fica como estava */
        }
      })();
      return () => {
        vivo = false;
      };
    }, [userId, versaoDados])
  );

  if (!userId || !resumo) return null;

  const { folha, situacao, passo } = resumo;
  const nome = nomeDaFolha(folha, i18n.language, (k, o) => String(t(k, o as any)));
  const titulo = t("hoje_card_title", { data: dataMedia(resumo.hoje, i18n.language), defaultValue: "Hoje · {{data}}" });

  let estado: string;
  if (situacao.tipo === "linha") {
    const l = situacao.linha;
    if (l.estado === "em_curso" && resumo.data !== resumo.hoje) {
      // turno que começou ontem e ainda não tem Saída
      estado = t("hoje_card_desde_ontem", { hora: l.inicio, defaultValue: "Em curso desde ontem às {{hora}}" });
    } else if (l.semTrabalho) {
      estado = t("hoje_sem_trabalho", { defaultValue: "Sem trabalho" });
    } else if (l.folga && l.estado === "por_registar") {
      estado = t("hoje_folga", { defaultValue: "Folga" });
    } else if (l.porOmissao) {
      // só as horas com que a linha nasceu: para o registo, o dia está por fazer
      estado = t("hoje_por_registar", { defaultValue: "Por registar" });
    } else {
      estado = estadoDaLinha(l, (k, o) => String(t(k, o as any)));
    }
  } else if (situacao.tipo === "falta") {
    estado = t("hoje_por_registar", { defaultValue: "Por registar" });
  } else if (situacao.tipo === "fora_da_semana") {
    estado = t("hoje_card_fora", { defaultValue: "Hoje não faz parte desta semana" });
  } else {
    estado = t("hoje_card_varias", { defaultValue: "Mais de uma linha neste dia" });
  }

  const emCurso = situacao.tipo === "linha" && situacao.linha.estado === "em_curso";
  const botao =
    passo === "entrada"
      ? t("hoje_entrada", { defaultValue: "Entrada" })
      : passo === "saida"
        ? t("hoje_saida", { defaultValue: "Saída" })
        : t("hoje_ver", { defaultValue: "Ver" });
  const cheio = passo !== "ver";

  return (
    <Pressable
      onPress={() => router.push(rotaHoje())}
      accessibilityRole="button"
      accessibilityLabel={[titulo, nome, estado, botao].join(", ")}
      style={({ pressed, hovered }: any) => [
        {
          flexDirection: "row",
          alignItems: "center",
          borderRadius: 16,
          borderWidth: 2,
          borderColor: COLORS.border,
          backgroundColor: COLORS.card,
          padding: 16,
          marginBottom: 12,
        },
        Platform.OS === "web" && hovered && { borderColor: COLORS.text },
        Platform.OS === "web" ? ({ cursor: "pointer" } as any) : null,
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      <View style={{ flex: 1, paddingRight: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="time-outline" size={16} color={COLORS.sub} style={{ marginRight: 6 }} />
          <Text style={{ flex: 1, fontSize: 13, fontWeight: "800", color: COLORS.sub }} numberOfLines={1}>
            {titulo}
          </Text>
        </View>
        <Text style={{ fontSize: 17, fontWeight: "900", color: COLORS.text, marginTop: 4 }} numberOfLines={1}>
          {nome}
        </Text>
        <Text style={{ fontSize: 14, fontWeight: emCurso ? "800" : "500", color: emCurso ? VERDE : COLORS.sub, marginTop: 2 }} numberOfLines={2}>
          {estado}
        </Text>
      </View>
      {/* Parece um botão mas é só o rótulo do passo seguinte: quem recebe o
          toque é o cartão inteiro. (Um Pressable dentro de outro deixava de
          ser um botão para o VoiceOver — ver o olho do cartão-resumo.) */}
      <View
        style={{
          minWidth: 84,
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: 999,
          alignItems: "center",
          borderWidth: 2,
          borderColor: COLORS.text,
          backgroundColor: cheio ? COLORS.text : "transparent",
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "900", color: cheio ? COLORS.bg : COLORS.text }} numberOfLines={1}>
          {botao}
        </Text>
      </View>
    </Pressable>
  );
}
