// src/producao/tecnico/EcraEnviar.tsx — /enviar?id=FOLHA (e &so=despesas)
//
// Enviar a folha à produção: o que está por corrigir, o que convém confirmar, as
// despesas, a ficha de faturação e, com todas as letras, o que a produtora passa
// a ver. Com `so=despesas` é só a parte das despesas.
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import { problemasDosDias } from "../../export/validarDias";
import i18n from "../../i18n/i18n";
import { getEffectiveFiscal } from "../../storage/appSettings";
import type { Profile } from "../../storage/profile";
import type { ProjectState } from "../../storage/projects";
import { useTheme } from "../../theme/ThemeProvider";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { frasesDiferentes } from "../condicoesAcordo";
import { fmtData, fmtDataHora, fmtDiaMes, fmtPeriodo } from "../datas";
import { diasPorPreencher } from "../diasPorPreencher";
import { folhaFechada, tecnicoPodeEnviar } from "../estados";
import { folhaComAcordo } from "../folhaDoLugar";
import { fichaCompleta, fichaDoPerfil, nifErrado } from "../ficha";
import type { OpcoesDaFolha } from "../local";
import { codigoDoErro, ErroProducao } from "../repo";
import type { FichaFaturacao, Ligacao, LigacaoCancelada, TotaisEnvio } from "../tipos";
import { Aviso, Botao, Cabecalho, Campo, Carregar, Cartao, COR, dinheiro, EstadoChip, ir, Linha, Pagina, RotuloSecao } from "../ui/pecas";
import { fraseCancelada, lerParam, numero, percentagem, Ponto, regressar, Texto } from "./comum";
import { Despesas } from "./Despesas";
import { FormularioFicha, ResumoFicha } from "./FormularioFicha";
import { avisosDaFolha, prepararEnvio, temDias } from "./prepararEnvio";

type Dados = {
  folha: ProjectState;
  perfil: Profile | null;
  perfis: Profile[];
  opcoes: OpcoesDaFolha;
  ligacao: Ligacao;
};
type Leu = Dados | { motivo: "sem_folha" | "sem_ligacao"; cancelada?: LigacaoCancelada };

export function EcraEnviar() {
  const params = useLocalSearchParams();
  const id = lerParam(params.id);
  const so = params.so === "despesas";
  const { local, rotas, t } = useProducao();
  const [enviada, setEnviada] = useState<Ligacao | null>(null);

  const leitura = useLeitura<Leu>(async () => {
    const [folha, minhas] = await Promise.all([id ? local.folha(id) : null, local.minhas(true)]);
    if (!folha) return { motivo: "sem_folha" };
    // Sem rede e sem cópia nenhuma não se sabe de que produção é
    if (!minhas) throw new ErroProducao("sem_rede");
    const ligacao = minhas.ligacoes.find((x) => x.folhaId === id);
    if (!ligacao) return { motivo: "sem_ligacao", cancelada: minhas.canceladas.find((x) => x.folhaId === id) };
    const [perfil, perfis, opcoes] = await Promise.all([local.perfilDaFolha(folha), local.perfis(), local.opcoesDaFolha(folha)]);
    return { folha, ligacao, perfil, perfis, opcoes };
  }, id);

  if (enviada) return <Enviada ligacao={enviada} />;
  return (
    <Pagina maxWidth={720}>
      <Carregar leitura={leitura}>
        {(d) =>
          "motivo" in d ? (
            <SemEnvio id={id} motivo={d.motivo} cancelada={d.cancelada} />
          ) : (
            <View>
              <Cabecalho
                titulo={t(so ? "enviar.titulo_despesas" : "enviar.titulo")}
                subtitulo={t("enviar.para", { producao: d.ligacao.producao.nome, produtora: d.ligacao.producao.produtora })}
                voltarPara={rotas.minhaFolha(id)}
              />
              {!tecnicoPodeEnviar(d.ligacao, !!d.ligacao.producao.fechadaEm) ? (
                <Fechada ligacao={d.ligacao} />
              ) : so ? (
                <SoDespesas ligacao={d.ligacao} reler={leitura.recarregar} />
              ) : (
                <Enviar dados={d} reler={leitura.recarregar} aoEnviar={setEnviada} />
              )}
            </View>
          )
        }
      </Carregar>
    </Pagina>
  );
}

// ─── Quando não se pode enviar ────────────────────────────────────────────────

