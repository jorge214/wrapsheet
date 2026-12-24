// src/producao/produtora/EcraProducao.tsx  (?id=)
//
// Uma produção: quanto custa, o que pede atenção e, por departamento, os lugares
// com o estado de cada folha. A produtora só vê o que foi enviado.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { situacaoRecibo } from "../contabilidade";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { fmtData, fmtDataHora, fmtDiaDe, fmtPeriodo } from "../datas";
import { folhaFechada, foraDoTotal, podeApagarProducao } from "../estados";
import { frenteDaProducao, nomeDoLugar, todosLugares, type FrenteDepartamento, type FrenteProducao, type LinhaFrente } from "../frente";
import { lugaresEmFalta } from "../lembrete";
import { aceitePorOutra } from "../nomes";
import { linhasAcordo } from "../regras";
import { dataDeApagar } from "../retencao";
import type { Departamento, EstadoLugar, Lugar, Producao } from "../tipos";
import { Aviso, Botao, Cabecalho, Carregar, Cartao, COR, CustoEquipa, dinheiro, EstadoChip, ir, LinkTexto, OrcadoRealLinha, Pagina, RotuloSecao, useToast, type NomeIcone } from "../ui/pecas";
import { NaoExiste, P, PaginaSemDados, Pilula, quantos, umParam } from "./comum";
import { JanelaApagar, JanelaConvite, JanelaDepartamento, JanelaEditar, JanelaFechar, JanelaJuntar, JanelaLembrar } from "./janelas";
import { LogosProducao } from "./logos";

type Aberta =
  | { tipo: "lembrar" | "editar" | "fechar" | "apagar" | "departamento_novo" }
  | { tipo: "convite"; lugarId: string }
  | { tipo: "juntar" | "departamento"; depId: string };

export function EcraProducao() {
  const { repo } = useProducao();
  const id = umParam(useLocalSearchParams().id);
  const leitura = useLeitura(() => (id ? repo.ver(id) : Promise.resolve(null)), id);
  if (leitura.dados) return <PaginaProducao p={leitura.dados} recarregar={leitura.recarregar} />;
  return (
    <PaginaSemDados titulo="Produção">
      <Carregar leitura={leitura} naoExiste={<NaoExiste titulo="Esta produção não existe" texto="Foi apagada, ou o link não está completo." />}>
        {() => null}
      </Carregar>
    </PaginaSemDados>
  );
}

