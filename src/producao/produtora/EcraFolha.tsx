// src/producao/produtora/EcraFolha.tsx  (?id=&lugar=)
//
// A folha de um técnico, como ele a enviou: decidir (aprovar, devolver, pagar…),
// as versões e o que mudou, os valores, os dados para pagar, as despesas, o
// recibo e a própria folha. Só leitura: os valores são do técnico.
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { fmtData, fmtDataHora, fmtDiaDe } from "../datas";
import { acoesPossiveis } from "../estados";
import { compararRecibo, reciboDeOutraVersao, ROTULO_CAMPO_RECIBO } from "../faturar";
import { avisosDaFicha, fmtIban, fmtNif } from "../ficha";
import { abrirQuando } from "../ficheiros";
import { oQueMudou } from "../folhaEnvio";
import { confereTotais, encontrarLugar, funcaoDoLugar, linhaDaFrente, nomeDoLugar, todosLugares, type LinhaValores } from "../frente";
import type { Documento, Envio, Lugar, Producao } from "../tipos";
import { Aviso, Botao, BotaoCopiar, Cabecalho, Carregar, Cartao, COR, dinheiro, Escolhas, EstadoChip, Linha, LinkTexto, Pagina, RotuloSecao, useToast } from "../ui/pecas";
import { NaoExiste, P, PaginaSemDados, umParam } from "./comum";
import { Decidir } from "./decidir";
import { pdfDaFolha } from "./exportar";
import { folhaRecebidaHtml } from "./folhaRecebidaHtml";

export function EcraFolha() {
  const { repo, rotas } = useProducao();
  const params = useLocalSearchParams();
  const id = umParam(params.id), lugarId = umParam(params.lugar);
  const leitura = useLeitura(() => (id ? repo.ver(id) : Promise.resolve(null)), id);
  const achado = encontrarLugar(leitura.dados, lugarId);
  if (leitura.dados && achado?.lugar.envio) return <Folha key={lugarId} p={leitura.dados} lugarId={lugarId} recarregar={leitura.recarregar} />;
  return (
    <PaginaSemDados titulo="Folha do técnico">
      <Carregar leitura={leitura} naoExiste={<NaoExiste titulo="Esta produção não existe" texto="Foi apagada, ou o link não está completo." />}>
        {(p) =>
          achado ? (
            <NaoExiste titulo={`${nomeDoLugar(achado.lugar, achado.indice)} ainda não enviou a folha`} texto="Só vês a folha quando o técnico a enviar." botao="Ver a produção" para={rotas.producao(p.id)} />
          ) : (
            <NaoExiste titulo="Este lugar não existe" texto="Foi tirado da produção, ou o link não está completo." botao="Ver a produção" para={rotas.producao(p.id)} />
          )
        }
      </Carregar>
    </PaginaSemDados>
  );
}

