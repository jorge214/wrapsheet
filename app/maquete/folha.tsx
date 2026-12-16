// app/maquete/folha.tsx
//
// MAQUETE "WrapSheet Produção" — a FOLHA DE UM TÉCNICO vista pela produtora.
// /maquete/folha?id=<produção>&lugar=<lugar>
//
// SÓ LEITURA: a produtora vê o que o técnico ENVIOU (nunca a folha ao vivo) e
// nunca muda valores. A folha é o PDF de publicidade a sério (buildPdfHtml),
// num <iframe srcDoc> com o mesmo ajuste de largura do ecrã do projeto
// (app/projects/[id].tsx). Com mais do que um envio escolhe-se a versão, e
// diz-se em palavras simples o que mudou.
//
// Aprovar, devolver com nota e reabrir são da Fase 2: aparecem com o selo e
// mudam só o estado em memória. A folha só fecha com as DUAS aprovações (a do
// técnico é o envio) e só reabre se o outro lado aceitar.
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";

import { calcProject } from "../../src/calc/project";
import { buildPdfHtml } from "../../src/export/buildPdfHtml";
import {
  caminhoConvite,
  encontrarLugar,
  fmtDataHora,
  type Envio,
  type FolhaMaquete,
  type Lugar,
} from "../../src/maquete/dados";
import { aprovar, devolver, fecharPedido, reabrir, recusarPedido, retirarDevolucao, useProducao } from "../../src/maquete/estado";
import { linhaDaFrente } from "../../src/maquete/frente";
import { imprimirHtml } from "../../src/maquete/imprimir";
import { JanelaReabrir } from "../../src/maquete/janelas";
import {
  Aprovacoes,
  Botao,
  Cabecalho,
  Cartao,
  COR,
  cursorWeb,
  dinheiro,
  EstadoChip,
  ir,
  JanelaMaquete,
  LinkTexto,
  PaginaMaquete,
  RotuloSecao,
  SeloPublicidade,
  TagFase2,
  useToast,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";

/** O HTML da folha de publicidade, tal como o técnico a enviou. */
function htmlDaFolha(f: FolhaMaquete): string {
  const pc = calcProject({ formato: f.formato, dias: f.dias, tabela: f.tabela, fiscal: f.fiscal });
  return buildPdfHtml(
    f.perfil, f.projeto, f.dias, pc.calc, pc.totais as any, f.tabela as any, f.notas,
    "pt", "pt", "EUR", undefined, undefined, { fiscal: f.fiscal as any }
  );
}

/** O mesmo ajuste à largura do ecrã do projeto (app/projects/[id].tsx). */
const SCRIPT_AJUSTE = `<script>
(function(){
  function fit(){
    document.documentElement.style.zoom = '1';
    var w = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    var z = w > 0 ? Math.min(1, window.innerWidth / w) : 1;
    document.documentElement.style.zoom = String(z);
    // Com zoom pequeno (telefone) a folha refaz o layout e fica uns px mais
    // larga do que a medida a 100% — a coluna TOTAL ficava cortada. Corrige.
    for (var i = 0; i < 3; i++) {
      var sw = document.documentElement.scrollWidth;
      if (!(sw > window.innerWidth + 1)) break;
      z = z * window.innerWidth / sw;
      document.documentElement.style.zoom = String(z);
    }
  }
  document.addEventListener('DOMContentLoaded', function(){ fit(); setTimeout(fit, 60); setTimeout(fit, 300); });
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function(){ setTimeout(fit, 250); });
  fit(); setTimeout(fit, 60);
})();
</script></body>`;

/** "o que mudou", em palavras simples, entre um envio e o anterior. */
function oQueMudou(envios: Envio[], i: number): string[] {
  const e = envios[i];
  if (!e || i === 0) return [];
  const antes = linhaDaFrente(envios[i - 1].folha);
  const agora = linhaDaFrente(e.folha);
  const out: string[] = [];
  if (e.resumoMudancas) out.push(e.resumoMudancas);
  if (antes.valorFinal !== agora.valorFinal)
    out.push(`O valor final passou de ${dinheiro(antes.valorFinal)} para ${dinheiro(agora.valorFinal)}.`);
  else out.push("O valor final ficou igual.");
  return out;
}

export default function FolhaDoTecnico() {
  const { COLORS } = useTheme();
  const { width, height } = useWindowDimensions();
  const largo = width >= 900;
  const params = useLocalSearchParams<{ id?: string; lugar?: string }>();
  const id = typeof params.id === "string" ? params.id : undefined;
  const lugarId = typeof params.lugar === "string" ? params.lugar : undefined;
  const prod = useProducao(id);
  const achado = encontrarLugar(prod, lugarId);
  const toast = useToast();

  const envios = achado?.lugar.envios ?? [];
  const nEnvios = envios.length;
  /** Índice do envio a ver; null = o último */
  const [escolhido, setEscolhido] = useState<number | null>(null);
  // Um envio novo (ou outro lugar) volta a mostrar o último
  useEffect(() => setEscolhido(null), [nEnvios, lugarId]);
  const iVer = escolhido != null && escolhido < nEnvios ? escolhido : nEnvios - 1;
  const envio = envios[iVer];

  const html = useMemo(() => (envio ? htmlDaFolha(envio.folha) : ""), [envio]);
  const htmlVer = useMemo(() => html.replace("</body>", SCRIPT_AJUSTE), [html]);
  const valores = useMemo(() => (envio ? linhaDaFrente(envio.folha) : null), [envio]);

  const [devolvendo, setDevolvendo] = useState(false);
  const [nota, setNota] = useState("");
  const [pedindo, setPedindo] = useState(false);

  if (!prod || !achado) {
    return (
      <PaginaMaquete>
        <Cabecalho titulo="Folha não encontrada" voltarPara="/maquete/producoes" voltarTexto="Produções" />
        <Text style={{ color: COLORS.sub, fontSize: 15, marginBottom: 14 }}>
          Este lugar não existe (ou foi criado antes de recarregar a página — na maquete nada fica gravado).
        </Text>
        <LinkTexto texto="Ver as produções" onPress={() => router.replace("/maquete/producoes" as any)} />
      </PaginaMaquete>
    );
  }

  const { lugar, departamento, indice } = achado;
  const nome = envio?.folha.perfil.nome || lugar.nome || `Lugar ${indice + 1}`;
  const funcao = envio?.folha.perfil.funcao || lugar.funcao || "";
  const estado = lugar.estado;
  const voltarPara = `/maquete/producao?id=${encodeURIComponent(prod.id)}`;
  const ultimo = iVer === nEnvios - 1;

  const fazer = (acao: () => unknown, msg: string) => {
    acao();
    toast.mostrar(msg);
  };

  const confirmarDevolucao = () => {
    const n = nota.trim();
    if (!n) return;
    devolver(prod.id, lugar.id, n);
    setDevolvendo(false);
    setNota("");
    toast.mostrar(`Folha devolvida a ${nome}, com a nota.`);
  };

  const subtitulo = [funcao, departamento.nome, prod.nome].filter(Boolean).join(" · ");

  return (
    <PaginaMaquete
      maxWidth={1100}
      sobreposto={
        <>
          {toast.elemento}
          {pedindo && (
            <JanelaReabrir prodId={prod.id} lugarId={lugar.id} de="produtora" onFechar={() => setPedindo(false)} onPedido={() => toast.mostrar(`Pedido enviado a ${nome}.`)} />
          )}
          <JanelaMaquete
            visivel={devolvendo}
            onFechar={() => setDevolvendo(false)}
            titulo="Devolver com nota"
            botoes={
              <>
                <Botao titulo="Cancelar" tipo="contorno" onPress={() => setDevolvendo(false)} />
                <Botao titulo="Devolver" icone="return-down-back" cor={COR.ambar} desativado={!nota.trim()} onPress={confirmarDevolucao} />
              </>
            }
          >
            <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>
              A folha volta para {nome}, com esta nota. Corrige na app e envia outra vez (fica uma versão nova). A
              produtora não muda nada na folha.
            </Text>
            <TextInput
              value={nota}
              onChangeText={setNota}
              placeholder="Ex.: Falta a refeição de dia 25."
              placeholderTextColor={COLORS.sub}
              multiline
              autoFocus
              style={[
                {
                  minHeight: 96,
                  borderWidth: 1,
                  borderColor: COLORS.border,
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 15,
                  color: COLORS.text,
                  backgroundColor: COLORS.bg,
                  textAlignVertical: "top",
                },
                Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null,
              ]}
            />
          </JanelaMaquete>
        </>
      }
    >
      <Cabecalho
        titulo={nome}
        subtitulo={subtitulo}
        voltarPara={voltarPara}
        voltarTexto="Produção"
        direita={
          envio ? (
            <>
              <Botao titulo="Folha da frente" tipo="contorno" icone="list-outline" pequeno
                onPress={() => ir(`/maquete/frente?id=${encodeURIComponent(prod.id)}&dep=${encodeURIComponent(departamento.id)}`)} />
              <Botao titulo="Tirar PDF" icone="download-outline" pequeno
                onPress={() => { imprimirHtml(html); toast.mostrar("A abrir a impressão: escolha «Guardar como PDF»."); }} />
            </>
          ) : undefined
        }
      />

      {/* Estado + versão */}
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <EstadoChip estado={estado} />
        <SeloPublicidade />
        {envio && (
          <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>
            v{envio.versao} · enviada a {fmtDataHora(envio.enviadoEm)}
          </Text>
        )}
      </View>

      {/* Só leitura */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderLeftWidth: 4, borderLeftColor: COLORS.text, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11 }}>
        <Ionicons name="lock-closed" size={18} color={COLORS.text} />
        <Text style={{ flex: 1, color: COLORS.text, fontSize: 14, fontWeight: "800" }}>
          Só leitura: a produtora não pode mudar valores.
          <Text style={{ color: COLORS.sub, fontWeight: "600" }}> Vê o que o técnico enviou{estado === "enviada" && !lugar.conviteFechado ? "; para corrigir, devolve-lhe a folha com uma nota." : "."}</Text>
        </Text>
      </View>

      {/* Devolvida: a nota */}
      {estado === "devolvida" && (
        <View style={{ marginTop: 12, flexDirection: "row", gap: 10, backgroundColor: COR.ambarFundo, borderWidth: 1, borderColor: COR.ambarBorda, borderRadius: 12, padding: 14 }}>
          <Ionicons name="return-down-back" size={18} color={COR.ambar} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: COR.ambar, fontSize: 14, fontWeight: "900" }}>Devolvida ao técnico</Text>
              <TagFase2 />
            </View>
            {!!lugar.notaDevolucao && <Text style={{ color: COLORS.text, fontSize: 15 }}>«{lugar.notaDevolucao}»</Text>}
            <Text style={{ color: COR.ambar, fontSize: 13 }}>
              {lugar.conviteFechado
                ? `O convite foi cancelado: ${nome} já não pode corrigir. Para contar a folha como está, retire a devolução.`
                : `À espera que ${nome} corrija e envie outra vez.`}
            </Text>
          </View>
        </View>
      )}

      {!envio ? (
        <SemFolha estado={estado} codigo={lugar.codigo} nome={nome} />
      ) : (
        <>
          {/* Versões */}
          {nEnvios > 1 && (
            <>
              <RotuloSecao texto="Versões enviadas" />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {envios.map((e, i) => {
                  const ativo = i === iVer;
                  return (
                    <Pressable
                      key={e.versao}
                      onPress={() => setEscolhido(i)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: ativo }}
                      style={({ pressed, hovered }: any) => [
                        { borderRadius: 999, borderWidth: 1.5, borderColor: ativo ? COLORS.text : COLORS.border, backgroundColor: ativo ? COLORS.text : COLORS.card, paddingHorizontal: 14, paddingVertical: 7 },
                        hovered && !ativo ? { borderColor: COLORS.sub } : null,
                        pressed ? { opacity: 0.7 } : null,
                        cursorWeb,
                      ]}
                    >
                      <Text style={{ color: ativo ? COLORS.bg : COLORS.text, fontSize: 13, fontWeight: "800" }}>
                        v{e.versao} · {fmtDataHora(e.enviadoEm)}{i === nEnvios - 1 ? " (a última)" : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {iVer > 0 ? (
                <Cartao style={{ marginTop: 10, padding: 14 }}>
                  <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", marginBottom: 6 }}>
                    O que mudou na v{envio.versao}
                  </Text>
                  {oQueMudou(envios, iVer).map((t) => (
                    <View key={t} style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                      <Text style={{ color: COLORS.text, fontSize: 15 }}>•</Text>
                      <Text style={{ flex: 1, color: COLORS.text, fontSize: 15, lineHeight: 21 }}>{t}</Text>
                    </View>
                  ))}
                </Cartao>
              ) : (
                <Text style={{ color: COLORS.sub, fontSize: 14, marginTop: 10 }}>A primeira folha que {nome} enviou.</Text>
              )}
              {!ultimo && (
                <View style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: COR.ambarFundo, borderRadius: 12, borderWidth: 1, borderColor: COR.ambarBorda, paddingHorizontal: 12, paddingVertical: 9 }}>
                  <Ionicons name="time-outline" size={16} color={COR.ambar} />
                  <Text style={{ flex: 1, color: COR.ambar, fontSize: 13, fontWeight: "800" }}>
                    Está a ver uma versão antiga. A que conta é a v{nEnvios}.
                  </Text>
                </View>
              )}
            </>
          )}

          {/* Números desta versão */}
          {valores && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
              <Numero rotulo="Dias" valor={String(valores.dias).replace(".", ",")} />
              <Numero rotulo="Antes de IRS e IVA" valor={dinheiro(valores.bruto)} />
              <Numero rotulo="Valor final" valor={dinheiro(valores.valorFinal)} forte />
            </View>
          )}

          {/* As duas aprovações e o que a produtora pode fazer (Fase 2) */}
          <Aprovacoes lugar={lugar} eu="produtora" />
          {!ultimo ? (
            // Aprovar ou devolver vale para a última versão: nunca com outra à vista
            <Cartao style={{ marginTop: 16, padding: 14, gap: 10 }}>
              <Text style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>
                Está a ver a v{envio.versao}. Aprovar ou devolver faz-se com a última versão à vista.
              </Text>
              <Botao titulo={`Ver a v${nEnvios}`} icone="arrow-forward" onPress={() => setEscolhido(null)} />
            </Cartao>
          ) : <Acoes
            lugar={lugar}
            nome={nome}
            largo={largo}
            aprovar={() =>
              fazer(
                () => aprovar(prod.id, lugar.id),
                lugar.tecnicoAprovou ? `Folha de ${nome} aprovada pelos dois. Fica fechada.` : `Aprovada. Falta ${nome} aprovar.`
              )
            }
            devolver={() => { setNota(""); setDevolvendo(true); }}
            retirarDevolucao={() => fazer(() => retirarDevolucao(prod.id, lugar.id), "Devolução retirada. A folha volta a contar.")}
            pedirReabrir={() => setPedindo(true)}
            aceitarReabrir={() => fazer(() => reabrir(prod.id, lugar.id), `Folha de ${nome} reaberta.`)}
            recusarPedido={() => fazer(() => recusarPedido(prod.id, lugar.id), `A folha continua fechada. ${nome} fica a saber.`)}
            retirarPedido={() => fazer(() => fecharPedido(prod.id, lugar.id), "Pedido retirado. A folha continua fechada.")}
          />}

          {/* A folha */}
          <RotuloSecao texto={`A folha (v${envio.versao})`} />
          {Platform.OS === "web" ? (
            <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, overflow: "hidden", backgroundColor: "#fff" }}>
              {/* @ts-ignore — <iframe> só existe na web (react-native-web) */}
              <iframe
                key={`${lugar.id}-${envio.versao}`}
                title={`Folha de ${nome}, versão ${envio.versao}`}
                srcDoc={htmlVer}
                style={{ width: "100%", height: Math.max(520, Math.round(height * 0.8)), border: "none", display: "block", background: "#fff" }}
              />
            </View>
          ) : null}
        </>
      )}
    </PaginaMaquete>
  );
}