function SemEnvio({ id, motivo, cancelada }: { id: string; motivo: "sem_folha" | "sem_ligacao"; cancelada?: LigacaoCancelada }) {
  const { rotas, t } = useProducao();
  const semFolha = motivo === "sem_folha";
  return (
    <View>
      <Cabecalho titulo={t("enviar.titulo")} voltarPara={semFolha ? rotas.inicio : rotas.minhaFolha(id)} />
      <Aviso
        tom="alerta"
        titulo={t(semFolha ? "enviar.sem_folha_titulo" : cancelada ? "enviar.cancelada_titulo" : "enviar.sem_ligacao_titulo")}
        texto={semFolha ? t("enviar.sem_folha") : cancelada ? fraseCancelada(cancelada, t) : t("enviar.sem_ligacao")}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
        {!semFolha && <Botao titulo={t("enviar.voltar_folha")} onPress={() => regressar(rotas.minhaFolha(id))} />}
        <Botao titulo={t("enviar.tenho_codigo")} tipo="contorno" onPress={() => ir(rotas.convite())} />
      </View>
    </View>
  );
}

/** Aprovada, paga, lugar fechado ou produção fechada: já não se mexe. */
function Fechada({ ligacao: l }: { ligacao: Ligacao }) {
  const { rotas, t } = useProducao();
  const aprovada = folhaFechada(l.estado);
  const titulo = l.estado === "paga" ? "enviar.paga_titulo" : aprovada ? "enviar.aprovada_titulo" : l.conviteFechado ? "enviar.sem_convite_titulo" : "enviar.fechada_titulo";
  const texto =
    l.estado === "paga" ? t("faixa.paga", { data: fmtData(l.pagaEm ?? "") })
    : aprovada ? t("faixa.aprovada", { v: l.aprovadaVersao ?? l.versoes.length })
    : l.conviteFechado ? t("faixa.sem_convite")
    : t("faixa.fechada");
  return (
    <View style={{ gap: 16 }}>
      <Aviso tom={aprovada ? "ok" : "alerta"} titulo={t(titulo)} texto={texto} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {aprovada && <Botao titulo={t("faixa.faturar")} icone="receipt-outline" onPress={() => ir(rotas.faturar(l.folhaId))} />}
        <Botao titulo={t("enviar.voltar_folha")} tipo={aprovada ? "contorno" : "cheio"} onPress={() => regressar(rotas.minhaFolha(l.folhaId))} />
      </View>
      <Versoes ligacao={l} />
    </View>
  );
}

// ─── Só as despesas ───────────────────────────────────────────────────────────

function SoDespesas({ ligacao: l, reler }: { ligacao: Ligacao; reler: () => Promise<void> }) {
  const { rotas, t } = useProducao();
  const [aberta, setAberta] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      <Aviso texto={t(l.versoes.length ? "despesas.ja_enviada" : "despesas.seguem")} />
      <Despesas ligacao={l} aoMudar={reler} aoAbrir={setAberta} />
      {!aberta && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 }}>
          <Botao titulo={t("enviar.voltar_folha")} tipo="contorno" onPress={() => regressar(rotas.minhaFolha(l.folhaId))} />
          <Botao titulo={t("despesas.ir_enviar")} icone="paper-plane-outline" onPress={() => ir(rotas.enviar(l.folhaId))} />
        </View>
      )}
    </View>
  );
}

// ─── Enviar ───────────────────────────────────────────────────────────────────

/** v1, v2…, com a data, a base e o recado de cada uma (a mais recente primeiro). */
function Versoes({ ligacao: l }: { ligacao: Ligacao }) {
  const { t, lang } = useProducao();
  if (!l.versoes.length) return null;
  return (
    <View>
      <RotuloSecao texto={t("enviar.versoes")} />
      <Cartao style={{ paddingVertical: 6 }}>
        {[...l.versoes].reverse().map((v, i, todas) => (
          <Linha
            key={v.versao}
            rotulo={t("enviar.versao", { v: v.versao, quando: fmtDataHora(v.enviadoEm, lang) })}
            valor={v.totais.base == null ? "" : t("enviar.versao_base", { valor: dinheiro(v.totais.base) })}
            ajuda={v.mensagem ?? undefined}
            ultima={i === todas.length - 1}
          />
        ))}
      </Cartao>
    </View>
  );
}