function Folha({ p, lugarId, recarregar }: { p: Producao; lugarId: string; recarregar: () => Promise<void> }) {
  const { repo, rotas } = useProducao();
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const toast = useToast();
  const { lugar: l, departamento: d, indice } = encontrarLugar(p, lugarId)!;
  const ultima = l.envio!.versao;
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const versao = escolhida ?? ultima;
  // As duas versões inteiras: `ver` só traz a última, e sem as condições de trabalho
  const leitura = useLeitura(
    () => Promise.all([repo.envio(l.id, versao), versao > 1 ? repo.envio(l.id, versao - 1) : null]),
    `${l.id}:${versao}`
  );
  const [envio, anterior] = leitura.dados ?? [];
  const nome = nomeDoLugar(l, indice);
  const valores = useMemo(() => (envio ? linhaDaFrente(envio) : null), [envio]);

  // Quem está a aprovar passa de folha em folha sem voltar atrás
  const proxima = p.fechadaEm ? undefined : todosLugares(p).find((x) => x.lugar.estado === "enviada" && x.lugar.id !== l.id);

  return (
    <Pagina maxWidth={1100} sobreposto={toast.elemento}>
      <Cabecalho titulo={nome} subtitulo={[[funcaoDoLugar(l), d.nome].filter(Boolean).join(" · "), p.nome].join("\n")} voltarPara={rotas.producao(p.id)} direita={<EstadoChip estado={l.estado} />} />
      <View style={{ gap: 14 }}>
        <Decidir
          l={l}
          acoes={versao === ultima ? acoesPossiveis(l, !!p.fechadaEm) : []}
          fechadaEm={p.fechadaEm}
          transferir={valores?.transferir ?? null}
          recarregar={recarregar}
          avisar={toast.mostrar}
        />
        {l.estado !== "enviada" && !!proxima && (
          <LinkTexto
            texto={`Ver a próxima por aprovar: ${nomeDoLugar(proxima.lugar, proxima.indice)}`}
            onPress={() => router.replace(rotas.folha(p.id, proxima.lugar.id) as any)}
          />
        )}

        <Cartao style={{ gap: 12 }}>
          {l.versoes.length > 1 ? (
            <Escolhas
              rotulo="Versão"
              opcoes={[...l.versoes].reverse().map((v) => ({ valor: v.versao, texto: `v${v.versao} · ${fmtDataHora(v.enviadoEm)}` }))}
              valor={versao}
              mudar={setEscolhida}
            />
          ) : (
            <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>v1, enviada a {fmtDataHora(l.envio!.enviadoEm)}</Text>
          )}
          {versao !== ultima && (
            <Aviso tom="alerta" texto={`Estás a ver uma versão antiga. Só a v${ultima} conta e se pode decidir.`}>
              <LinkTexto texto={`Ver a v${ultima}`} cor={COR.ambar} onPress={() => setEscolhida(null)} />
            </Aviso>
          )}
          {!!envio?.mensagem && <P>«{envio.mensagem}»</P>}
          {!!envio && !!anterior && <Mudancas antes={anterior} depois={envio} />}
        </Cartao>
      </View>

      <Carregar leitura={leitura}>
        {([e]) => {
          const v = linhaDaFrente(e);
          const coluna = largo ? { flex: 1, minWidth: 0 } : null;
          return (
            <>
              <View style={{ flexDirection: largo ? "row" : "column", columnGap: 14 }}>
                <View style={coluna}><Valores e={e} v={v} /></View>
                <View style={coluna}><ParaPagar e={e} p={p} /></View>
              </View>
              <ReciboDoTecnico l={l} p={p} />
              <Despesas e={e} p={p} />
              <AFolha e={e} p={p} nome={nome} />
            </>
          );
        }}
      </Carregar>
    </Pagina>
  );
}

// ─── Versões ──────────────────────────────────────────────────────────────────

function Mudancas({ antes, depois }: { antes: Envio; depois: Envio }) {
  const { COLORS } = useTheme();
  const mudou = oQueMudou(antes.folha, depois.folha);
  const a = linhaDaFrente(antes).base, b = linhaDaFrente(depois).base;
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "900" }}>O que mudou desde a v{antes.versao}</Text>
      {mudou.length ? (
        mudou.map((x, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ color: COLORS.sub, fontSize: 15, lineHeight: 22 }}>•</Text>
            <P style={{ flex: 1 }}>{x}</P>
          </View>
        ))
      ) : (
        <P fraco>Os dias e as taxas são iguais.</P>
      )}
      <P style={{ fontWeight: "800" }}>
        {a === b ? "A base ficou igual." : `Base: de ${dinheiro(a)} para ${dinheiro(b)}.`}
      </P>
    </View>
  );
}

// ─── Valores e dados para pagar ───────────────────────────────────────────────

const pct = (n: number) => `${String(n).replace(".", ",")} %`;

