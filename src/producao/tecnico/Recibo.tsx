// src/producao/tecnico/Recibo.tsx
//
// O recibo verde que o técnico emitiu: o PDF e os valores que lá estão, escritos
// por ele A PARTIR DO DOCUMENTO. Nunca vêm preenchidos com os da folha — a
// comparação com a folha aprovada só serve se os números vierem do recibo.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useAcao, useProducao } from "../contexto";
import { fmtDataHora } from "../datas";
import { compararRecibo, reciboDeOutraVersao, type DiferencaRecibo } from "../faturar";
import { escolherPdf } from "../ficheiros";
import type { FicheiroLocal } from "../repo";
import type { Documento, Ligacao, Recibo as ReciboEnviado, TotaisEnvio } from "../tipos";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { Aviso, Botao, Campo, Cartao, COR, dinheiro, Fila, Linha, RotuloSecao } from "../ui/pecas";
import { Texto, VerDocumento } from "./comum";
import { lerRecibo, lerValor } from "./valores";

type AoEnviar = (l: Ligacao) => Promise<void>;

export function Recibo({ ligacao: l, versao, totais, aoEnviar }: { ligacao: Ligacao; versao: number; totais: Partial<TotaisEnvio>; aoEnviar: AoEnviar }) {
  const { t } = useProducao();
  const [aTrocar, setATrocar] = useState(false);
  const fechada = !!l.producao.fechadaEm;
  const mostrar = l.recibo && !aTrocar;
  return (
    <>
      <RotuloSecao texto={t("faturar.recibo")} />
      {mostrar ? (
        <ReciboGravado recibo={l.recibo!} versao={versao} totais={totais} fechada={fechada} trocar={() => setATrocar(true)} />
      ) : fechada ? (
        <Aviso tom="alerta" texto={t("faturar.fechada")} />
      ) : (
        <FormularioRecibo
          ligacao={l}
          totais={totais}
          cancelar={l.recibo ? () => setATrocar(false) : undefined}
          aoEnviar={async (nova) => { setATrocar(false); await aoEnviar(nova); }}
        />
      )}
    </>
  );
}

/** Bate certo, ou o que não bate, campo a campo. `nota` = o que fazer. */
function Comparacao({ diferencas, nota }: { diferencas: DiferencaRecibo[]; nota: string }) {
  const { t } = useProducao();
  if (!diferencas.length) return <Aviso tom="ok" titulo={t("faturar.bate")} />;
  const campo = { base: "faturar.base", iva: "faturar.iva_isento", retencao: "faturar.retencao_dispensa", total: "faturar.total" } as const;
  return (
    <Aviso tom="alerta" titulo={t("faturar.nao_bate")}>
      {diferencas.map((d) => (
        <Text key={d.campo} style={{ color: COR.ambar, fontSize: 15, lineHeight: 21, fontWeight: "800" }}>
          {t("faturar.diferenca", { campo: t(campo[d.campo]), recibo: dinheiro(d.recibo), folha: dinheiro(d.folha) })}
        </Text>
      ))}
      <Text style={{ color: COR.ambar, fontSize: 14, lineHeight: 20 }}>{nota}</Text>
    </Aviso>
  );
}