function Totais({ totais: n, ficha, despesas }: { totais: TotaisEnvio; ficha: FichaFaturacao; despesas: Ligacao["despesas"] }) {
  const { t, lang } = useProducao();
  const temReembolsos = n.reembolsos > 0;
  return (
    <Cartao style={{ paddingVertical: 6 }}>
      <Linha rotulo={n.dias === 1 ? t("enviar.honorarios_um") : t("enviar.honorarios_varios", { n: numero(n.dias, lang) })} valor={dinheiro(n.honorarios)} />
      {despesas.some((d) => d.tipo === "faturada") && <Linha rotulo={t("enviar.despesas_faturadas")} valor={dinheiro(n.despesas)} />}
      <Linha rotulo={t("enviar.base")} valor={dinheiro(n.base)} forte />
      <Linha rotulo={ficha.isento53 ? t("enviar.iva_isento") : t("enviar.iva", { taxa: percentagem(ficha.taxaIva, lang) })} valor={dinheiro(n.iva)} />
      <Linha rotulo={ficha.dispensaRetencao ? t("enviar.retencao_dispensa") : t("enviar.retencao", { taxa: percentagem(ficha.taxaRetencao, lang) })} valor={n.retencao ? dinheiro(-n.retencao) : dinheiro(0)} />
      {temReembolsos && <Linha rotulo={t("enviar.liquido")} valor={dinheiro(n.liquido)} />}
      {temReembolsos && <Linha rotulo={t("enviar.reembolsos")} valor={dinheiro(n.reembolsos)} />}
      <Linha rotulo={t("enviar.receber")} valor={dinheiro(n.transferir)} forte ultima />
    </Cartao>
  );
}