function Valores({ e, v }: { e: Envio; v: LinhaValores }) {
  return (
    <>
      <RotuloSecao texto="Valores" />
      <Cartao style={{ paddingVertical: 6 }}>
        {!confereTotais(e, v) && (
          <Aviso tom="alerta" style={{ marginVertical: 8 }} texto="Os totais que o técnico viu ao enviar não são iguais a estes. Confirma com ele antes de pagar." />
        )}
        <Linha rotulo={`Honorários (${String(v.dias).replace(".", ",")} ${v.dias === 1 || v.dias === 0.5 ? "dia" : "dias"})`} valor={dinheiro(v.honorarios)} />
        {v.despesas > 0 && <Linha rotulo="Despesas faturadas pelo técnico" valor={dinheiro(v.despesas)} />}
        <Linha rotulo="Base (sem IVA)" valor={dinheiro(v.base)} forte />
        <Linha rotulo={v.ivaPct ? `IVA (${pct(v.ivaPct)})` : "IVA"} valor={v.ivaPct ? dinheiro(v.iva) : "Isento (art. 53.º)"} />
        <Linha rotulo={v.retencaoPct ? `Retenção de IRS (${pct(v.retencaoPct)})` : "Retenção de IRS"} valor={v.retencaoPct ? `-${dinheiro(v.retencao)}` : "Dispensa"} />
        <Linha
          rotulo="Líquido"
          valor={dinheiro(v.liquido)}
          ajuda={v.despesas > 0 ? "Com as despesas faturadas pelo técnico, por isso é maior do que o «Valor líquido» da folha de horas, que só conta os dias." : undefined}
        />
        {v.reembolsos > 0 && <Linha rotulo="Reembolsos" valor={dinheiro(v.reembolsos)} ajuda="Faturas em nome da produtora: sem IVA nem retenção." />}
        <Linha rotulo="A transferir" valor={dinheiro(v.transferir)} forte ultima />
      </Cartao>
    </>
  );
}

function ParaPagar({ e, p }: { e: Envio; p: Producao }) {
  const { COLORS } = useTheme();
  const { maquete } = useProducao();
  const f = e.ficha;
  const campos = [
    { rotulo: "Nome fiscal", valor: f.nomeFiscal },
    { rotulo: "NIF", valor: fmtNif(f.nif), copia: f.nif?.replace(/\s/g, "") },
    { rotulo: "Morada", valor: f.morada },
    { rotulo: "IBAN", valor: fmtIban(f.iban), copia: f.iban?.replace(/\s/g, "") },
  ].filter((x) => x.valor);
  // Os NIF da maquete têm o último algarismo errado de propósito, para não serem
  // de ninguém: o aviso aparecia em todas as folhas
  const estranhos = maquete ? [] : avisosDaFicha(f);
  return (
    <>
      <RotuloSecao texto="Para faturar e pagar" />
      <Cartao style={{ paddingVertical: 6 }}>
        {p.dadosApagadosEm ? (
          <P fraco style={{ paddingVertical: 8 }}>Os dados fiscais do técnico foram apagados a {fmtDiaDe(p.dadosApagadosEm)}, como manda a proteção de dados.</P>
        ) : (
          <>
            {estranhos.length > 0 && (
              <Aviso tom="alerta" style={{ marginVertical: 8 }} texto={`${estranhos.length === 2 ? "O NIF e o IBAN não parecem certos" : `O ${estranhos[0] === "nif" ? "NIF" : "IBAN"} não parece certo`}. Confirma com o técnico antes de pagar.`} />
            )}
            {campos.map((x) => (
              <View key={x.rotulo} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: COLORS.sub, fontSize: 13 }}>{x.rotulo}</Text>
                  <Text selectable style={{ color: COLORS.text, fontSize: 15, lineHeight: 20, fontWeight: "700" }}>{x.valor}</Text>
                </View>
                <BotaoCopiar texto={x.copia ?? x.valor!} oQue={x.rotulo} />
              </View>
            ))}
            <Linha rotulo="IVA" valor={f.isento53 ? "Isento (art. 53.º)" : `Com IVA${f.taxaIva != null ? ` a ${pct(f.taxaIva)}` : ""}`} />
            <Linha rotulo="Retenção de IRS" valor={f.dispensaRetencao ? "Dispensa de retenção" : f.taxaRetencao != null ? pct(f.taxaRetencao) : "—"} ultima />
          </>
        )}
      </Cartao>
    </>
  );
}

