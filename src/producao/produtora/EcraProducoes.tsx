// src/producao/produtora/EcraProducoes.tsx
//
// A lista de produções da conta: quanto custa cada uma e o que nela pede
// atenção. Os totais vêm já somados da base de dados (repo.lista).
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useLeitura, useProducao } from "../contexto";
import { fmtData, fmtDiaDe, fmtPeriodo, hojeIso } from "../datas";
import { procurarProducoes } from "../procurar";
import { dataDeApagar, quaseAApagar } from "../retencao";
import type { ProducaoResumo } from "../tipos";
import { Aviso, Botao, Cabecalho, Campo, Carregar, Cartao, COR, CustoEquipa, Etiqueta, ir, LinkTexto, Pagina, RotuloSecao } from "../ui/pecas";
import { P, quantos } from "./comum";

/** Com menos do que isto, a lista vê-se toda de uma vez. */
const PROCURAR_A_PARTIR_DE = 4;

export function EcraProducoes() {
  const { repo, rotas } = useProducao();
  const lista = useLeitura(() => repo.lista(), "lista");
  const [texto, setTexto] = useState("");
  const [verArquivo, setVerArquivo] = useState(false);
  const vazia = lista.dados?.length === 0;
  return (
    <Pagina>
      <Cabecalho titulo="Produções" direita={!vazia && <Botao titulo="Nova produção" icone="add" onPress={() => ir(rotas.nova)} />} />
      <Carregar leitura={lista}>
        {(todas) => {
          if (!todas.length) return <SemProducoes />;
          const achadas = procurarProducoes(todas, texto);
          const abertas = achadas.filter((p) => !p.fechadaEm), fechadas = achadas.filter((p) => p.fechadaEm && !p.arquivadaEm);
          const arquivadas = achadas.filter((p) => p.fechadaEm && p.arquivadaEm);
          // Quem procura, procura em tudo: o que se acha no arquivo fica à vista
          const arquivoAberto = verArquivo || !!texto.trim();
          return (
            <>
              {todas.length >= PROCURAR_A_PARTIR_DE && (
                <Campo rotulo="Procurar" valor={texto} mudar={setTexto} exemplo="Filme, produtora, agência, cliente ou mês" style={[{ marginBottom: 14 }]} />
              )}
              {!achadas.length && <Aviso titulo="Não encontrei nenhuma produção" texto={`Nada com «${texto.trim()}». Experimenta só uma palavra do nome, ou o mês.`} icone="search-outline" />}
              <View style={{ gap: 12 }}>{abertas.map((p) => <CartaoProducao key={p.id} p={p} />)}</View>
              {fechadas.length > 0 && (
                <>
                  <RotuloSecao texto="Fechadas" />
                  <View style={{ gap: 12 }}>{fechadas.map((p) => <CartaoProducao key={p.id} p={p} />)}</View>
                </>
              )}
              {arquivadas.length > 0 && (
                <>
                  <RotuloSecao texto={`Arquivadas · ${arquivadas.length}`} />
                  {!texto.trim() && <LinkTexto texto={verArquivo ? "Esconder as arquivadas" : "Ver as arquivadas"} onPress={() => setVerArquivo((v) => !v)} />}
                  {arquivoAberto && <View style={{ gap: 12, marginTop: texto.trim() ? 0 : 12 }}>{arquivadas.map((p) => <CartaoProducao key={p.id} p={p} />)}</View>}
                </>
              )}
            </>
          );
        }}
      </Carregar>
    </Pagina>
  );
}

function CartaoProducao({ p }: { p: ProducaoResumo }) {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
  const { enviada, devolvida, aprovada } = p.porEstado;
  const extra = [p.agencia, p.cliente].filter(Boolean).join(" · ");
  const apagar = quaseAApagar(p.fechadaEm, hojeIso()) && !p.dadosApagadosEm ? dataDeApagar(p.fechadaEm) : null;
  return (
    <Cartao onPress={() => ir(rotas.producao(p.id))} style={p.fechadaEm ? { backgroundColor: COLORS.bg } : undefined}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 32, rowGap: 14 }}>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 280, gap: 4 }}>
          <Text style={{ color: COLORS.text, fontSize: 19, lineHeight: 24, fontWeight: "900" }}>{p.nome}</Text>
          <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>{p.produtora} · {fmtPeriodo(p.inicio, p.fim)}</Text>
          {!!extra && <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>{extra}</Text>}
          <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "700", marginTop: 4 }}>
            {p.lugares ? `${p.comFolha} de ${quantos(p.lugares, "folha enviada", "folhas enviadas")}` : "Ainda sem lugares"}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {!!p.fechadaEm && <Etiqueta texto={`Fechada a ${fmtDiaDe(p.fechadaEm)}`} cor={COLORS.sub} icone="lock-closed-outline" />}
            {enviada > 0 && <Etiqueta texto={`${enviada} por aprovar`} cor={COLORS.text} cheia icone="paper-plane-outline" />}
            {devolvida > 0 && <Etiqueta texto={`${devolvida} por corrigir`} cor={COR.ambar} fundo={COR.ambarFundo} icone="return-down-back" />}
            {!p.fechadaEm && !!p.recibosPorConfirmar && (
              <Etiqueta texto={p.recibosPorConfirmar === 1 ? "1 recibo não bate com a folha" : `${p.recibosPorConfirmar} recibos não batem com a folha`} cor={COR.ambar} fundo={COR.ambarFundo} icone="alert-circle-outline" />
            )}
            {aprovada > 0 && <Etiqueta texto={`${aprovada} por pagar`} cor={COR.verde} fundo={COR.verdeFundo} icone="cash-outline" />}
          </View>
        </View>
        {/* Sem folhas, eram só traços */}
        {p.comFolha > 0 && <CustoEquipa compacto totais={{ ...p.totais, porCorrigir: p.porCorrigir }} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 300, maxWidth: 440 }} />}
      </View>
      {!!apagar && (
        <Aviso tom="alerta" style={{ marginTop: 14 }} texto={`Os dados fiscais apagam-se a ${fmtData(apagar)}. Exporta o que precisares antes.`} />
      )}
    </Cartao>
  );
}

const PASSOS = [
  { titulo: "Crias a produção", texto: "Os dados, as datas, os departamentos e um lugar por técnico." },
  { titulo: "Mandas os convites", texto: "Cada lugar tem um link. O técnico abre-o e a folha dele já traz os dados da produção." },
  { titulo: "Recebes as folhas", texto: "Aprovas ou devolves com uma nota. A folha da frente faz-se sozinha." },
];

function SemProducoes() {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
  return (
    <Cartao style={{ padding: 24, gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: "900" }}>As folhas da equipa toda num só sítio</Text>
        <P fraco>Ainda não tens nenhuma produção. Funciona assim:</P>
      </View>
      {PASSOS.map((x, i) => (
        <View key={x.titulo} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ width: 30, height: 30, borderRadius: 999, backgroundColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: COLORS.bg, fontSize: 14, fontWeight: "900" }}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "800" }}>{x.titulo}</Text>
            <P fraco>{x.texto}</P>
          </View>
        </View>
      ))}
      <Botao titulo="Criar a primeira produção" icone="add" onPress={() => ir(rotas.nova)} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Ionicons name="eye-off-outline" size={16} color={COLORS.sub} style={{ marginTop: 2 }} />
        <P fraco style={{ flex: 1 }}>Só vês o que cada técnico te enviar, e os valores são sempre os dele.</P>
      </View>
    </Cartao>
  );
}
