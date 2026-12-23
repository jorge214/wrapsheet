// src/producao/produtora/decidir.tsx
//
// O cartão das decisões, no topo da folha de um técnico: diz em que pé está e
// mostra só o que agora se pode fazer. Decide-se sempre sobre a última versão;
// se entretanto chegou outra, a base de dados recusa e a folha volta a ler-se.
import React, { useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useAcao, useProducao } from "../contexto";
import { fmtData, fmtDiaDe, hojeIso } from "../datas";
import type { Acao } from "../estados";
import { fmtIban } from "../ficha";
import type { EstadoLugar, Lugar } from "../tipos";
import { Aviso, Botao, BotaoCopiar, Campo, CampoData, Cartao, COR, dinheiro, Janela, Linha, LinkTexto } from "../ui/pecas";
import { AvisoRecibo, reciboPorConfirmar } from "./avisoRecibo";
import { P } from "./comum";

const TITULO: Record<EstadoLugar, string> = {
  convidado: "", aceite: "",
  enviada: "À espera da tua aprovação",
  devolvida: "Devolvida, à espera do técnico",
  aprovada: "Aprovada, por pagar",
  paga: "Paga",
};

const FEITO: Record<Acao, string> = {
  aprovar: "Folha aprovada",
  devolver: "Folha devolvida",
  retirar_devolucao: "Devolução retirada",
  reabrir: "Folha reaberta",
  pagar: "Marcada como paga",
  anular_pagamento: "Pagamento anulado",
};

function explicacao(l: Lugar): string {
  switch (l.estado) {
    case "enviada": return l.conviteFechado
      ? "O convite foi cancelado, por isso o técnico já não pode corrigir a folha. Podes aprová-la como está."
      : "Se estiver tudo certo, aprova. Se não, devolve-a com uma nota a dizer o que falta corrigir.";
    case "devolvida": return "Está fora dos totais até o técnico corrigir e enviar outra vez.";
    case "aprovada": return `Aprovada${l.aprovadaEm ? ` a ${fmtDiaDe(l.aprovadaEm)}` : ""}. Está fechada: o técnico já não a muda, e só tu a podes reabrir.`;
    case "paga": return `Paga${l.pagaEm ? ` a ${fmtData(l.pagaEm)}` : ""}${l.pagaRef ? ` (${l.pagaRef})` : ""}. Está fechada.`;
    default: return "";
  }
}

type Props = {
  l: Lugar;
  /** Vazia com uma versão antiga à vista ou com a produção fechada */
  acoes: Acao[];
  fechadaEm?: string | null;
  transferir: number | null;
  recarregar: () => Promise<void>;
  avisar: (texto: string) => void;
};

export function Decidir({ l, acoes, fechadaEm, transferir, recarregar, avisar }: Props) {
  const { COLORS } = useTheme();
  const { repo } = useProducao();
  const acao = useAcao();
  const [janela, setJanela] = useState<"devolver" | "pagar" | "reabrir" | null>(null);
  const versao = l.envio!.versao;
  const pode = (a: Acao) => acoes.includes(a);

  const decidir = async (a: Acao, o?: { nota?: string; data?: string; ref?: string }) => {
    const ok = await acao.correr(() => repo.decidir(l.id, a, versao, o));
    // Recusada ou não, o que está no ecrã pode já não ser o que lá está
    await recarregar();
    if (ok) { setJanela(null); avisar(FEITO[a]); }
  };
  const fecharJanela = () => { acao.limpar(); setJanela(null); };
  const verde = l.estado === "aprovada" || l.estado === "paga";
  const cor = verde ? COR.verde : l.estado === "devolvida" ? COR.ambar : COLORS.text;

  return (
    <Cartao style={{ gap: 12, borderWidth: 1.5, borderColor: cor, padding: 18 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: cor, fontSize: 20, fontWeight: "900" }}>{TITULO[l.estado]}</Text>
        <P>{explicacao(l)}</P>
        {!!fechadaEm && <P fraco>A produção está fechada, por isso aqui já não se muda nada.</P>}
      </View>
      {!!l.nota && <Aviso tom="alerta" titulo="A tua nota" texto={l.nota} icone="chatbubble-outline" />}
      {/* Os números estão em baixo, em «Recibo», e na janela de pagar */}
      {reciboPorConfirmar(l) && (
        <Aviso tom="alerta" texto={`O recibo do técnico não bate com a folha.${l.estado === "aprovada" ? " Vê a diferença antes de pagares." : ""}`} />
      )}
      {acoes.length > 0 && (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            {pode("aprovar") && <Botao titulo="Aprovar" icone="checkmark" cor={COR.verde} ocupado={acao.ocupado && !janela} onPress={() => decidir("aprovar")} />}
            {pode("devolver") && <Botao titulo="Devolver com nota" icone="return-down-back" tipo="contorno" onPress={() => setJanela("devolver")} />}
            {pode("retirar_devolucao") && <Botao titulo="Retirar a devolução" icone="arrow-undo-outline" tipo="contorno" ocupado={acao.ocupado} onPress={() => decidir("retirar_devolucao")} />}
            {pode("pagar") && <Botao titulo="Marcar como paga" icone="cash-outline" onPress={() => setJanela("pagar")} />}
            {pode("reabrir") && <Botao titulo="Reabrir" icone="lock-open-outline" tipo="contorno" onPress={() => setJanela("reabrir")} />}
            {pode("anular_pagamento") && <LinkTexto texto={acao.ocupado ? "A anular…" : "Anular o pagamento"} onPress={() => decidir("anular_pagamento")} />}
          </View>
          <P fraco style={{ fontSize: 13 }}>Avisamos o técnico por email de cada vez que decides.</P>
        </>
      )}
      {!!acao.erro && !janela && <Aviso tom="erro" texto={acao.erro} />}
      {janela === "devolver" && <JanelaDevolver ocupado={acao.ocupado} erro={acao.erro} onFechar={fecharJanela} confirmar={(nota) => decidir("devolver", { nota })} />}
      {janela === "reabrir" && <JanelaReabrir ocupado={acao.ocupado} erro={acao.erro} comRecibo={!!l.recibo} onFechar={fecharJanela} confirmar={(nota) => decidir("reabrir", { nota })} />}
      {janela === "pagar" && <JanelaPagar l={l} transferir={transferir} ocupado={acao.ocupado} erro={acao.erro} onFechar={fecharJanela} confirmar={(data, ref) => decidir("pagar", { data, ref })} />}
    </Cartao>
  );
}

