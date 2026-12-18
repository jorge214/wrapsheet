// src/producao/tecnico/FaixaProducao.tsx
//
// A faixa por cima da folha do técnico quando ela é de uma produção: em que pé
// está e o passo seguinte (enviar, despesas, faturar). Só informa e navega.
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Text, View } from "react-native";

import type { ProjectState } from "../../storage/projects";
import { useTheme } from "../../theme/ThemeProvider";
import { useProducao } from "../contexto";
import { fmtData, fmtDataHora } from "../datas";
import { folhaFechada, tecnicoPodeEnviar } from "../estados";
import { porEnviar } from "../folhaEnvio";
import type { Ligacao, LigacaoCancelada } from "../tipos";
import { Botao, COR, EstadoChip, ir } from "../ui/pecas";
import { fraseCancelada } from "./comum";

export function FaixaProducao({
  folha, ligacao: l, cancelada, antesDeSair,
}: {
  folha: Pick<ProjectState, "id" | "dias" | "tabela" | "projeto">;
  ligacao?: Ligacao;
  cancelada?: LigacaoCancelada;
  /** Acaba de gravar o que se estava a escrever na folha: o ecrã seguinte lê-a */
  antesDeSair?: () => Promise<void>;
}) {
  const { COLORS } = useTheme();
  const { t, lang, rotas } = useProducao();
  const abrir = async (href: string) => {
    await antesDeSair?.();
    ir(href);
  };

  const caixa = (conteudo: React.ReactNode, alerta: boolean) => (
    <View
      style={{
        flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 8,
        paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1,
        borderBottomColor: alerta ? COR.ambarBorda : COLORS.border, backgroundColor: alerta ? COR.ambarFundo : COLORS.card,
      }}
    >
      {conteudo}
    </View>
  );
  const texto = (s: string, alerta: boolean) => (
    <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 220, color: alerta ? COR.ambar : COLORS.text, fontSize: 13, lineHeight: 18 }}>{s}</Text>
  );

  if (!l) {
    if (!cancelada) return null;
    return caixa(
      <>
        <Ionicons name="unlink-outline" size={18} color={COR.ambar} />
        {texto(fraseCancelada(cancelada, t), true)}
      </>,
      true
    );
  }

  const ultima = l.versoes[l.versoes.length - 1];
  const podeEnviar = tecnicoPodeEnviar(l, !!l.producao.fechadaEm);
  const mudou = podeEnviar && porEnviar(folha, l);
  const devolvida = l.estado === "devolvida" && podeEnviar;
  // Aprovada (ou paga) é sempre a última versão enviada. Se a folha mudou depois
  // dela, o que aqui se vê não é o que a produtora aprovou: o recibo faz-se pelo
  // "Pronto a faturar", que lê a versão aprovada.
  const fechada = folhaFechada(l.estado);
  const diferenteDaAprovada = fechada && !!ultima && porEnviar(folha, l);
  const alerta = devolvida || diferenteDaAprovada;
  const vAprovada = l.aprovadaVersao ?? ultima?.versao ?? 1;
  const frase =
    diferenteDaAprovada ? t("faixa.diferente_da_aprovada", { v: vAprovada })
    : l.estado === "paga" ? t("faixa.paga", { data: fmtData(l.pagaEm ?? "") })
    : l.estado === "aprovada" ? t("faixa.aprovada", { v: vAprovada })
    : l.conviteFechado ? t("faixa.sem_convite")
    : l.producao.fechadaEm ? t("faixa.fechada")
    : devolvida ? t("faixa.devolvida", { nota: l.nota ?? "" })
    : !ultima ? t("faixa.aceite")
    : mudou ? t("faixa.por_enviar", { v: ultima.versao })
    : t("faixa.enviada", { v: ultima.versao, quando: fmtDataHora(ultima.enviadoEm, lang) });

  return caixa(
    <>
      <EstadoChip estado={l.estado} />
      {texto(frase, alerta)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {podeEnviar && (
          <>
            <Botao titulo={t("faixa.despesas")} icone="receipt-outline" tipo="contorno" pequeno onPress={() => abrir(rotas.despesas(folha.id))} />
            <Botao
              titulo={t(ultima ? "faixa.enviar_outra" : "faixa.enviar")}
              icone="paper-plane-outline"
              tipo={!ultima || mudou || devolvida ? "cheio" : "contorno"}
              pequeno
              onPress={() => abrir(rotas.enviar(folha.id))}
            />
          </>
        )}
        {fechada && <Botao titulo={t("faixa.faturar")} icone="receipt-outline" pequeno onPress={() => abrir(rotas.faturar(folha.id))} />}
      </View>
    </>,
    alerta
  );
}