function Enviar({ dados, reler, aoEnviar }: { dados: Dados; reler: () => Promise<void>; aoEnviar: (l: Ligacao) => void }) {
  const { folha, ligacao: l, perfil, perfis, opcoes } = dados;
  const { COLORS } = useTheme();
  const { repo, local, rotas, t, lang } = useProducao();
  const acao = useAcao();
  const [recado, setRecado] = useState("");
  const [despesaAberta, setDespesaAberta] = useState(false);
  const [mudarFicha, setMudarFicha] = useState(false);

  // A taxa de IVA vem da folha (Madeira 22 %, Açores 16 %…). Uma folha já
  // enviada como isenta (art. 53.º) ficou com 0: aí vale a taxa da região da app,
  // para quem deixou de ser isento não passar sem querer aos 23 %.
  const [ivaDaApp, setIvaDaApp] = useState<number | undefined>();
  useEffect(() => { void getEffectiveFiscal().then((f) => setIvaDaApp(f.IVA_percent), () => {}); }, []);
  const ivaDaFolha = Number(folha.fiscal?.IVA_percent) > 0 ? folha.fiscal?.IVA_percent : ivaDaApp;
  // Com um NIF português errado a ficha volta a abrir-se, para se corrigir
  const ficha = useMemo(() => (nifErrado(perfil?.nif) ? null : fichaCompleta(fichaDoPerfil(perfil, ivaDaFolha))), [perfil, ivaDaFolha]);
  const envio = useMemo(() => ficha && prepararEnvio(folha, l, ficha, opcoes), [folha, l, ficha, opcoes]);
  const problemas = useMemo(() => (temDias(folha) ? problemasDosDias(folha.dias, false, i18n.getFixedT(lang)) : [t("enviar.sem_dias")]), [folha, lang, t]);
  const avisos = useMemo(() => avisosDaFolha(folha, l.producao), [folha, l]);
  const porPreencher = useMemo(() => diasPorPreencher(folha, l.producao), [folha, l]);
  // As frases do modelo já saem com as horas do acordo; estas foram escritas à mão
  const outrasHoras = useMemo(() => frasesDiferentes(folhaComAcordo(folha, l.producao.regras), l.producao.regras), [folha, l]);

  const ultima = l.versoes[l.versoes.length - 1];
  const proxima = (ultima?.versao ?? 0) + 1;
  const { regras } = l.producao;
  const periodo = fmtPeriodo(l.producao.inicio, l.producao.fim, lang);
  const faltas = [
    problemas.length > 0 && t("enviar.falta_folha"),
    despesaAberta && t("enviar.falta_despesa"),
    (!ficha || mudarFicha) && t("enviar.falta_ficha"),
  ].filter((x): x is string => !!x);

  const enviar = () =>
    acao.correr(async () => {
      if (!envio || !ficha) return;
      try {
        // Primeiro a folha dele, para ela e a cópia da produtora dizerem o mesmo
        if (envio.mudou) await local.gravarFolha(envio.folha);
        const nova = await repo.enviar(l.lugarId, {
          versaoAnterior: ultima?.versao ?? 0,
          folha: envio.copia,
          ficha,
          totais: envio.totais,
          mensagem: recado.trim() || undefined,
        });
        await local.guardarLigacao(nova);
        aoEnviar(nova);
      } catch (e) {
        // O que está à vista já não é o que lá está: mostra-se o novo antes de repetir
        if (["versao_diferente", "despesas_diferentes", "estado_diferente", "convite_fechado", "fechada"].includes(codigoDoErro(e))) await reler();
        throw e;
      }
    });

  const abrirFolha = () => regressar(rotas.minhaFolha(l.folhaId));
  const fiscalDaFolha = (n: unknown) => percentagem(Number(n) || 0, lang);

  return (
    <View>
      {/* 1. Estado */}
      {l.estado === "devolvida" ? (
        <Aviso tom="alerta" icone="return-down-back" titulo={t("enviar.devolvida_titulo", { v: ultima?.versao ?? 1 })}>
          {!!l.nota && <Text selectable style={{ color: COLORS.text, fontSize: 16, lineHeight: 23, fontWeight: "700" }}>«{l.nota}»</Text>}
          <Text style={{ color: COR.ambar, fontSize: 14, lineHeight: 20 }}>{t("enviar.devolvida_texto")}</Text>
        </Aviso>
      ) : ultima ? (
        <EstadoChip estado={l.estado} />
      ) : (
        <Texto pequeno>{t("enviar.primeira")}</Texto>
      )}
      <Versoes ligacao={l} />

      {/* 2. O que trava */}
      {problemas.length > 0 && (
        <Aviso tom="erro" titulo={t("enviar.problemas_titulo")} style={{ marginTop: 18 }}>
          {problemas.map((p) => (
            <Text key={p} style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{p}</Text>
          ))}
          <View style={{ marginTop: 8 }}>
            <Botao titulo={t("enviar.abrir_folha")} icone="create-outline" pequeno onPress={abrirFolha} />
          </View>
        </Aviso>
      )}

      {/* 3. O que convém confirmar */}
      {(avisos.fora.length > 0 || (avisos.zero && temDias(folha))) && (
        <Aviso tom="alerta" titulo={t("enviar.avisos")} style={{ marginTop: 18 }}>
          {avisos.fora.length > 0 && (
            <Text style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>
              {t(avisos.fora.length === 1 ? "enviar.fora_um" : "enviar.fora_varios", { periodo, dias: avisos.fora.map((d) => fmtDiaMes(d, lang)).join(", ") })}
            </Text>
          )}
          {avisos.zero && <Text style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{t(avisos.zero === "salario" ? "enviar.salario_zero" : "enviar.total_zero")}</Text>}
          <View style={{ marginTop: 8 }}>
            <Botao titulo={t("enviar.abrir_folha")} tipo="contorno" icone="create-outline" pequeno onPress={abrirFolha} />
          </View>
        </Aviso>
      )}
      {porPreencher.length > 0 && (
        <Aviso
          icone="calendar-outline"
          titulo={t(porPreencher.length === 1 ? "enviar.por_preencher_um" : "enviar.por_preencher_varios", { n: porPreencher.length })}
          texto={t("enviar.por_preencher", { dias: porPreencher.map((d) => fmtDiaMes(d, lang)).join(", ") })}
          style={{ marginTop: 18 }}
        />
      )}
      {outrasHoras.length > 0 && (
        <Aviso tom="alerta" icone="time-outline" titulo={t("enviar.condicoes_titulo")} style={{ marginTop: 18 }}>
          {outrasHoras.map((s) => <Text key={s} style={{ color: COLORS.text, fontSize: 14, lineHeight: 20, fontWeight: "700" }}>«{s}»</Text>)}
          <Text style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{t("enviar.condicoes", { heA: regras.heA, heB: regras.heB, descanso: numero(regras.descanso, lang) })}</Text>
          <View style={{ marginTop: 8 }}>
            <Botao titulo={t("enviar.abrir_folha")} tipo="contorno" icone="create-outline" pequeno onPress={abrirFolha} />
          </View>
        </Aviso>
      )}
      {avisos.outroAcordo && (
        <Aviso icone="time-outline" titulo={t("enviar.acordo_titulo")} texto={t("enviar.acordo", { heA: regras.heA, heB: regras.heB, descanso: numero(regras.descanso, lang) })} style={{ marginTop: 18 }} />
      )}

      {/* 4. Despesas */}
      <RotuloSecao texto={t("enviar.despesas")} />
      <Despesas ligacao={l} aoMudar={reler} aoAbrir={setDespesaAberta} />

      {/* 5. Ficha de faturação */}
      <RotuloSecao
        texto={t("enviar.ficha")}
        direita={ficha && !mudarFicha ? <Botao titulo={t("enviar.ficha_mudar")} tipo="contorno" pequeno onPress={() => setMudarFicha(true)} /> : undefined}
      />
      {ficha && !mudarFicha ? (
        <Cartao style={{ paddingVertical: 6 }}>
          <ResumoFicha ficha={ficha} />
        </Cartao>
      ) : !perfil ? (
        <Aviso tom="alerta" titulo={t("ficha.sem_perfil_titulo")} texto={t("ficha.sem_perfil")} />
      ) : (
        <Cartao style={{ gap: 14 }}>
          <Texto pequeno>{t("enviar.ficha_ajuda")}</Texto>
          <FormularioFicha
            perfil={perfil}
            perfis={perfis}
            cancelar={ficha ? () => setMudarFicha(false) : undefined}
            aoGuardar={async () => {
              await reler();
              setMudarFicha(false);
            }}
          />
        </Cartao>
      )}

      {/* 6. As contas */}
      <RotuloSecao texto={t("enviar.segue")} />
      {envio && ficha ? (
        <View style={{ gap: 10 }}>
          <Totais totais={envio.totais} ficha={ficha} despesas={l.despesas} />
          {envio.fiscalMuda && (
            <Aviso
              texto={t("enviar.fiscal_muda", {
                irsA: fiscalDaFolha(folha.fiscal?.IRS_percent), ivaA: fiscalDaFolha(folha.fiscal?.IVA_percent),
                irsB: fiscalDaFolha(envio.copia.fiscal.IRS_percent), ivaB: fiscalDaFolha(envio.copia.fiscal.IVA_percent),
              })}
            />
          )}
        </View>
      ) : (
        <Texto pequeno>{t("enviar.segue_sem_ficha")}</Texto>
      )}

      {/* 7. Com todas as letras */}
      <RotuloSecao texto={t("enviar.ve_titulo")} />
      <Cartao style={{ gap: 10 }}>
        <Ponto icone="document-text-outline" texto={t("enviar.ve_folha")} />
        <Ponto icone="card-outline" texto={t("enviar.ve_ficha")} />
        {l.despesas.length > 0 && <Ponto icone="receipt-outline" texto={t("enviar.ve_despesas")} />}
        <Ponto icone="lock-closed-outline" texto={`${ultima ? t("enviar.ve_ate_outra", { v: ultima.versao }) : t("enviar.ve_ate")} ${t("enviar.ve_nunca")}`} />
      </Cartao>

      {/* 8. Recado */}
      <View style={{ marginTop: 20 }}>
        <Campo rotulo={t("enviar.recado")} valor={recado} mudar={setRecado} multilinha maximo={2000} ajuda={ultima ? t("enviar.recado_ajuda", { v: ultima.versao }) : undefined} />
      </View>

      {/* 9. Enviar */}
      <View style={{ marginTop: 20, gap: 12 }}>
        {faltas.length > 0 && (
          <Aviso tom="alerta">
            {faltas.map((f) => <Text key={f} style={{ color: COR.ambar, fontSize: 14, lineHeight: 20, fontWeight: "700" }}>{f}</Text>)}
          </Aviso>
        )}
        {!!acao.erro && <Aviso tom="erro" texto={acao.codigo === "versao_diferente" ? t("enviar.outra_versao") : acao.erro} />}
        <Botao titulo={t("enviar.enviar", { v: proxima })} icone="paper-plane-outline" larguraToda desativado={faltas.length > 0} ocupado={acao.ocupado} onPress={enviar} />
      </View>
    </View>
  );
}