function ReciboGravado({ recibo: r, versao, totais, fechada, trocar }: { recibo: ReciboEnviado; versao: number; totais: Partial<TotaisEnvio>; fechada: boolean; trocar: () => void }) {
  const { t, lang } = useProducao();
  const deOutra = reciboDeOutraVersao(r, versao);
  return (
    <View style={{ gap: 12 }}>
      {deOutra && <Aviso tom="alerta" titulo={t("faturar.outra_versao_titulo")} texto={t("faturar.outra_versao", { antes: r.versao, agora: versao })} />}
      <Cartao style={{ paddingVertical: 6 }}>
        {!!r.numero && <Linha rotulo={t("faturar.numero_curto")} valor={r.numero} />}
        <Linha rotulo={t("faturar.base")} valor={dinheiro(r.base)} />
        <Linha rotulo={t("faturar.iva_isento")} valor={dinheiro(r.iva)} />
        <Linha rotulo={t("faturar.retencao_dispensa")} valor={dinheiro(r.retencao)} />
        <Linha rotulo={t("faturar.total")} valor={dinheiro(r.total)} forte ajuda={t("faturar.enviado_em", { quando: fmtDataHora(r.enviadoEm, lang) })} ultima />
      </Cartao>
      <Comparacao diferencas={compararRecibo(r, totais)} nota={t("faturar.nao_bate_enviado")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {r.documento && <VerDocumento documento={r.documento} titulo={t("faturar.ver_pdf")} />}
        {!fechada && <Botao titulo={t("faturar.trocar")} icone="swap-horizontal-outline" tipo="contorno" pequeno onPress={trocar} />}
      </View>
      {fechada && <Texto pequeno>{t("faturar.fechada_com_recibo")}</Texto>}
    </View>
  );
}

function FormularioRecibo({ ligacao: l, totais, cancelar, aoEnviar }: { ligacao: Ligacao; totais: Partial<TotaisEnvio>; cancelar?: () => void; aoEnviar: AoEnviar }) {
  const { COLORS } = useTheme();
  const { repo, t } = useProducao();
  const acao = useAcao();
  const escolha = useAcao();
  const [pdf, setPdf] = useState<FicheiroLocal | null>(null);
  const [numero, setNumero] = useState("");
  const [base, setBase] = useState("");
  const [iva, setIva] = useState("");
  const [retencao, setRetencao] = useState("");
  const [tentou, setTentou] = useState(false);

  const lido = lerRecibo({ base, iva, retencao });
  const diferencas = lido ? compararRecibo(lido, totais) : [];
  // Um valor que não se percebe diz-se ao enviar (a meio da escrita é normal)
  const erro = (v: string) => (tentou && lerValor(v) == null ? t("faturar.falta_valor") : null);

  const enviar = async () => {
    setTentou(true);
    if (!pdf || !lido) return irAoPrimeiroErro();
    await acao.correr(async () => {
      let doc: Documento | null = null;
      let nova: Ligacao;
      try {
        doc = await repo.subirDocumento(l.lugarId, "recibo", pdf);
        nova = await repo.gravarRecibo(l.lugarId, { documentoId: doc.id, numero: numero.trim() || undefined, base: lido.base, iva: lido.iva, retencao: lido.retencao });
      } catch (e) {
        if (doc) repo.apagarDocumento(doc.id).catch(() => {});
        throw e;
      }
      await aoEnviar(nova);
    });
  };

  const campoValor = (rotulo: string, valor: string, mudar: (v: string) => void, ajuda?: string) => (
    <Campo rotulo={rotulo} valor={valor} mudar={mudar} teclado="decimal" sufixo="€" ajuda={ajuda} erro={erro(valor)} />
  );

  return (
    <Cartao style={{ gap: 16 }}>
      <Texto>{t("faturar.recibo_intro")}</Texto>
      <View style={{ gap: 8 }}>
        <Texto forte>{t("faturar.pdf")}</Texto>
        {pdf && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="document-attach-outline" size={22} color={COLORS.text} />
            <Text style={{ flex: 1, color: COLORS.text, fontSize: 14, fontWeight: "700" }} numberOfLines={2}>{pdf.nome}</Text>
          </View>
        )}
        <Botao
          titulo={t(pdf ? "faturar.pdf_trocar" : "faturar.pdf_escolher")}
          icone="document-outline"
          tipo="contorno"
          pequeno
          ocupado={escolha.ocupado}
          onPress={() => escolha.correr(async () => { const f = await escolherPdf(); if (f) setPdf(f); })}
        />
        {(escolha.erro || (tentou && !pdf)) && (
          <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700" }}>{escolha.erro ?? t("faturar.falta_pdf")}</Text>
        )}
      </View>
      <Campo rotulo={t("faturar.numero")} valor={numero} mudar={setNumero} maximo={60} />
      <Fila gap={16}>
        {campoValor(t("faturar.no_recibo_base"), base, setBase)}
        {campoValor(t("faturar.no_recibo_iva"), iva, setIva, t("faturar.zero_ajuda"))}
        {campoValor(t("faturar.no_recibo_retencao"), retencao, setRetencao, t("faturar.zero_ajuda"))}
      </Fila>
      {lido && (
        <View style={{ gap: 12 }}>
          <Linha rotulo={t("faturar.recibo_total")} valor={dinheiro(lido.total)} forte ultima />
          <Comparacao diferencas={diferencas} nota={t("faturar.nao_bate_ajuda")} />
        </View>
      )}
      {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {cancelar && <Botao titulo={t("comum.cancelar")} tipo="contorno" desativado={acao.ocupado} onPress={cancelar} />}
        <Botao titulo={t(diferencas.length ? "faturar.enviar_assim" : "faturar.enviar")} icone="paper-plane-outline" ocupado={acao.ocupado} onPress={enviar} />
      </View>
    </Cartao>
  );
}