// ─── Peças ────────────────────────────────────────────────────────────────────

function Numero({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 150, backgroundColor: forte ? COLORS.text : COLORS.card, borderColor: forte ? COLORS.text : COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14 }}>
      <Text style={{ color: forte ? COLORS.bg : COLORS.sub, opacity: forte ? 0.75 : 1, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{rotulo}</Text>
      <Text style={{ color: forte ? COLORS.bg : COLORS.text, fontSize: 22, fontWeight: "900", marginTop: 6 }} numberOfLines={1}>{valor}</Text>
    </View>
  );
}

/** Os botões da produtora, conforme o estado. Todos da Fase 2. */
function Acoes({
  lugar,
  nome,
  largo,
  aprovar,
  devolver,
  retirarDevolucao,
  pedirReabrir,
  aceitarReabrir,
  recusarPedido,
  retirarPedido,
}: {
  lugar: Lugar;
  nome: string;
  largo: boolean;
  aprovar: () => void;
  devolver: () => void;
  retirarDevolucao: () => void;
  pedirReabrir: () => void;
  aceitarReabrir: () => void;
  recusarPedido: () => void;
  retirarPedido: () => void;
}) {
  const { COLORS } = useTheme();
  // Convite cancelado: ninguém do outro lado pode corrigir, aprovar ou aceitar
  const conviteFechado = !!lugar.conviteFechado;
  const pedido = lugar.pedidoReabrir;
  let explica = "";
  let botoes: React.ReactNode = null;
  switch (lugar.estado) {
    case "enviada":
      explica = !lugar.tecnicoAprovou && conviteFechado
        ? `A folha foi reaberta e o convite de ${nome} foi cancelado antes de a voltar a aprovar. Continua a contar nos totais, mas já não pode fechar.`
        : lugar.produtoraAprovou
          ? `A produtora já aprovou. A folha fecha quando ${nome} aprovar também.`
          : !lugar.tecnicoAprovou
            ? `A folha foi reaberta. Pode aprová-la já; só fecha quando ${nome} aprovar também. Se ${nome} enviar uma versão nova, aprova-se essa.`
            : conviteFechado
              ? "O convite foi cancelado, por isso esta folha já não pode ser corrigida. Se está certa, aprove."
              : `${nome} já aprovou estas horas e valores. Se concorda, aprove, e a folha fecha. Se falta alguma coisa, devolva com uma nota.`;
      botoes = !lugar.tecnicoAprovou && conviteFechado ? null : (
        <>
          {!lugar.produtoraAprovou && <Botao titulo="Aprovar" icone="checkmark" cor={COR.verde} fase2 onPress={aprovar} />}
          {!conviteFechado && (
            <Botao titulo="Devolver com nota" icone="return-down-back" tipo="contorno" cor={COR.ambar} fase2 onPress={devolver} />
          )}
        </>
      );
      break;
    case "aprovada":
      if (conviteFechado) {
        explica = "Aprovada pelos dois: a folha está fechada. O convite foi cancelado, por isso já não se pode reabrir.";
      } else if (pedido?.de === "tecnico") {
        explica = `${nome} pediu para reabrir a folha: «${pedido.motivo}» Se aceitar, voltam a ser precisas as duas aprovações.`;
        botoes = (
          <>
            <Botao titulo="Aceitar e reabrir" icone="lock-open-outline" fase2 onPress={aceitarReabrir} />
            <Botao titulo="Manter fechada" icone="lock-closed-outline" tipo="contorno" fase2 onPress={recusarPedido} />
          </>
        );
      } else if (pedido) {
        explica = `Pediu para reabrir a folha: «${pedido.motivo}» Está à espera que ${nome} aceite.`;
        botoes = <Botao titulo="Retirar o pedido" icone="arrow-undo-outline" tipo="contorno" fase2 onPress={retirarPedido} />;
      } else {
        const recusa = lugar.pedidoRecusado?.de === "produtora" ? `${nome} não aceitou reabrir (${fmtDataHora(lugar.pedidoRecusado.em)}). ` : "";
        explica = `${recusa}Aprovada pelos dois: a folha está fechada e ninguém a muda. Para a corrigir, peça para reabrir; ${nome} tem de aceitar.`;
        botoes = <Botao titulo="Pedir para reabrir" icone="lock-open-outline" tipo="contorno" fase2 onPress={pedirReabrir} />;
      }
      break;
    case "devolvida":
      explica = conviteFechado
        ? "O convite foi cancelado e ninguém a pode corrigir. Retire a devolução para a folha voltar a contar."
        : "Está com o técnico para corrigir. Quando ele enviar outra vez, aparece aqui como versão nova.";
      botoes = <Botao titulo="Retirar a devolução" icone="arrow-undo-outline" tipo="contorno" fase2 onPress={retirarDevolucao} />;
      break;
    default:
      return null;
  }
  return (
    <Cartao style={{ marginTop: 16, padding: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>Ações da produtora</Text>
        <TagFase2 />
      </View>
      <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20, marginBottom: 12 }}>{explica}</Text>
      <View style={{ flexDirection: largo ? "row" : "column", flexWrap: "wrap", gap: 10 }}>{botoes}</View>
    </Cartao>
  );
}