function PaginaProducao({ p, recarregar }: { p: Producao; recarregar: () => Promise<void> }) {
  const { rotas } = useProducao();
  const toast = useToast();
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const frente = frenteDaProducao(p);
  const t = frente.totais;
  const falta = lugaresEmFalta(p);
  const fechada = !!p.fechadaEm;
  const base = { p, recarregar, onFechar: () => setAberta(null) };
  const dep = aberta && "depId" in aberta ? p.departamentos.find((d) => d.id === aberta.depId) : undefined;
  const extra = [p.agencia, p.cliente].filter(Boolean).join(" · ");
  const soConvites = t.lugares > 0 && todosLugares(p).every(({ lugar }) => lugar.estado === "convidado");

  return (
    <Pagina
      sobreposto={
        <>
          {toast.elemento}
          {aberta?.tipo === "convite" && <JanelaConvite {...base} lugarId={aberta.lugarId} avisar={toast.mostrar} />}
          {aberta?.tipo === "lembrar" && <JanelaLembrar {...base} />}
          {aberta?.tipo === "departamento_novo" && <JanelaJuntar {...base} />}
          {aberta?.tipo === "juntar" && dep && <JanelaJuntar {...base} dep={dep} />}
          {aberta?.tipo === "departamento" && dep && <JanelaDepartamento {...base} dep={dep} />}
          {aberta?.tipo === "editar" && <JanelaEditar {...base} />}
          {aberta?.tipo === "fechar" && <JanelaFechar {...base} />}
          {aberta?.tipo === "apagar" && <JanelaApagar p={p} onFechar={base.onFechar} aoApagar={() => router.replace(rotas.producoes as any)} />}
        </>
      }
    >
      <Cabecalho
        titulo={p.nome}
        subtitulo={[`${p.produtora} · ${fmtPeriodo(p.inicio, p.fim)}`, extra].filter(Boolean).join("\n")}
        voltarPara={rotas.producoes}
        direita={
          <>
            <Botao titulo="Folha da frente" icone="list-outline" onPress={() => ir(rotas.frente(p.id))} />
            {!fechada && falta.length > 0 && !soConvites && (
              <Botao titulo={`Lembrar quem falta (${falta.length})`} icone="chatbubble-ellipses-outline" tipo="contorno" onPress={() => setAberta({ tipo: "lembrar" })} />
            )}
            {!fechada && <Botao titulo="Editar" icone="create-outline" tipo="contorno" onPress={() => setAberta({ tipo: "editar" })} />}
          </>
        }
      />
      <View style={{ gap: 14 }}>
        <LogosProducao logos={p.logos} />
        {fechada && <AvisoFechada p={p} recarregar={recarregar} apagar={podeApagarProducao(p) ? () => setAberta({ tipo: "apagar" }) : undefined} />}
        {!fechada && soConvites && (
          <Aviso icone="paper-plane-outline" titulo={t.lugares === 1 ? "Falta mandar o convite" : "Falta mandar os convites"} texto="Cada lugar já tem o seu link. Manda-o a cada pessoa: quando ela enviar a folha, aparece aqui.">
            <View style={{ marginTop: 8 }}>
              <Botao titulo="Ver os convites todos" icone="link-outline" pequeno onPress={() => setAberta({ tipo: "lembrar" })} />
            </View>
          </Aviso>
        )}
        {/* Sem nenhuma folha, os números eram só traços */}
        {t.comFolha > 0 && <CustoEquipa totais={t} />}
        {frente.orcado && t.comFolha > 0 && (
          <Cartao>
            <OrcadoRealLinha o={frente.orcado} faltam={frente.faltam} nota={frente.orcadoParcial ? "Só conta os departamentos com orçamento." : undefined} />
          </Cartao>
        )}
        <Atencao p={p} frente={frente} abrirConvite={(lugarId) => setAberta({ tipo: "convite", lugarId })} lembrar={falta.length > 0 && !soConvites && !fechada ? () => setAberta({ tipo: "lembrar" }) : undefined} />
      </View>

      <RotuloSecao texto="Acordo desta produção" />
      <Acordo p={p} />

      <RotuloSecao texto={`Departamentos · ${t.comFolha} de ${quantos(t.lugares, "folha enviada", "folhas enviadas")}`} />
      <View style={{ gap: 14 }}>
        {p.departamentos.map((d, i) => (
          <CartaoDepartamento key={d.id} p={p} d={d} bloco={frente.blocos[i]} fechada={fechada} abrir={setAberta} />
        ))}
        {!p.departamentos.length && (
          <Cartao><P fraco>{fechada ? "Esta produção não tem departamentos." : "Ainda não há departamentos. Junta o primeiro e põe um lugar por técnico."}</P></Cartao>
        )}
        {!fechada && <Botao titulo="Juntar departamento" icone="add" tipo={p.departamentos.length ? "contorno" : "cheio"} onPress={() => setAberta({ tipo: "departamento_novo" })} />}
      </View>

      {!fechada && (
        <View style={{ marginTop: 34, gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 22, rowGap: 12 }}>
            <LinkTexto texto="Fechar a produção" onPress={() => setAberta({ tipo: "fechar" })} />
            {t.comFolha === 0 && <LinkTexto texto="Apagar a produção" onPress={() => setAberta({ tipo: "apagar" })} />}
          </View>
          <P fraco style={{ fontSize: 13 }}>Fecha-a quando estiver tudo pago. Fica para consulta, e podes reabri-la ou arquivá-la.</P>
        </View>
      )}
    </Pagina>
  );
}

// ─── Fechada ──────────────────────────────────────────────────────────────────

