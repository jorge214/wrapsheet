// src/maquete/janelas.tsx
//
// As janelas do ecrã da produção (lado da produtora, MAQUETE):
//   - "Lembrar quem falta": a mensagem pronta, para copiar ou abrir no WhatsApp;
//   - "Trocar pessoa" / "Cancelar convite": anula o código antigo e mostra o novo.
// Montam-se só quando abertas (o estado nasce limpo de cada vez).
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { funcaoDoLugar, nomeDoLugar, type Lugar, type Producao } from "./dados";
import { cancelarConvite, trocarPessoa } from "./estado";
import { linkWhatsApp, lugaresEmFalta, mensagemLembrete } from "./lembrete";
import { Botao, COR, copiarTexto, JanelaMaquete, linkConviteAbsoluto } from "./ui";

const semContorno = Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null;

// ─── Lembrar quem falta ───────────────────────────────────────────────────────

export function JanelaLembrete({ p, onFechar }: { p: Producao; onFechar: () => void }) {
  const { COLORS } = useTheme();
  const [texto, setTexto] = useState(() => mensagemLembrete(p, linkConviteAbsoluto));
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const n = lugaresEmFalta(p).length;

  const copiar = async () => {
    const ok = await copiarTexto(texto);
    setAviso({ ok, texto: ok ? "Mensagem copiada." : "Não deu para copiar. Selecione o texto e copie à mão." });
  };
  const whatsapp = () => {
    if (typeof window !== "undefined") window.open(linkWhatsApp(texto), "_blank", "noopener,noreferrer");
  };

  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo="Lembrar quem falta"
      botoes={
        <>
          <Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Copiar mensagem" tipo="contorno" icone="copy-outline" onPress={copiar} />
          <Botao titulo="Abrir no WhatsApp" icone="logo-whatsapp" onPress={whatsapp} />
        </>
      }
    >
      <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>
        {n === 1 ? "Falta 1 folha." : `Faltam ${n} folhas.`} A mensagem já leva o link do convite de cada lugar. Pode
        mudar o texto antes de a mandar.
      </Text>
      <TextInput
        value={texto}
        onChangeText={(t) => {
          setTexto(t);
          setAviso(null);
        }}
        multiline
        accessibilityLabel="Mensagem para quem falta"
        style={[
          {
            height: 280,
            borderWidth: 1,
            borderColor: COLORS.border,
            borderRadius: 12,
            padding: 12,
            fontSize: 14,
            lineHeight: 20,
            color: COLORS.text,
            backgroundColor: COLORS.bg,
            textAlignVertical: "top",
          },
          semContorno,
        ]}
      />
      {aviso && (
        <Text style={{ color: aviso.ok ? COR.verde : COR.ambar, fontSize: 14, fontWeight: "800" }}>{aviso.texto}</Text>
      )}
    </JanelaMaquete>
  );
}

// ─── Trocar pessoa / Cancelar convite ─────────────────────────────────────────

export type AcaoConvite = { modo: "trocar" | "cancelar"; lugar: Lugar; indice: number };

export function JanelaConvite({ p, acao, onFechar }: { p: Producao; acao: AcaoConvite; onFechar: () => void }) {
  const { COLORS } = useTheme();
  const { modo, lugar, indice } = acao; // o lugar como estava ao abrir a janela
  const trocar = modo === "trocar";
  const temFolha = lugar.envios.length > 0;
  const quem = nomeDoLugar(lugar, indice);
  const [nome, setNome] = useState("");
  const [funcao, setFuncao] = useState(funcaoDoLugar(lugar));
  const [novo, setNovo] = useState<Lugar | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const confirmar = () => {
    const r = trocar ? trocarPessoa(p.id, lugar.id, { nome, funcao }) : cancelarConvite(p.id, lugar.id);
    if (r) setNovo(r);
    else onFechar();
  };
  const copiar = async () => {
    if (!novo) return;
    const ok = await copiarTexto(linkConviteAbsoluto(novo.codigo));
    setAviso(ok ? "Link copiado." : `Não deu para copiar. O código é ${novo.codigo}.`);
  };

  if (novo) {
    return (
      <JanelaMaquete
        visivel
        onFechar={onFechar}
        titulo={trocar ? "Pessoa trocada" : "Convite cancelado"}
        botoes={
          <>
            <Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />
            <Botao titulo="Copiar link novo" icone="link-outline" onPress={copiar} />
          </>
        }
      >
        <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
          O código {lugar.codigo} deixou de funcionar.{" "}
          {trocar ? `Mande o convite novo a ${novo.nome || "quem fica com o lugar"}.` : "O lugar está livre, com este código novo."}
        </Text>
        <View style={{ backgroundColor: COLORS.bg, borderRadius: 14, padding: 16, alignItems: "center", gap: 4 }}>
          <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>Código novo</Text>
          <Text selectable style={{ color: COLORS.text, fontSize: 30, fontWeight: "900", letterSpacing: 5 }}>{novo.codigo}</Text>
        </View>
        {!!aviso && <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "800" }}>{aviso}</Text>}
      </JanelaMaquete>
    );
  }

  const campo = (rotulo: string, valor: string, mudar: (v: string) => void, exemplo: string, foco = false) => (
    <View style={{ gap: 5 }}>
      <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{rotulo}</Text>
      <TextInput
        value={valor}
        onChangeText={mudar}
        placeholder={exemplo}
        placeholderTextColor={COLORS.sub}
        accessibilityLabel={rotulo}
        autoFocus={foco}
        onSubmitEditing={confirmar}
        style={[
          { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: COLORS.text, backgroundColor: COLORS.bg, minWidth: 0 },
          semContorno,
        ]}
      />
    </View>
  );

  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo={trocar ? "Trocar pessoa" : "Cancelar convite"}
      botoes={
        <>
          <Botao titulo="Voltar" tipo="contorno" onPress={onFechar} />
          <Botao titulo={trocar ? "Trocar pessoa" : "Cancelar convite"} icone={trocar ? "swap-horizontal" : "close-circle-outline"} onPress={confirmar} />
        </>
      }
    >
      <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
        O convite de {quem} ({lugar.codigo}) deixa de funcionar e é criado um código novo
        {trocar ? " para a pessoa que entra." : ". O lugar fica livre."}
      </Text>
      {(temFolha || lugar.estado === "aceite") && (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 12, padding: 12 }}>
          <Ionicons name="information-circle-outline" size={18} color={COR.ambar} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, color: COR.ambar, fontSize: 14, lineHeight: 20, fontWeight: "700" }}>
            {temFolha
              ? `${
                  lugar.estado === "devolvida"
                    ? `A folha de ${quem} está por corrigir e fica fora dos totais. Sem o convite já não a pode corrigir: para a contar como está, abra a folha e retire a devolução.`
                    : `A folha que ${quem} já enviou fica na produção, com o valor dela.`
                } O convite novo fica num lugar novo, logo a seguir.`
              : `${quem} já tinha aceitado: deixa de poder enviar a folha para esta produção.`}
          </Text>
        </View>
      )}
      {trocar && campo("Nome de quem entra (opcional)", nome, setNome, "ex.: Rui Melo", true)}
      {trocar && campo("Função (opcional)", funcao, setFuncao, "ex.: Operador de Câmara")}
    </JanelaMaquete>
  );
}
