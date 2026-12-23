// src/producao/tecnico/Despesas.tsx
//
// As despesas do técnico numa produção, cada uma com o documento: ver, juntar,
// editar e apagar. Ficam gravadas logo, mas só chegam à produtora dentro de um
// envio.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, Platform, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useAcao, useProducao } from "../contexto";
import { dataValida, fmtData } from "../datas";
import { escolherDocumento } from "../ficheiros";
import { fmtNif } from "../ficha";
import type { FicheiroLocal } from "../repo";
import type { Despesa, Documento, Ligacao, TipoDespesa } from "../tipos";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { Aviso, Botao, BotaoCopiar, BotaoJuntar, Campo, CampoData, Cartao, dinheiro, Etiqueta, Fila, Janela } from "../ui/pecas";
import { OpcaoCartao, Texto, VerDocumento } from "./comum";
import { explicaTipo } from "./explicaTipo";
import { escreverValor, lerValor } from "./valores";

const TIPOS: readonly TipoDespesa[] = ["faturada", "reembolso"];

export function Despesas({ ligacao: l, aoMudar, aoAbrir }: {
  ligacao: Ligacao;
  /** Relê a ligação: os totais e a faixa da folha dependem das despesas */
  aoMudar: () => Promise<void>;
  /** Há um formulário aberto por guardar? (para o "Enviar" não o perder) */
  aoAbrir?: (aberto: boolean) => void;
}) {
  const { t } = useProducao();
  /** "nova", o id da que se está a editar, ou nada */
  const [aberta, setAberta] = useState<string | null>(null);
  const [aApagar, setAApagar] = useState<Despesa | null>(null);
  const abrir = (x: string | null) => { setAberta(x); aoAbrir?.(x !== null); };

  const formulario = (d?: Despesa) => (
    <FormularioDespesa
      key={d?.id ?? "nova"}
      ligacao={l}
      despesa={d}
      cancelar={() => abrir(null)}
      aoGuardar={async () => { await aoMudar(); abrir(null); }}
    />
  );

  return (
    <View style={{ gap: 10 }}>
      {!l.despesas.length && aberta !== "nova" && <Texto pequeno>{t("despesas.vazio")}</Texto>}
      {l.despesas.map((d) => (aberta === d.id ? formulario(d) : <LinhaDespesa key={d.id} despesa={d} editar={() => abrir(d.id)} apagar={() => setAApagar(d)} />))}
      {aberta === "nova" ? formulario() : aberta === null && (
        <View style={{ flexDirection: "row" }}>
          <BotaoJuntar texto={t("despesas.juntar")} onPress={() => abrir("nova")} />
        </View>
      )}
      {aApagar && <ApagarDespesa despesa={aApagar} enviada={l.versoes.length > 0} aoMudar={aoMudar} fechar={() => setAApagar(null)} />}
    </View>
  );
}

function LinhaDespesa({ despesa: d, editar, apagar }: { despesa: Despesa; editar: () => void; apagar: () => void }) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  return (
    <Cartao style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexShrink: 1, gap: 4 }}>
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{d.descricao}</Text>
          <Texto pequeno>{fmtData(d.data)}</Texto>
          <Etiqueta texto={t(`despesas.${d.tipo}_curto`)} cor={d.tipo === "faturada" ? COLORS.text : COLORS.sub} />
        </View>
        <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "900" }}>{dinheiro(d.valor)}</Text>
      </View>
      {!d.documento && <Aviso tom="alerta" texto={t("despesas.sem_documento")} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {d.documento && <VerDocumento documento={d.documento} titulo={t("despesas.ver")} />}
        <Botao titulo={t("despesas.editar")} tipo="contorno" pequeno onPress={editar} />
        <Botao titulo={t("despesas.apagar")} tipo="contorno" pequeno onPress={apagar} />
      </View>
    </Cartao>
  );
}

function ApagarDespesa({ despesa: d, enviada, aoMudar, fechar }: { despesa: Despesa; enviada: boolean; aoMudar: () => Promise<void>; fechar: () => void }) {
  const { COLORS } = useTheme();
  const { repo, t } = useProducao();
  const acao = useAcao();
  const apagar = async () => {
    if (await acao.correr(async () => { await repo.apagarDespesa(d.id); await aoMudar(); })) fechar();
  };
  return (
    <Janela
      titulo={t("despesas.apagar_titulo")}
      onFechar={fechar}
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo={t("comum.cancelar")} tipo="contorno" onPress={fechar} />
          <Botao titulo={t("despesas.apagar")} ocupado={acao.ocupado} onPress={apagar} />
        </>
      }
    >
      <Texto cor={COLORS.text}>{t(enviada ? "despesas.apagar_texto_enviada" : "despesas.apagar_texto", { descricao: d.descricao, valor: dinheiro(d.valor) })}</Texto>
    </Janela>
  );
}

/** O NIF que tem de estar no documento, à mão para o dar na caixa da loja. */
function NifDaProdutora({ producao: p }: { producao: Ligacao["producao"] }) {
  const { t } = useProducao();
  return (
    <Aviso tom="alerta" titulo={t("despesas.nif_titulo")} texto={t(p.nif.trim() ? "despesas.nif_texto" : "despesas.nif_falta")}>
      {!!p.nif.trim() && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Texto forte>{p.produtora}</Texto>
          <Texto forte>{t("despesas.nif", { nif: fmtNif(p.nif) })}</Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <BotaoCopiar texto={fmtNif(p.nif).replace(/ /g, "")} titulo={t("despesas.copiar_nif")} />
            <BotaoCopiar texto={p.produtora} titulo={t("despesas.copiar_nome")} />
          </View>
        </View>
      )}
    </Aviso>
  );
}