// ─── Recibo e despesas ────────────────────────────────────────────────────────

function VerDocumento({ doc }: { doc: Documento }) {
  const { repo } = useProducao();
  const { COLORS } = useTheme();
  const acao = useAcao();
  return (
    <View style={{ gap: 4, alignItems: "flex-start" }}>
      <Botao titulo="Ver documento" icone="open-outline" tipo="contorno" pequeno ocupado={acao.ocupado} onPress={() => acao.correr(() => abrirQuando(repo.linkDocumento(doc)))} />
      {!!acao.erro && <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 13 }}>{acao.erro}</Text>}
    </View>
  );
}

/** O recibo compara-se com a folha aprovada, campo a campo. */
function ReciboDoTecnico({ l, p }: { l: Lugar; p: Producao }) {
  const { COLORS } = useTheme();
  const r = l.recibo;
  if (!r) {
    if (l.aprovadaVersao == null) return null;
    return (
      <>
        <RotuloSecao texto="Recibo" />
        <Cartao>
          <P fraco>{p.dadosApagadosEm ? "Os recibos foram apagados com os dados fiscais." : "O técnico ainda não enviou o recibo."}</P>
        </Cartao>
      </>
    );
  }
  const outra = reciboDeOutraVersao(r, l.aprovadaVersao);
  const diferencas = l.aprovadaVersao != null ? compararRecibo(r, linhaDaFrente(l.envio!)) : [];
  return (
    <>
      <RotuloSecao texto="Recibo" />
      <Cartao style={{ gap: 12 }}>
        {l.aprovadaVersao == null ? (
          <Aviso texto="A folha foi reaberta depois deste recibo. Quando a aprovares outra vez, a app volta a compará-los." />
        ) : diferencas.length ? (
          <Aviso tom="alerta" titulo="Não bate com a folha">
            {diferencas.map((x) => (
              <Text key={x.campo} style={{ color: COR.ambar, fontSize: 14, lineHeight: 20 }}>
                {ROTULO_CAMPO_RECIBO[x.campo]}: {dinheiro(x.recibo)} no recibo, {dinheiro(x.folha)} na folha.
              </Text>
            ))}
            <Text style={{ color: COR.ambar, fontSize: 14, lineHeight: 20 }}>Fala com o técnico: pode ter de anular este recibo e emitir outro.</Text>
          </Aviso>
        ) : (
          !outra && <Aviso tom="ok" titulo="Bate certo com a folha" />
        )}
        {outra && <Aviso tom="alerta" texto={`Este recibo é da v${r.versao}, mas a aprovada é a v${l.aprovadaVersao}. Confirma com o técnico se há outro.`} />}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: 28, rowGap: 12 }}>
          {([["Número", r.numero || "—"], ["Valor base", dinheiro(r.base)], ["IVA", dinheiro(r.iva)], ["Retenção", dinheiro(r.retencao)], ["Importância recebida", dinheiro(r.total)]] as const).map(([rotulo, valor]) => (
            <View key={rotulo}>
              <Text style={{ color: COLORS.sub, fontSize: 13 }}>{rotulo}</Text>
              <Text selectable style={{ color: COLORS.text, fontSize: 15, fontWeight: "800", marginTop: 1 }}>{valor}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          {!!r.documento && <VerDocumento doc={r.documento} />}
          <Text style={{ color: COLORS.sub, fontSize: 13 }}>Enviado a {fmtDataHora(r.enviadoEm)}</Text>
        </View>
      </Cartao>
    </>
  );
}

function Despesas({ e, p }: { e: Envio; p: Producao }) {
  const { COLORS } = useTheme();
  if (!e.despesas.length) return null;
  return (
    <>
      <RotuloSecao texto="Despesas" />
      <Cartao style={{ paddingVertical: 4 }}>
        {e.despesas.map((d, i) => (
          <View key={d.id} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16, rowGap: 8, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.border }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 240 }}>
              <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 20, fontWeight: "800" }}>{d.descricao}</Text>
              <P fraco>{fmtData(d.data)} · {d.tipo === "faturada" ? "Faturada pelo técnico, no recibo dele" : "Fatura em nome da produtora, é um reembolso"}</P>
              {d.tipo === "reembolso" && <P fraco>O documento tem de ter o NIF da produtora{p.nif ? ` (${fmtNif(p.nif)})` : ""}.</P>}
            </View>
            <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "900" }}>{dinheiro(d.valor)}</Text>
            {d.documento && !p.dadosApagadosEm ? <VerDocumento doc={d.documento} /> : <Text style={{ color: COLORS.sub, fontSize: 13 }}>Sem documento</Text>}
          </View>
        ))}
      </Cartao>
    </>
  );
}