/** Ainda não há folha enviada: explica em que pé está o lugar. */
function SemFolha({ estado, codigo, nome }: { estado: string; codigo: string; nome: string }) {
  const { COLORS } = useTheme();
  const texto =
    estado === "convidado"
      ? `O convite ainda não foi aceite. Quando ${nome} aceitar e enviar a folha, ela aparece aqui.`
      : estado === "aceite"
        ? `${nome} já aceitou o convite e está a preencher a folha. Ainda não enviou nada — a produtora só vê o que é enviado.`
        : "Ainda não há nenhuma folha enviada.";
  return (
    <Cartao style={{ marginTop: 16, alignItems: "center", paddingVertical: 32, gap: 10 }}>
      <Ionicons name="document-outline" size={36} color={COLORS.sub} />
      <Text style={{ color: COLORS.text, fontSize: 17, fontWeight: "900" }}>Sem folha enviada</Text>
      <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20, textAlign: "center", maxWidth: 460 }}>{texto}</Text>
      {estado === "convidado" && (
        <View style={{ alignItems: "center", gap: 8, marginTop: 4 }}>
          <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase" }}>Código do convite</Text>
          <Text style={{ color: COLORS.text, fontSize: 26, fontWeight: "900", letterSpacing: 4 }}>{codigo}</Text>
          <LinkTexto texto="Ver o convite" onPress={() => ir(caminhoConvite(codigo))} />
        </View>
      )}
    </Cartao>
  );
}