function AvisoFechada({ p, recarregar, apagar }: { p: Producao; recarregar: () => Promise<void>; /** Só se der (podeApagarProducao) */ apagar?: () => void }) {
  const { COLORS } = useTheme();
  const { repo, rotas } = useProducao();
  const acao = useAcao();
  // Nada se apaga: sai só da frente, na lista. Também depois de os dados fiscais saírem
  const arquivo = (
    <Botao
      titulo={p.arquivadaEm ? "Tirar do arquivo" : "Arquivar"}
      icone="archive-outline"
      tipo="contorno"
      pequeno
      ocupado={acao.ocupado}
      onPress={() => acao.correr(async () => { await repo.arquivar(p.id, !p.arquivadaEm); await recarregar(); })}
    />
  );
  const erro = !!acao.erro && <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 14, fontWeight: "700" }}>{acao.erro}</Text>;
  const titulo = `Fechada a ${fmtDiaDe(p.fechadaEm!)}${p.arquivadaEm ? " · arquivada" : ""}`;
  if (p.dadosApagadosEm)
    return (
      <Aviso
        icone="lock-closed-outline"
        titulo={titulo}
        texto={`Os dados fiscais dos técnicos foram apagados a ${fmtDiaDe(p.dadosApagadosEm)}, como manda a proteção de dados. Ficaram os nomes, as funções, os dias e os totais. Já não se pode reabrir.`}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {arquivo}
          {apagar && <Botao titulo="Apagar" icone="trash-outline" tipo="contorno" pequeno onPress={apagar} />}
        </View>
        {erro}
      </Aviso>
    );
  return (
    <Aviso
      icone="lock-closed-outline"
      titulo={titulo}
      texto={`Está só para consulta. A ${fmtData(dataDeApagar(p.fechadaEm)!)} apagam-se os dados fiscais dos técnicos (NIF, morada, IBAN, documentos e recibos): exporta antes o que precisares para a contabilidade.`}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        <Botao titulo="Exportar" icone="download-outline" pequeno onPress={() => ir(rotas.frente(p.id))} />
        <Botao titulo="Reabrir" icone="lock-open-outline" tipo="contorno" pequeno ocupado={acao.ocupado} onPress={() => acao.correr(async () => { await repo.reabrir(p.id); await recarregar(); })} />
        {arquivo}
        {apagar && <Botao titulo="Apagar" icone="trash-outline" tipo="contorno" pequeno onPress={apagar} />}
      </View>
      {erro}
    </Aviso>
  );
}

// ─── O que pede atenção ───────────────────────────────────────────────────────

type Pedido = { chave: string; icone: NomeIcone; cor: string; titulo: string; texto?: string; linhas: LinhaFrente[] };