type Base = { ocupado: boolean; erro: string | null; onFechar: () => void };

function JanelaDevolver({ ocupado, erro, onFechar, confirmar }: Base & { confirmar: (nota: string) => void }) {
  const [nota, setNota] = useState("");
  return (
    <Janela
      onFechar={onFechar}
      titulo="Devolver com nota"
      erro={erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Devolver" icone="return-down-back" ocupado={ocupado} desativado={!nota.trim()} onPress={() => confirmar(nota.trim())} />
        </>
      }
    >
      <P>A folha sai dos totais até o técnico a corrigir e enviar outra vez. Ele recebe esta nota por email.</P>
      <Campo rotulo="O que é preciso corrigir" valor={nota} mudar={setNota} exemplo="Ex.: Falta a refeição de dia 25." multilinha maximo={1000} foco />
    </Janela>
  );
}

function JanelaReabrir({ ocupado, erro, comRecibo, onFechar, confirmar }: Base & { comRecibo: boolean; confirmar: (nota?: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Janela
      onFechar={onFechar}
      titulo="Reabrir a folha"
      erro={erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Reabrir" icone="lock-open-outline" ocupado={ocupado} onPress={() => confirmar(motivo.trim() || undefined)} />
        </>
      }
    >
      <P>Deixa de estar aprovada e volta a ficar à espera da tua decisão. O técnico pode enviar outra versão.</P>
      <Campo rotulo="Motivo (opcional)" valor={motivo} mudar={setMotivo} ajuda="Segue no email ao técnico." maximo={1000} foco />
      {comRecibo && <Aviso tom="alerta" texto="O técnico já enviou o recibo desta folha. Se os valores mudarem, tem de emitir outro." />}
    </Janela>
  );
}

function JanelaPagar({ l, transferir, ocupado, erro, onFechar, confirmar }: Base & { l: Lugar; transferir: number | null; confirmar: (data: string, ref: string) => void }) {
  const { COLORS } = useTheme();
  const [data, setData] = useState(hojeIso());
  const [ref, setRef] = useState("");
  const iban = l.envio!.ficha.iban;
  const futuro = !!data && data > hojeIso();
  return (
    <Janela
      onFechar={onFechar}
      titulo="Marcar como paga"
      erro={erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo={reciboPorConfirmar(l) ? "Marcar como paga mesmo assim" : "Marcar como paga"} icone="cash-outline" ocupado={ocupado} desativado={!data || futuro} onPress={() => confirmar(data, ref.trim())} />
        </>
      }
    >
      <P fraco>A app não faz a transferência: fica só o registo de que pagaste.</P>
      <View style={{ backgroundColor: COLORS.bg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 4 }}>
        <Linha rotulo="A transferir" valor={dinheiro(transferir)} forte ultima={!iban} />
        {!!iban && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
            <Text selectable style={{ flex: 1, color: COLORS.text, fontSize: 14, fontWeight: "700" }}>{fmtIban(iban)}</Text>
            <BotaoCopiar texto={iban.replace(/\s/g, "")} titulo="Copiar IBAN" />
          </View>
        )}
      </View>
      {l.recibo ? <AvisoRecibo l={l} /> : <Aviso tom="alerta" texto="O técnico ainda não enviou o recibo." />}
      <CampoData rotulo="Data do pagamento" valor={data} mudar={setData} max={hojeIso()} erro={futuro ? "A data não pode ser no futuro." : undefined} />
      <Campo rotulo="Referência (opcional)" valor={ref} mudar={setRef} exemplo="Ex.: Transferência 118" maximo={80} />
    </Janela>
  );
}
