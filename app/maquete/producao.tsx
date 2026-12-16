// app/maquete/producao.tsx  (?id=…  [&nova=1 logo a seguir a criar])
//
// MAQUETE "WrapSheet Produção" — lado da PRODUTORA: uma produção. Dados da
// produção, resumo (custo da equipa sem IVA, lugares, enviadas, em falta) e,
// por departamento, os lugares com o estado, a versão enviada e o convite.
// "Lembrar quem falta" prepara a mensagem; em cada lugar há "Trocar pessoa" e
// "Cancelar convite" (o código antigo deixa de funcionar e nasce outro). Também
// se editam aqui, depois de criada: o nome e a função de cada lugar (enquanto
// não há folha), a agência, o cliente/produto e os logótipos. Acrescentam-se
// lugares e departamentos em qualquer altura, e tira-se um lugar a mais
// enquanto ninguém aceitou o convite dele.
//
// A produtora só vê o que foi ENVIADO (nunca a folha que o técnico está a
// preencher) — por isso aqui nunca aparece "Alterações por enviar".
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Platform, Text, View } from "react-native";

import {
  caminhoConvite,
  fmtData,
  fmtDataHora,
  fmtPeriodo,
  funcaoDoLugar,
  logosDaProducao,
  nomeDoLugar,
  situacaoAprovacao,
  ultimoEnvio,
  type Departamento,
  type Lugar,
  type Producao,
} from "../../src/maquete/dados";
import { podeTirarLugar, useProducao } from "../../src/maquete/estado";
import { foraDoTotal, frenteDoDepartamento, linhaDaFrente, resumoProducao } from "../../src/maquete/frente";
import { frenteHtml } from "../../src/maquete/frenteHtml";
import { imprimirHtml } from "../../src/maquete/imprimir";
import { JanelaAcrescentar, JanelaConvite, JanelaLembrete, JanelaLugar, JanelaProducao, JanelaTirarLugar, type AcaoConvite } from "../../src/maquete/janelas";
import { LogosProducao } from "../../src/maquete/logos";
import {
  Botao,
  BotaoJuntar,
  Cabecalho,
  Cartao,
  COR,
  copiarTexto,
  CustoEquipa,
  dinheiro,
  Etiqueta,
  EstadoChip,
  Indicador,
  ir,
  linkConviteAbsoluto,
  LinkTexto,
  PaginaMaquete,
  RotuloSecao,
  SeloPublicidade,
  TagFase2,
  useToast,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";
import { useIsWide } from "../../src/ui/useBreakpoint";

const umParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const MONO = Platform.OS === "web" ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : undefined;

export default function MaqueteProducao() {
  const params = useLocalSearchParams<{ id?: string; nova?: string }>();
  const id = umParam(params.id);
  const acabadaDeCriar = umParam(params.nova) === "1";
  const p = useProducao(id);
  const toast = useToast();
  const { COLORS } = useTheme();
  const wide = useIsWide();
  const [lembrar, setLembrar] = useState(false);
  const [acao, setAcao] = useState<AcaoConvite | null>(null);
  const [editar, setEditar] = useState(false);
  const [editarL, setEditarL] = useState<{ lugar: Lugar; indice: number } | null>(null);
  // O departamento a que se juntam lugares; "novo" = departamento novo
  const [juntar, setJuntar] = useState<Departamento | "novo" | null>(null);
  const [tirar, setTirar] = useState<{ dep: Departamento; lugar: Lugar; indice: number } | null>(null);

  if (!p) {
    return (
      <PaginaMaquete>
        <Cabecalho titulo="Produção não encontrada" voltarPara="/maquete/producoes" voltarTexto="Produções" />
        <Cartao style={{ gap: 12 }}>
          <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 21 }}>
            Esta produção não existe nos dados de exemplo. As produções criadas na maquete desaparecem quando a
            página é recarregada.
          </Text>
          <Botao titulo="Ver as produções" onPress={() => ir("/maquete/producoes")} />
        </Cartao>
      </PaginaMaquete>
    );
  }

  const r = resumoProducao(p);

  const href = `/maquete/frente?id=${encodeURIComponent(p.id)}`;

  async function copiarLink(l: Lugar) {
    const ok = await copiarTexto(linkConviteAbsoluto(l.codigo));
    toast.mostrar(ok ? `Link do convite ${l.codigo} copiado` : `Não deu para copiar. O código é ${l.codigo}`);
  }

  return (
    <PaginaMaquete
      sobreposto={
        <>
          {toast.elemento}
          {lembrar && <JanelaLembrete p={p} onFechar={() => setLembrar(false)} />}
          {acao && <JanelaConvite p={p} acao={acao} onFechar={() => setAcao(null)} />}
          {editar && <JanelaProducao p={p} onFechar={() => setEditar(false)} />}
          {editarL && <JanelaLugar p={p} lugar={editarL.lugar} indice={editarL.indice} onFechar={() => setEditarL(null)} />}
          {juntar && <JanelaAcrescentar p={p} dep={juntar === "novo" ? undefined : juntar} onFechar={() => setJuntar(null)} />}
          {tirar && <JanelaTirarLugar p={p} {...tirar} onFechar={() => setTirar(null)} onTirado={() => toast.mostrar("Lugar tirado")} />}
        </>
      }
    >
      <Cabecalho
        titulo={p.nome}
        subtitulo={`${p.produtora} · ${fmtPeriodo(p.inicio, p.fim)}`}
        voltarPara="/maquete/producoes"
        voltarTexto="Produções"
        direita={
          <>
            <Botao titulo="Folha da frente" icone="list-outline" onPress={() => ir(href)} />
            <Botao titulo="Tirar PDF" icone="download-outline" tipo="contorno" onPress={() => imprimirHtml(frenteHtml(p))} />
            {r.emFalta > 0 && (
              <Botao titulo="Lembrar quem falta" icone="chatbubble-ellipses-outline" tipo="contorno" onPress={() => setLembrar(true)} />
            )}
          </>
        }
      />

      {acabadaDeCriar && (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: COR.verdeFundo, borderColor: COR.verde, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 }}>
          <Ionicons name="checkmark-circle" size={20} color={COR.verde} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: COR.verde, fontWeight: "900", fontSize: 15 }}>Produção criada</Text>
            <Text style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>
              Cada lugar já tem o seu convite. Copie o link de cada lugar e mande-o ao técnico (por mensagem ou
              email). Quando ele enviar a folha, aparece aqui.
            </Text>
          </View>
        </View>
      )}

      {/* ── Resumo ── */}
      <CustoEquipa totais={r.totais} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
        <Indicador rotulo="Lugares" valor={String(r.lugares)} style={wide ? null : { flexBasis: 140 }} />
        <Indicador rotulo="Folhas enviadas" valor={String(r.enviadas)} style={wide ? null : { flexBasis: 140 }} />
        <Indicador rotulo="Em falta" valor={String(r.emFalta)} cor={r.emFalta ? COR.ambar : undefined} style={wide ? null : { flexBasis: 140 }} />
      </View>
      <Text style={{ color: COLORS.sub, fontSize: 13, marginTop: 8, lineHeight: 18 }}>
        O custo da equipa soma a última versão que cada técnico enviou, antes de IRS e IVA, aprovada ou não. O que se
        transfere é esse valor menos o IRS e mais o IVA. As folhas devolvidas só contam quando voltarem corrigidas.
      </Text>
      {r.temFase2 && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <TagFase2 />
          <Text style={{ color: COLORS.sub, fontSize: 13 }}>
            {[
              r.porEstado.aprovada && `${r.porEstado.aprovada} ${r.porEstado.aprovada === 1 ? "aprovada" : "aprovadas"}`,

              r.porEstado.devolvida && `${r.porEstado.devolvida} ${r.porEstado.devolvida === 1 ? "devolvida" : "devolvidas"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
      )}

      {/* ── Dados da produção ── */}
      <RotuloSecao texto="Dados da produção" direita={<SeloPublicidade />} />
      <DadosProducao p={p} wide={wide} editar={() => setEditar(true)} />

      {/* ── Departamentos ── */}
      {p.departamentos.map((d) => (
        <BlocoDepartamento
          key={d.id}
          p={p}
          d={d}
          wide={wide}
          copiarLink={copiarLink}
          agir={setAcao}
          editar={(lugar, indice) => setEditarL({ lugar, indice })}
          juntar={() => setJuntar(d)}
          tirar={(lugar, indice) => setTirar({ dep: d, lugar, indice })}
        />
      ))}
      {p.departamentos.length === 0 && (
        <Cartao style={{ marginTop: 18 }}>
          <Text style={{ color: COLORS.sub }}>Esta produção não tem departamentos.</Text>
        </Cartao>
      )}
      <View style={{ marginTop: 18 }}>
        <Botao titulo="Acrescentar departamento" icone="add" tipo="contorno" larguraToda={!wide} onPress={() => setJuntar("novo")} />
      </View>

      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 22 }}>
        <Ionicons name="eye-off-outline" size={18} color={COLORS.sub} style={{ marginTop: 1 }} />
        <Text style={{ flex: 1, color: COLORS.sub, fontSize: 13, lineHeight: 19 }}>
          A produtora só vê as folhas que os técnicos enviaram, nunca a folha que estão a preencher, e não pode
          mudar valores. Os técnicos não se veem uns aos outros. O NIF e o IBAN de cada técnico só chegam aqui
          quando ele envia a folha.
        </Text>
      </View>
    </PaginaMaquete>
  );
}

// ─── Dados da produção ────────────────────────────────────────────────────────

function DadosProducao({ p, wide, editar }: { p: Producao; wide: boolean; editar: () => void }) {
  const { COLORS } = useTheme();
  const linhas: [string, string][] = [
    ["Filme / anúncio", p.nome],
    ["Produtora", p.produtora || "—"],
    ["NIF", p.nif || "—"],
    ["Datas", `${fmtData(p.inicio)} a ${fmtData(p.fim)}`],
  ];
  const soDaProdutora: [string, string][] = [
    ["Agência", p.agencia || "—"],
    ["Cliente / produto", p.cliente || "—"],
  ];
  const campos = (xs: [string, string][]) => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10, columnGap: 24 }}>
      {xs.map(([k, v]) => (
        <View key={k} style={{ minWidth: wide ? 150 : 130, flexGrow: wide ? 0 : 1, flexBasis: wide ? undefined : 130 }}>
          <Text style={{ color: COLORS.sub, fontSize: 11, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{k}</Text>
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "700", marginTop: 2 }}>{v}</Text>
        </View>
      ))}
    </View>
  );
  const temLogos = logosDaProducao(p).length > 0;
  return (
    <Cartao style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        {campos(linhas)}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="lock-closed" size={13} color={COLORS.sub} />
          <Text style={{ flex: 1, color: COLORS.sub, fontSize: 13 }}>Estes dados vão trancados na folha de cada técnico.</Text>
        </View>
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 12 }}>
        {campos(soDaProdutora)}
        {temLogos ? <LogosProducao p={p} /> : <Text style={{ color: COLORS.sub, fontSize: 13 }}>Sem logótipos: na folha da frente vai o nome da produção.</Text>}
        <Botao titulo="Logótipos, agência e cliente" icone="create-outline" tipo="contorno" pequeno onPress={editar} />
      </View>
    </Cartao>
  );
}

// ─── Um departamento ──────────────────────────────────────────────────────────

function BlocoDepartamento({
  p,
  d,
  wide,
  copiarLink,
  agir,
  editar,
  juntar,
  tirar,
}: {
  p: Producao;
  d: Departamento;
  wide: boolean;
  copiarLink: (l: Lugar) => void;
  agir: (a: AcaoConvite) => void;
  editar: (l: Lugar, indice: number) => void;
  juntar: () => void;
  tirar: (l: Lugar, indice: number) => void;
}) {
  const { COLORS } = useTheme();
  const t = frenteDoDepartamento(p, d.id)?.totais;
  return (
    <View>
      <RotuloSecao
        texto={`${d.nome} · ${d.lugares.length} ${d.lugares.length === 1 ? "lugar" : "lugares"}`}
        direita={
          <LinkTexto
            texto={wide ? `Folha da frente de ${d.nome}` : "Folha da frente"}
            cor={COLORS.sub}
            onPress={() => ir(`/maquete/frente?id=${encodeURIComponent(p.id)}&dep=${encodeURIComponent(d.id)}`)}
          />
        }
      />
      <Cartao style={{ padding: 0, overflow: "hidden" }}>
        {d.lugares.map((l, i) => (
          <LinhaLugar key={l.id} p={p} l={l} indice={i} wide={wide} primeira={i === 0} copiarLink={copiarLink} agir={agir} editar={editar} tirar={tirar} />
        ))}
        {d.lugares.length === 0 && <Text style={{ color: COLORS.sub, padding: 16 }}>Sem lugares.</Text>}
        <View style={{ alignItems: "flex-start", borderTopWidth: 1, borderTopColor: COLORS.border, paddingHorizontal: 16, paddingVertical: 12 }}>
          <BotaoJuntar texto="Acrescentar lugares" onPress={juntar} />
        </View>
        {t && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", backgroundColor: COLORS.bg, borderTopWidth: 1, borderTopColor: COLORS.border, paddingHorizontal: 16, paddingVertical: 10 }}>
            <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>
              {t.comFolha} de {t.lugares} {t.lugares === 1 ? "folha enviada" : "folhas enviadas"}
              {t.porCorrigir.folhas > 0 && (
                <Text style={{ color: COR.ambar }}> · por corrigir: {dinheiro(t.porCorrigir.bruto)}</Text>
              )}
            </Text>
            <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "900" }}>
              Custo {d.nome} (sem IVA): {t.contadas ? dinheiro(t.bruto) : "—"}
            </Text>
          </View>
        )}
      </Cartao>
    </View>
  );
}

// ─── Um lugar ─────────────────────────────────────────────────────────────────

function LinhaLugar({
  p,
  l,
  indice,
  wide,
  primeira,
  copiarLink,
  agir,
  editar,
  tirar,
}: {
  p: Producao;
  l: Lugar;
  indice: number;
  wide: boolean;
  primeira: boolean;
  copiarLink: (l: Lugar) => void;
  agir: (a: AcaoConvite) => void;
  editar: (l: Lugar, indice: number) => void;
  tirar: (l: Lugar, indice: number) => void;
}) {
  const { COLORS } = useTheme();
  const env = ultimoEnvio(l);
  const semNome = !env && !l.nome;
  const funcao = funcaoDoLugar(l);
  const conviteAberto = l.estado === "convidado";
  const situacao = situacaoAprovacao(l);

  // Quem é
  const quem = (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, flex: wide ? 1.3 : undefined, minWidth: 0 }}>
      <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900" }}>{indice + 1}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: semNome ? COLORS.sub : COLORS.text, fontSize: 16, fontWeight: "800" }} numberOfLines={1}>
          {nomeDoLugar(l, indice)}
        </Text>
        <Text style={{ color: COLORS.sub, fontSize: 13, marginTop: 2 }} numberOfLines={2}>
          {funcao || (semNome ? "Sem nome: fica com quem aceitar o convite" : "Sem função indicada")}
        </Text>
        {/* Com folha enviada valem o nome e a função que o técnico lá pôs */}
        {!env && (
          <View style={{ marginTop: 4 }}>
            <LinkTexto texto={l.nome || l.funcao ? "Editar nome e função" : "Escrever nome e função"} cor={COLORS.sub} onPress={() => editar(l, indice)} />
          </View>
        )}
      </View>
    </View>
  );

  // Estado, versão, quando foi enviada
  const estado = (
    <View style={{ gap: 5, flex: wide ? 1.2 : undefined, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <EstadoChip estado={l.estado} />
        {env && <Etiqueta texto={`v${env.versao}`} cor={COLORS.sub} />}
      </View>
      <Text style={{ color: COLORS.sub, fontSize: 12 }}>
        {env
          ? `Enviada a ${fmtDataHora(env.enviadoEm)}${l.envios.length > 1 ? ` · ${l.envios.length} envios` : ""}`
          : l.estado === "aceite"
            ? "Aceitou o convite; ainda não enviou a folha"
            : "Ainda não aceitou o convite"}
      </Text>
      {!!situacao && (
        <Text style={{ color: l.estado === "aprovada" && !l.pedidoReabrir ? COR.verde : l.estado === "enviada" && l.tecnicoAprovou ? COLORS.text : COR.ambar, fontSize: 13, fontWeight: "800" }}>
          {situacao}
        </Text>
      )}
      {env && foraDoTotal(l.estado) && (
        <Text style={{ color: COR.ambar, fontSize: 13, fontWeight: "800" }}>
          Por corrigir: {dinheiro(linhaDaFrente(env.folha).bruto)} sem IVA, fora dos totais
        </Text>
      )}
      {l.estado === "devolvida" && !!l.notaDevolucao && (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5, alignSelf: "flex-start" }}>
          <Ionicons name="chatbox-ellipses-outline" size={13} color={COR.ambar} style={{ marginTop: 1 }} />
          <Text style={{ color: COR.ambar, fontSize: 12, fontWeight: "700", flexShrink: 1 }}>Nota: {l.notaDevolucao}</Text>
        </View>
      )}
    </View>
  );

  // Convite
  const convite = (
    <View style={{ gap: 6, flex: wide ? 1.3 : undefined, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ color: COLORS.sub, fontSize: 11, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>Convite</Text>
        <Text selectable style={{ fontFamily: MONO, fontSize: 15, fontWeight: "900", letterSpacing: 2, color: conviteAberto ? COLORS.text : COLORS.sub, textDecorationLine: l.conviteFechado ? "line-through" : "none" }}>
          {l.codigo}
        </Text>
      </View>
      {conviteAberto ? (
        <View style={{ flexDirection: "row", alignItems: "center", columnGap: 12, rowGap: 6, flexWrap: "wrap" }}>
          <Botao titulo="Copiar link" icone="link-outline" tipo="contorno" pequeno onPress={() => copiarLink(l)} />
          <LinkTexto texto="Ver convite" cor={COLORS.sub} onPress={() => ir(caminhoConvite(l.codigo))} />
        </View>
      ) : (
        <Text style={{ color: COLORS.sub, fontSize: 12 }}>
          {l.conviteFechado ? "Cancelado. A folha enviada fica na produção." : "Já usado"}
        </Text>
      )}
      {!l.conviteFechado && (
        <View style={{ flexDirection: "row", columnGap: 14, rowGap: 6, flexWrap: "wrap" }}>
          <LinkTexto texto="Trocar pessoa" cor={COLORS.sub} onPress={() => agir({ modo: "trocar", lugar: l, indice })} />
          <LinkTexto texto="Cancelar convite" cor={COLORS.sub} onPress={() => agir({ modo: "cancelar", lugar: l, indice })} />
          {podeTirarLugar(l) && <LinkTexto texto="Tirar lugar" cor={COLORS.sub} onPress={() => tirar(l, indice)} />}
        </View>
      )}
    </View>
  );

  // Ver a folha enviada
  const acao = env ? (
    <Botao
      titulo="Ver folha"
      icone="document-text-outline"
      pequeno
      onPress={() => ir(`/maquete/folha?id=${encodeURIComponent(p.id)}&lugar=${encodeURIComponent(l.id)}`)}
    />
  ) : (
    <Text style={{ color: COLORS.sub, fontSize: 12, textAlign: wide ? "right" : "left" }}>Sem folha enviada</Text>
  );

  const separador = primeira ? null : { borderTopWidth: 1, borderTopColor: COLORS.border };

  if (wide) {
    return (
      <View style={[{ flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, paddingVertical: 14 }, separador]}>
        {quem}
        {estado}
        {convite}
        <View style={{ width: 128, alignItems: "flex-end" }}>{acao}</View>
      </View>
    );
  }
  return (
    <View style={[{ gap: 12, padding: 16 }, separador]}>
      {quem}
      <View style={{ paddingLeft: 40, gap: 12 }}>
        {estado}
        {convite}
        {acao}
      </View>
    </View>
  );
}