// ─── A folha ──────────────────────────────────────────────────────────────────

/** A moldura não se consegue medir de fora (sem allow-same-origin): é a folha que
 *  diz a altura com que ficou. A conta serve aos browsers que dão as medidas com
 *  o zoom já aplicado e aos que não. */
const DIZ_A_ALTURA = `<script>
(function(){
  function diz(){
    var h = document.documentElement.getBoundingClientRect(), b = document.body.getBoundingClientRect();
    if (h.width > 0) parent.postMessage({ alturaDaFolha: b.bottom * window.innerWidth / h.width }, '*');
  }
  window.addEventListener('load', diz);
  window.addEventListener('resize', function(){ setTimeout(diz, 80); });
  [100, 400, 1000].forEach(function(ms){ setTimeout(diz, ms); });
})();
</script>`;
const ALTURA_MAX = 6000;

function AFolha({ e, p, nome }: { e: Envio; p: Producao; nome: string }) {
  const { COLORS } = useTheme();
  const acao = useAcao();
  const moldura = useRef<HTMLIFrameElement>(null);
  const [altura, setAltura] = useState(600);
  const html = useMemo(() => folhaRecebidaHtml(e).ecra.replace("</body>", () => `${DIZ_A_ALTURA}</body>`), [e]);
  useEffect(() => {
    const ouvir = (ev: MessageEvent) => {
      if (ev.source !== moldura.current?.contentWindow) return;
      const n = Number(ev.data?.alturaDaFolha);
      if (n > 0) setAltura(Math.min(Math.ceil(n) + 4, ALTURA_MAX));
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);
  return (
    <>
      <RotuloSecao
        texto={`A folha (v${e.versao})`}
        direita={<Botao titulo="Tirar PDF" icone="download-outline" tipo="contorno" pequeno ocupado={acao.ocupado} onPress={() => acao.correr(() => pdfDaFolha(p, nome, e))} />}
      />
      <P fraco style={{ marginBottom: 10 }}>Tal como o técnico a enviou. É só para ler: os valores são dele, e só ele os muda.</P>
      {!!acao.erro && <Aviso tom="erro" texto={acao.erro} style={{ marginBottom: 10 }} />}
      {/* Nunca allow-same-origin: a folha foi escrita por outra pessoa */}
      {React.createElement("iframe", {
        ref: moldura,
        srcDoc: html,
        sandbox: "allow-scripts",
        title: `Folha de ${nome}`,
        style: { width: "100%", height: altura, border: `1px solid ${COLORS.border}`, borderRadius: 14, background: "#fff", boxSizing: "border-box" },
      })}
    </>
  );
}