function FormularioDespesa({ ligacao: l, despesa: d, aoGuardar, cancelar }: { ligacao: Ligacao; despesa?: Despesa; aoGuardar: () => Promise<void>; cancelar: () => void }) {
  const { COLORS } = useTheme();
  const { repo, t } = useProducao();
  const acao = useAcao();
  const escolha = useAcao();
  const [tipo, setTipo] = useState<TipoDespesa | null>(d?.tipo ?? null);
  const [descricao, setDescricao] = useState(d?.descricao ?? "");
  const [data, setData] = useState(d?.data ?? "");
  const [valor, setValor] = useState(d ? escreverValor(d.valor) : "");
  const [ficheiro, setFicheiro] = useState<FicheiroLocal | null>(null);
  const [tentou, setTentou] = useState(false);

  const n = lerValor(valor);
  const erros = {
    descricao: descricao.trim() ? null : t("despesas.falta_descricao"),
    data: dataValida(data) ? null : t("despesas.falta_data"),
    valor: n ? null : t("despesas.falta_valor"),
    documento: ficheiro || d?.documento ? null : t("despesas.falta_documento"),
  };

  const escolher = (origem: "fotografia" | "ficheiro") =>
    escolha.correr(async () => {
      const f = await escolherDocumento(origem);
      if (f) setFicheiro(f);
    });

  const guardar = async () => {
    setTentou(true);
    if (!tipo || Object.values(erros).some(Boolean)) return irAoPrimeiroErro();
    await acao.correr(async () => {
      let novo: Documento | null = null;
      try {
        if (ficheiro) novo = await repo.subirDocumento(l.lugarId, "despesa", ficheiro);
        await repo.gravarDespesa(l.lugarId, { id: d?.id, tipo, descricao: descricao.trim(), data, valor: n!, documentoId: (novo ?? d!.documento!).id });
      } catch (e) {
        // Um ficheiro que não ficou em despesa nenhuma não fica guardado
        if (novo) repo.apagarDocumento(novo.id).catch(() => {});
        throw e;
      }
      await aoGuardar();
    });
  };

  const nomeDoc = ficheiro?.nome ?? d?.documento?.nome;
  return (
    <Cartao style={{ gap: 16, borderColor: COLORS.text }}>
      <Text accessibilityRole="header" style={{ color: COLORS.text, fontSize: 17, fontWeight: "900" }}>{t(d ? "despesas.editar_titulo" : "despesas.nova")}</Text>
      <View style={{ gap: 8 }}>
        <Texto forte>{t("despesas.tipo")}</Texto>
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {TIPOS.map((x) => (
            <OpcaoCartao key={x} titulo={t(`despesas.${x}`)} texto={explicaTipo(x, t)} ativo={tipo === x} onPress={() => setTipo(x)} />
          ))}
        </View>
      </View>

      {tipo && (
        <>
          {tipo === "reembolso" && <NifDaProdutora producao={l.producao} />}
          <Campo rotulo={t("despesas.descricao")} valor={descricao} mudar={setDescricao} exemplo={t("despesas.descricao_exemplo")} maximo={200} erro={tentou ? erros.descricao : null} />
          <Fila>
            <CampoData rotulo={t("despesas.data")} valor={data} mudar={setData} erro={tentou ? erros.data : null} />
            <Campo rotulo={t("despesas.valor")} valor={valor} mudar={setValor} teclado="decimal" sufixo="€" ajuda={t("despesas.valor_ajuda")} erro={tentou ? erros.valor : null} />
          </Fila>
          <View style={{ gap: 8 }}>
            <Texto forte>{t("despesas.documento")}</Texto>
            {nomeDoc ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {ficheiro?.mime.startsWith("image/") ? (
                  <Image source={{ uri: ficheiro.uri }} accessibilityIgnoresInvertColors style={{ width: 56, height: 56, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border }} resizeMode="cover" />
                ) : (
                  <Ionicons name="document-attach-outline" size={24} color={COLORS.text} />
                )}
                <Text style={{ flex: 1, color: COLORS.text, fontSize: 14, fontWeight: "700" }} numberOfLines={2}>{nomeDoc}</Text>
              </View>
            ) : (
              <Texto pequeno>{t(Platform.OS === "web" ? "despesas.documento_ajuda" : "despesas.documento_ajuda_app")}</Texto>
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {Platform.OS === "web" ? (
                <Botao titulo={t(nomeDoc ? "despesas.trocar" : "despesas.escolher")} icone="camera-outline" tipo="contorno" pequeno ocupado={escolha.ocupado} onPress={() => escolher("ficheiro")} />
              ) : (
                <>
                  <Botao titulo={t("despesas.escolher_foto")} icone="image-outline" tipo="contorno" pequeno desativado={escolha.ocupado} onPress={() => escolher("fotografia")} />
                  <Botao titulo={t("despesas.escolher_ficheiro")} icone="document-outline" tipo="contorno" pequeno desativado={escolha.ocupado} onPress={() => escolher("ficheiro")} />
                </>
              )}
            </View>
            {(escolha.erro || (tentou && erros.documento)) && (
              <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700" }}>{escolha.erro ?? erros.documento}</Text>
            )}
          </View>
        </>
      )}

      {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Botao titulo={t("comum.cancelar")} tipo="contorno" desativado={acao.ocupado} onPress={cancelar} />
        {tipo && <Botao titulo={t("despesas.guardar")} icone="checkmark" ocupado={acao.ocupado} onPress={guardar} />}
      </View>
    </Cartao>
  );
}