/** O que a produtora tem de resolver, cada coisa com as folhas a que diz respeito. */
function Atencao({ p, frente, lembrar, abrirConvite }: { p: Producao; frente: FrenteProducao; lembrar?: () => void; abrirConvite: (lugarId: string) => void }) {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
  const largo = useIsWide();
  if (p.fechadaEm) return null;
  const linhas = frente.blocos.flatMap((b) => b.linhas);
  const lugares = new Map(todosLugares(p).map(({ lugar }) => [lugar.id, lugar]));
  const com = (e: EstadoLugar) => linhas.filter((l) => l.estado === e);
  const recibos = linhas.filter((l) => {
    const lugar = lugares.get(l.lugarId)!;
    return !!lugar.recibo && folhaFechada(l.estado) && !!l.valores && situacaoRecibo(lugar, l.valores) !== "Bate certo";
  });
  const enviadas = com("enviada"), devolvidas = com("devolvida"), aprovadas = com("aprovada");
  // As devolvidas têm a sua linha em cima
  const falta = lugaresEmFalta(p).filter((x) => x.lugar.estado !== "devolvida");
  const pedidos: Pedido[] = [
    { chave: "aprovar", icone: "paper-plane-outline", cor: COLORS.text, titulo: `${quantos(enviadas.length, "folha", "folhas")} à espera de aprovação`, linhas: enviadas },
    { chave: "recibos", icone: "alert-circle-outline", cor: COR.ambar, titulo: `${quantos(recibos.length, "recibo que não bate", "recibos que não batem")} com a folha`, linhas: recibos },
    { chave: "pagar", icone: "cash-outline", cor: COR.verde, titulo: `${quantos(aprovadas.length, "folha aprovada", "folhas aprovadas")} por pagar`, linhas: aprovadas },
    { chave: "corrigir", icone: "return-down-back", cor: COR.ambar, titulo: `${quantos(devolvidas.length, "folha", "folhas")} por corrigir`, texto: "À espera do técnico. Fora dos totais até ele enviar outra vez.", linhas: devolvidas },
  ];
  const ha = pedidos.filter((x) => x.linhas.length);
  const semFolha = !!lembrar && falta.length > 0;
  const trocados = [...lugares.values()].flatMap((l) => {
    const quem = aceitePorOutra(l);
    return quem ? [{ l, quem }] : [];
  });
  if (!ha.length && !semFolha && !trocados.length) return null;
  const separador = { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14 };
  // No computador, o que é à esquerda e quem é à direita; no telemóvel, por baixo
  const fila = (chave: string, i: number, icone: NomeIcone, cor: string, titulo: string, texto: string | undefined, conteudo: React.ReactNode) => (
    <View key={chave} style={[{ flexDirection: largo ? "row" : "column", columnGap: 20, rowGap: 8 }, i > 0 && separador]}>
      <View style={{ flexDirection: "row", gap: 8, width: largo ? 330 : undefined, paddingTop: largo ? 6 : 0 }}>
        <Ionicons name={icone} size={18} color={cor} style={{ marginTop: 2 }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: cor, fontSize: 16, lineHeight: 22, fontWeight: "900" }}>{titulo}</Text>
          {!!texto && <P fraco style={{ fontSize: 13, lineHeight: 18 }}>{texto}</P>}
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, ...(largo ? { flex: 1, minWidth: 0 } : null) }}>{conteudo}</View>
    </View>
  );
  return (
    <Cartao style={{ gap: 14 }}>
      {trocados.length > 0 &&
        fila("trocados", 0, "person-outline", COR.ambar, `${quantos(trocados.length, "convite aceite", "convites aceites")} por outra pessoa`, "Se está certo, muda o nome no convite. Se não, troca a pessoa.",
          trocados.map(({ l, quem }) => <Pilula key={l.id} texto={`${quem}, no lugar de ${l.nome}`} onPress={() => abrirConvite(l.id)} />))}
      {ha.map((x, n) => ({ x, i: n + (trocados.length ? 1 : 0) })).map(({ x, i }) =>
        fila(x.chave, i, x.icone, x.cor, x.titulo, x.texto, x.linhas.map((l) => <Pilula key={l.lugarId} texto={l.nome} onPress={() => ir(rotas.folha(p.id, l.lugarId))} />))
      )}
      {semFolha &&
        fila("falta", ha.length + (trocados.length ? 1 : 0), "time-outline", COLORS.sub, falta.length === 1 ? "Falta 1 folha" : `Faltam ${falta.length} folhas`, undefined, (
          <>
            <P fraco style={{ flexShrink: 1 }}>{falta.map((x) => nomeDoLugar(x.lugar, x.indice) + (x.lugar.estado === "aceite" ? " (já aceitou)" : "")).join(", ")}</P>
            <View><LinkTexto texto="Lembrar" onPress={lembrar} /></View>
          </>
        ))}
    </Cartao>
  );
}

// ─── Acordo ───────────────────────────────────────────────────────────────────

function Acordo({ p }: { p: Producao }) {
  const { COLORS } = useTheme();
  return (
    <Cartao style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 32, rowGap: 10, paddingVertical: 12 }}>
      {linhasAcordo(p.regras).map((x) => (
        <View key={x.rotulo}>
          <Text style={{ color: COLORS.sub, fontSize: 13 }}>{x.rotulo}</Text>
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "700", marginTop: 1 }}>{x.valor}</Text>
        </View>
      ))}
    </Cartao>
  );
}

// ─── Departamento e lugares ───────────────────────────────────────────────────

