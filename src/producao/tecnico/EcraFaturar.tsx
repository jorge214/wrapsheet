// src/producao/tecnico/EcraFaturar.tsx — /faturar?id=FOLHA
//
// "Pronto a faturar": com a folha aprovada, os valores exatos para o recibo
// verde, um a um e com "Copiar", o caminho no Portal das Finanças, e o recibo
// emitido (Recibo.tsx). Os valores são os da versão que a produtora aprovou,
// mesmo que a folha do técnico já não esteja neste aparelho.
import { useLocalSearchParams } from "expo-router";
import React from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useLeitura, useProducao } from "../contexto";
import { fmtData } from "../datas";
import { folhaFechada, tecnicoPodeEnviar } from "../estados";
import { descricaoRecibo, PORTAL_FINANCAS } from "../faturar";
import { abrirLink } from "../ficheiros";
import { fmtNif } from "../ficha";
import { regimeDoEnvio } from "../frente";
import { ErroProducao } from "../repo";
import type { Envio, Ligacao, LigacaoCancelada, TotaisEnvio } from "../tipos";
import { Aviso, Botao, BotaoCopiar, Cabecalho, Carregar, Cartao, dinheiro, ir, Linha, Pagina, RotuloSecao, useToast } from "../ui/pecas";
import { fraseCancelada, lerParam, percentagem, Ponto, regressar, Texto } from "./comum";
import { Recibo } from "./Recibo";
import { escreverValor } from "./valores";

type Leu = { ligacao: Ligacao | null; envio: Envio | null; cancelada?: LigacaoCancelada };

export function EcraFaturar() {
  const id = lerParam(useLocalSearchParams().id);
  const { repo, local, rotas, t } = useProducao();
  const toast = useToast();
  const leitura = useLeitura<Leu>(async () => {
    const minhas = await local.minhas(true);
    if (!minhas) throw new ErroProducao("sem_rede");
    const ligacao = minhas.ligacoes.find((x) => x.folhaId === id) ?? null;
    const envio = ligacao && folhaFechada(ligacao.estado) ? await repo.envio(ligacao.lugarId, ligacao.aprovadaVersao) : null;
    return { ligacao, envio, cancelada: ligacao ? undefined : minhas.canceladas.find((x) => x.folhaId === id) };
  }, id);

  return (
    <Pagina maxWidth={720} sobreposto={toast.elemento}>
      <Carregar leitura={leitura}>
        {({ ligacao: l, envio, cancelada }) => (
          <View>
            <Cabecalho
              titulo={t("faturar.titulo")}
              subtitulo={l ? t("enviar.para", { producao: l.producao.nome, produtora: l.producao.produtora }) : undefined}
              voltarPara={l || cancelada ? rotas.minhaFolha(id) : rotas.inicio}
            />
            {!l ? (
              <Aviso tom="alerta" titulo={t(cancelada ? "enviar.cancelada_titulo" : "enviar.sem_ligacao_titulo")} texto={cancelada ? fraseCancelada(cancelada, t) : t("enviar.sem_ligacao")} />
            ) : envio ? (
              <Faturar
                ligacao={l}
                envio={envio}
                aoEnviar={async (nova) => {
                  leitura.por({ ligacao: nova, envio });
                  await local.guardarLigacao(nova);
                  toast.mostrar(t("faturar.enviado"));
                }}
              />
            ) : (
              <AindaNao ligacao={l} />
            )}
          </View>
        )}
      </Carregar>
    </Pagina>
  );
}

/** Sem folha aprovada não há o que faturar: em que pé está, e o passo seguinte. */
function AindaNao({ ligacao: l }: { ligacao: Ligacao }) {
  const { rotas, t } = useProducao();
  const v = l.versoes[l.versoes.length - 1]?.versao ?? 1;
  const podeEnviar = tecnicoPodeEnviar(l, !!l.producao.fechadaEm);
  const texto =
    !podeEnviar ? t("faturar.ainda_fechado")
    : l.estado === "devolvida" ? t("faturar.ainda_devolvida", { nota: l.nota ?? "" })
    : l.estado === "enviada" ? t("faturar.ainda_enviada", { v })
    : t("faturar.ainda_aceite");
  return (
    <View style={{ gap: 16 }}>
      <Aviso tom="alerta" titulo={t("faturar.ainda_nao_titulo")} texto={texto} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Botao titulo={t("enviar.voltar_folha")} onPress={() => regressar(rotas.minhaFolha(l.folhaId))} />
        {podeEnviar && l.estado !== "enviada" && <Botao titulo={t("faixa.enviar")} tipo="contorno" icone="paper-plane-outline" onPress={() => ir(rotas.enviar(l.folhaId))} />}
      </View>
    </View>
  );
}

/** Um dado do recibo, com o seu "Copiar". Sem `copia`, é só para ler. */
function LinhaCopiar({ rotulo, valor, copia, forte }: { rotulo: string; valor: string; copia?: string; forte?: boolean }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: COLORS.sub, fontSize: 13 }}>{rotulo}</Text>
        <Text selectable style={{ color: COLORS.text, fontSize: forte ? 20 : 16, lineHeight: forte ? 26 : 22, fontWeight: forte ? "900" : "800" }}>{valor}</Text>
      </View>
      {copia ? <BotaoCopiar texto={copia} oQue={rotulo} /> : null}
    </View>
  );
}