// ─── Já seguiu ────────────────────────────────────────────────────────────────

function Enviada({ ligacao: l }: { ligacao: Ligacao }) {
  const { COLORS } = useTheme();
  const { rotas, t, lang } = useProducao();
  const v = l.versoes[l.versoes.length - 1];
  return (
    <Pagina maxWidth={560}>
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 10, paddingVertical: 28 }}>
        <Ionicons name="checkmark-circle" size={64} color={COR.verde} />
        <Text accessibilityRole="header" style={{ color: COLORS.text, fontSize: 28, fontWeight: "900", textAlign: "center" }}>{t("enviar.enviada_titulo")}</Text>
        <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "800", textAlign: "center" }}>{l.producao.nome}</Text>
        <Texto>{t("enviar.versao", { v: v.versao, quando: fmtDataHora(v.enviadoEm, lang) })}</Texto>
      </View>
      <Cartao style={{ gap: 12 }}>
        <Ponto icone="time-outline" texto={t("enviar.enviada_depois")} />
        <Ponto icone="create-outline" texto={t("enviar.enviada_mudar")} />
      </Cartao>
      <View style={{ marginTop: 20 }}>
        <Botao titulo={t("enviar.voltar_folha")} larguraToda onPress={() => regressar(rotas.minhaFolha(l.folhaId))} />
      </View>
    </Pagina>
  );
}