function CartaoDepartamento({ p, d, bloco, fechada, abrir }: { p: Producao; d: Departamento; bloco: FrenteDepartamento; fechada: boolean; abrir: (a: Aberta) => void }) {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
  const t = bloco.totais;
  return (
    <Cartao style={{ paddingBottom: 6 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 18, rowGap: 8 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 10, flexShrink: 1 }}>
          <Text accessibilityRole="header" style={{ color: COLORS.text, fontSize: 18, fontWeight: "900" }}>{d.nome}</Text>
          <Text style={{ color: COLORS.sub, fontSize: 14 }}>{t.lugares ? `${t.comFolha} de ${quantos(t.lugares, "folha", "folhas")}` : "sem lugares"}</Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 8 }}>
          {!fechada && <LinkTexto tamanho={13} texto="Juntar lugares" onPress={() => abrir({ tipo: "juntar", depId: d.id })} />}
          {!fechada && <LinkTexto tamanho={13} texto={d.orcamento == null ? "Pôr orçamento" : "Editar"} onPress={() => abrir({ tipo: "departamento", depId: d.id })} />}
          {t.comFolha > 0 && <LinkTexto tamanho={13} texto="Folha da frente" onPress={() => ir(rotas.frente(p.id, d.id))} />}
        </View>
      </View>
      {bloco.orcado && (t.contadas ? <OrcadoRealLinha compacto o={bloco.orcado} faltam={bloco.faltam} style={{ marginTop: 10 }} /> : <P fraco style={{ marginTop: 4 }}>Orçado: {dinheiro(bloco.orcado.orcado)}</P>)}
      <View style={{ marginTop: 10 }}>
        {d.lugares.map((l, i) => (
          <LinhaLugar key={l.id} l={l} linha={bloco.linhas[i]} abrirFolha={() => ir(rotas.folha(p.id, l.id))} convite={fechada ? undefined : () => abrir({ tipo: "convite", lugarId: l.id })} />
        ))}
        {!d.lugares.length && <P fraco style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 12 }}>Ainda não há lugares neste departamento.</P>}
      </View>
    </Cartao>
  );
}

function LinhaLugar({ l, linha, abrirFolha, convite }: { l: Lugar; linha: LinhaFrente; abrirFolha: () => void; convite?: () => void }) {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const v = linha.valores;
  const fora = foraDoTotal(l.estado);
  const quando = l.envio
    ? `v${l.envio.versao} · ${fmtDataHora(l.envio.enviadoEm)}`
    : l.estado === "aceite" ? "Falta enviar a folha" : "Falta aceitar o convite";
  const nome = (
    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
      <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 20, fontWeight: "800" }}>{linha.nome}</Text>
      {!!linha.funcao && <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18 }}>{linha.funcao}</Text>}
    </View>
  );
  const estado = (
    <View style={largo ? { width: 190, gap: 3 } : { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, flexShrink: 1 }}>
      <EstadoChip estado={l.estado} />
      <Text style={{ color: COLORS.sub, fontSize: 12, lineHeight: 16 }}>{quando}{l.conviteFechado ? " · convite cancelado" : ""}</Text>
    </View>
  );
  const valor = (
    <View style={{ width: largo ? 120 : undefined, alignItems: "flex-end" }}>
      <Text style={{ color: fora || !v ? COLORS.sub : COLORS.text, fontSize: 15, lineHeight: 20, fontWeight: fora || !v ? "600" : "900" }}>{dinheiro(v?.base)}</Text>
      {fora ? <Text style={{ color: COR.ambar, fontSize: 12, fontWeight: "800" }}>por corrigir</Text> : !!v && <Text style={{ color: COLORS.sub, fontSize: 12 }}>sem IVA</Text>}
    </View>
  );
  const botoes = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, ...(largo ? { width: 190, justifyContent: "flex-end" as const } : null) }}>
      {!!convite && !!l.codigo && (v ? <View><LinkTexto tamanho={13} cor={COLORS.sub} texto="Convite" onPress={convite} /></View> : <Botao titulo="Convite" icone="link-outline" tipo="contorno" pequeno onPress={convite} />)}
      {!!v && <Botao titulo="Abrir folha" tipo={l.estado === "enviada" ? "cheio" : "contorno"} pequeno onPress={abrirFolha} />}
    </View>
  );
  const caixa = { borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 12 };
  if (largo) return <View style={[caixa, { flexDirection: "row", alignItems: "center", gap: 14 }]}>{nome}{estado}{valor}{botoes}</View>;
  return (
    <View style={[caixa, { gap: 8 }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>{nome}{valor}</View>
      {estado}
      {(!!v || (!!convite && !!l.codigo)) && botoes}
    </View>
  );
}
