// src/producao/tecnico/DiasPorPreencher.tsx
//
// Por baixo da faixa da produção: os dias dela que ainda não estão na folha. Um
// toque abre a entrada e a saída; só aí o dia passa a existir na folha e a
// contar. Quem não trabalhou num dia tira-o da lista (ver diasPorPreencher.ts).
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { novoDia, fimNovoDiaDe, horasPorOmissao } from "../../storage/novoDia";
import type { ProjectState } from "../../storage/projects";
import { mascararHora, normalizarHora } from "../../storage/registoHoje";
import { useTheme } from "../../theme/ThemeProvider";
import { useProducao } from "../contexto";
import { fmtDiaMes } from "../datas";
import { diasPorPreencher, juntarDia, tirarDias } from "../diasPorPreencher";
import { tecnicoPodeEnviar } from "../estados";
import type { Ligacao } from "../tipos";
import { Botao, Campo, cursorWeb, Fila, Janela, LinkTexto } from "../ui/pecas";

/** Quantos se mostram antes do «mais N»: uma produção comprida enchia o ecrã. */
const A_VISTA = 6;

type Folha = Pick<ProjectState, "dias" | "tabela">;
type Mudar = (mudar: <P extends Folha>(p: P) => P, acrescentou: boolean) => Promise<void>;

export function DiasPorPreencher({ folha, ligacao: l, descricao, mudarFolha }: {
  folha: Folha;
  ligacao?: Ligacao;
  /** A descrição de um dia novo, já na língua da app ("Filmagem") */
  descricao: string;
  /** Grava a mudança por cima da folha como ela está nesse momento */
  mudarFolha: Mudar;
}) {
  const { COLORS } = useTheme();
  const { t, lang } = useProducao();
  const [aberto, setAberto] = useState<string | null>(null);
  const [todos, setTodos] = useState(false);
  const faltam = l && tecnicoPodeEnviar(l, !!l.producao.fechadaEm) ? diasPorPreencher(folha, l.producao) : [];
  if (!faltam.length) return null;
  const aVista = todos || faltam.length <= A_VISTA + 1 ? faltam : faltam.slice(0, A_VISTA);
  const chip = { borderWidth: 1.5, borderRadius: 999, minHeight: 36, paddingHorizontal: 13, justifyContent: "center" as const, borderColor: COLORS.border };

  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: COLORS.card }}>
      <Text style={{ color: COLORS.text, fontSize: 13, lineHeight: 18 }}>
        <Text style={{ fontWeight: "900" }}>{t("dias.titulo")}</Text> {t("dias.ajuda")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {aVista.map((d) => (
          <Pressable
            key={d}
            onPress={() => setAberto(d)}
            accessibilityRole="button"
            accessibilityLabel={t("dias.preencher", { dia: fmtDiaMes(d, lang) })}
            style={({ pressed }) => [chip, { borderStyle: "dashed" }, pressed ? { opacity: 0.7 } : null, cursorWeb]}
          >
            <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "800" }}>+ {fmtDiaMes(d, lang)}</Text>
          </Pressable>
        ))}
        {aVista.length < faltam.length && (
          <LinkTexto texto={t("dias.mais", { n: faltam.length - aVista.length })} tamanho={13} onPress={() => setTodos(true)} />
        )}
        {faltam.length > 1 && (
          <LinkTexto texto={t("dias.tirar_todos")} cor={COLORS.sub} tamanho={13} onPress={() => void mudarFolha((p) => tirarDias(p, faltam), false)} />
        )}
      </View>
      {!!aberto && (
        <JanelaDia
          key={aberto}
          dia={aberto}
          exemplo={horasPorOmissao(false, fimNovoDiaDe(folha))}
          fechar={() => setAberto(null)}
          juntar={(inicio, fim) =>
            mudarFolha((p) => juntarDia(p, novoDia(aberto, { descricao, inicio, fim })), true)}
          tirar={() => mudarFolha((p) => tirarDias(p, [aberto]), false)}
        />
      )}
    </View>
  );
}

function JanelaDia({ dia, exemplo, fechar, juntar, tirar }: {
  dia: string;
  exemplo: { inicio: string; fim: string };
  fechar: () => void;
  juntar: (inicio: string, fim: string) => Promise<void>;
  tirar: () => Promise<void>;
}) {
  const { COLORS } = useTheme();
  const { t, lang } = useProducao();
  const [horas, setHoras] = useState({ inicio: "", fim: "" });
  const [tentou, setTentou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const inicio = normalizarHora(horas.inicio), fim = normalizarHora(horas.fim);
  const erro = (h: string | null) => (tentou && !h ? t("dias.hora_invalida") : null);
  const escrever = (campo: "inicio" | "fim") => (x: string) =>
    setHoras((h) => ({ ...h, [campo]: mascararHora(x, x.length < h[campo].length) }));
  const correr = async (f: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await f();
      fechar();
    } finally {
      setOcupado(false);
    }
  };
  const guardar = () => {
    setTentou(true);
    if (inicio && fim && inicio !== fim) void correr(() => juntar(inicio, fim));
  };
  return (
    <Janela
      titulo={fmtDiaMes(dia, lang)}
      onFechar={fechar}
      erro={tentou && inicio && inicio === fim ? t("dias.horas_iguais") : null}
      botoes={
        <>
          <Botao titulo={t("dias.nao_trabalhei")} tipo="contorno" ocupado={ocupado} onPress={() => void correr(tirar)} />
          <Botao titulo={t("dias.juntar")} ocupado={ocupado} onPress={guardar} />
        </>
      }
    >
      <Fila>
        <Campo rotulo={t("dias.entrada")} valor={horas.inicio} mudar={escrever("inicio")} exemplo={exemplo.inicio} erro={erro(inicio)} teclado="numeric" maximo={5} foco />
        <Campo rotulo={t("dias.saida")} valor={horas.fim} mudar={escrever("fim")} exemplo={exemplo.fim} erro={erro(fim)} teclado="numeric" maximo={5} confirmar={guardar} />
      </Fila>
      <Text style={{ fontSize: 13, lineHeight: 18, color: COLORS.sub }}>{t("dias.resto")}</Text>
    </Janela>
  );
}