function Faturar({ ligacao: l, envio, aoEnviar }: { ligacao: Ligacao; envio: Envio; aoEnviar: (l: Ligacao) => Promise<void> }) {
  const { COLORS } = useTheme();
  const { t, lang } = useProducao();
  const versao = l.aprovadaVersao ?? envio.versao;
  const n: Partial<TotaisEnvio> = l.versoes.find((v) => v.versao === versao)?.totais ?? envio.totais;
  const regime = regimeDoEnvio(envio);
  const comIva = !regime.isento53 && regime.taxaIva > 0;
  const comRetencao = !regime.dispensaRetencao && regime.taxaRetencao > 0;
  const reembolsos = envio.despesas.filter((d) => d.tipo === "reembolso");
  const descricao = descricaoRecibo(envio.folha, l.producao, { dias: n.dias, versao, comDespesas: !!n.despesas });
  const nif = fmtNif(l.producao.nif);

  return (
    <View>
      {l.estado === "paga" ? (
        <Aviso tom="ok" icone="cash-outline" titulo={t("faturar.paga_titulo", { data: fmtData(l.pagaEm ?? "") })} texto={t("faturar.paga_texto")}>
          {!!l.pagaRef && <Text selectable style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{t("faturar.paga_ref", { ref: l.pagaRef })}</Text>}
        </Aviso>
      ) : (
        <Aviso tom="ok" texto={t("faturar.aprovada", { v: versao })} />
      )}
      {!!l.producao.dadosApagadosEm && <Aviso texto={t("faturar.dados_apagados")} style={{ marginTop: 10 }} />}

      <RotuloSecao texto={t("faturar.para_recibo")} />
      <Cartao style={{ paddingVertical: 6 }}>
        <LinhaCopiar rotulo={t("faturar.adquirente")} valor={l.producao.produtora} copia={l.producao.produtora} />
        {!!nif && <LinhaCopiar rotulo={t("faturar.adquirente_nif")} valor={nif} copia={nif.replace(/ /g, "")} />}
        <LinhaCopiar rotulo={t("faturar.base")} valor={dinheiro(n.base)} copia={escreverValor(n.base)} />
        <LinhaCopiar
          rotulo={comIva ? t("faturar.iva", { taxa: percentagem(regime.taxaIva, lang) }) : t("faturar.iva_isento")}
          valor={comIva ? dinheiro(n.iva) : t("faturar.iva_isento_valor")}
          copia={comIva ? escreverValor(n.iva) : undefined}
        />
        <LinhaCopiar
          rotulo={comRetencao ? t("faturar.retencao", { taxa: percentagem(regime.taxaRetencao, lang) }) : t("faturar.retencao_dispensa")}
          valor={comRetencao ? dinheiro(n.retencao) : t("faturar.retencao_dispensa_valor")}
          copia={comRetencao ? escreverValor(n.retencao) : undefined}
        />
        <LinhaCopiar rotulo={t("faturar.total")} valor={dinheiro(n.liquido)} copia={escreverValor(n.liquido)} forte />
        <View style={{ gap: 8, paddingVertical: 10 }}>
          <Texto pequeno>{t("faturar.descricao")}</Texto>
          <Text selectable style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>{descricao}</Text>
          <Texto pequeno>{t("faturar.descricao_ajuda")}</Texto>
          <BotaoCopiar texto={descricao} oQue={t("faturar.descricao")} />
        </View>
      </Cartao>

      {!!n.reembolsos && (
        <>
          <RotuloSecao texto={t("faturar.reembolsos")} />
          <Cartao style={{ paddingVertical: 10 }}>
            <Texto pequeno>{t("faturar.reembolsos_texto")}</Texto>
            <View style={{ marginTop: 4 }}>
              {reembolsos.map((d) => <Linha key={d.id} rotulo={`${d.descricao}, ${fmtData(d.data)}`} valor={dinheiro(d.valor)} />)}
              {reembolsos.length > 1 && <Linha rotulo={t("faturar.reembolsos_total")} valor={dinheiro(n.reembolsos)} />}
              <Linha rotulo={t("faturar.receber")} valor={dinheiro(n.transferir)} forte ultima />
            </View>
          </Cartao>
        </>
      )}

      {!l.recibo && (
        <>
          <RotuloSecao texto={t("faturar.portal")} />
          <Cartao style={{ gap: 12 }}>
            {/* Com a produção fechada o recibo já não se junta aqui (passo 4):
                manda-se diretamente à produtora, como diz o Recibo */}
            {(l.producao.fechadaEm ? [1, 2, 3] : [1, 2, 3, 4]).map((i) => <Ponto key={i} n={i} texto={t(`faturar.portal_${i}`)} />)}
            <Botao titulo={t("faturar.portal_abrir")} icone="open-outline" larguraToda onPress={() => abrirLink(PORTAL_FINANCAS)} />
          </Cartao>
        </>
      )}

      <Recibo ligacao={l} versao={versao} totais={n} aoEnviar={aoEnviar} />
    </View>
  );
}
