// app/maquete/index.tsx
//
// Entrada da MAQUETE "WrapSheet Produção" (só web): explica o que isto é, dá
// as duas portas (produtora / técnico) e separa o que vem primeiro (Fase 1)
// do que fica para depois (Fase 2). Tudo em memória — nada é gravado.
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Text, View } from "react-native";

import { reporMaquete } from "../../src/maquete/estado";
import {
  Botao,
  Cabecalho,
  Cartao,
  ir,
  PaginaMaquete,
  RotuloSecao,
  TagFase2,
  useToast,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";
import { useIsWide } from "../../src/ui/useBreakpoint";

type NomeIcone = React.ComponentProps<typeof Ionicons>["name"];

const PASSOS: { icone: NomeIcone; titulo: string; texto: string }[] = [
  {
    icone: "business-outline",
    titulo: "A produtora cria a produção",
    texto: "Nome do filme ou do anúncio, produtora, NIF, datas e os departamentos (Imagem, Arte, Som…) com os lugares de cada um.",
  },
  {
    icone: "mail-outline",
    titulo: "Cada lugar tem um convite",
    texto: "Um código de 6 letras e um link. A produtora manda-o ao técnico por mensagem ou email, como quiser.",
  },
  {
    icone: "create-outline",
    titulo: "O técnico preenche a folha dele",
    texto: "Na WrapSheet, como sempre. Os dados da produção já vêm escritos e não se mudam. As horas, as ajudas e os valores são dele.",
  },
  {
    icone: "paper-plane-outline",
    titulo: "Envia à produção",
    texto: "Só quando ele carrega em \"Enviar\" é que a produtora vê a folha. Se mudar alguma coisa, envia outra vez e fica a versão nova.",
  },
  {
    icone: "document-text-outline",
    titulo: "A produtora junta tudo",
    texto: "Vê as folhas enviadas e tira a folha da frente: uma linha por técnico, totais por departamento.",
  },
];

const FASE1 = [
  "Criar a produção, os departamentos e os lugares",
  "Acrescentar lugares e departamentos também depois de criada, e tirar um lugar a mais",
  "Um convite por lugar (código de 6 letras e link)",
  "O técnico aceita, escolhe o perfil e recebe a folha já com os dados da produção",
  "Enviar à produção, e enviar outra vez depois de mudar (v1, v2…)",
  "A produtora vê o que foi enviado — nunca a folha a meio",
  "Estados de cada lugar: Convidado, Aceite, Enviada",
  "Folha da frente por departamento e da produção inteira, com PDF",
  "Escrever nomes e funções, e pôr os logótipos (produtora, agência e cliente), também depois de criada",
  "Procurar produções por filme, agência, cliente ou mês",
];

const FASE2 = [
  "Aprovação a dois: enviar é a aprovação do técnico, e a folha só fecha quando a produtora aprova também",
  "Devolver uma folha com uma nota, para o técnico corrigir",
  "Reabrir uma folha fechada: um dos dois pede, o outro aceita, e voltam a ser precisas as duas aprovações",
];

export default function MaqueteInicio() {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const toast = useToast();

  const porta = (icone: NomeIcone, titulo: string, texto: string, href: string) => (
    <Cartao onPress={() => ir(href)} style={{ flex: largo ? 1 : undefined, padding: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icone} size={26} color={COLORS.bg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text }}>{titulo}</Text>
          <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 4, lineHeight: 20 }}>{texto}</Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={COLORS.sub} />
      </View>
    </Cartao>
  );

  const item = (texto: string, i: number, icone: NomeIcone) => (
    <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 6 }}>
      <Ionicons name={icone} size={18} color={COLORS.text} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1, fontSize: 15, color: COLORS.text, lineHeight: 21 }}>{texto}</Text>
    </View>
  );

  return (
    <PaginaMaquete sobreposto={toast.elemento}>
      <Cabecalho
        titulo="WrapSheet Produção"
        subtitulo="Uma maquete para ver os ecrãs e dizer o que mudar, antes de se fazer a sério."
      />

      <Cartao style={{ gap: 8 }}>
        <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.text }}>O que é isto</Text>
        <Text style={{ fontSize: 15, color: COLORS.text, lineHeight: 22 }}>
          A ideia é a produtora deixar de receber folhas soltas por email. Cria a produção, convida cada técnico,
          e cada um envia a sua folha pela WrapSheet. Com as folhas todas, a folha da frente faz-se sozinha.
        </Text>
        <Text style={{ fontSize: 14, color: COLORS.sub, lineHeight: 20 }}>
          Tudo o que aqui está é inventado: nomes, produções, valores. Pode carregar em tudo à vontade — nada é
          gravado e, ao recarregar a página, volta tudo ao princípio.
        </Text>
      </Cartao>

      <RotuloSecao texto="Por onde quer começar" />
      <View style={{ flexDirection: largo ? "row" : "column", gap: 12 }}>
        {porta("business-outline", "Ver como produtora", "As produções, os convites, as folhas recebidas e a folha da frente.", "/maquete/producoes")}
        {porta("person-outline", "Ver como técnico", "Abrir um convite, preencher a folha e enviá-la à produção.", "/maquete/tecnico")}
      </View>

      <RotuloSecao texto="Como funciona" />
      <Cartao style={{ paddingVertical: 6 }}>
        {PASSOS.map((p, i) => (
          <View
            key={i}
            style={{
              flexDirection: "row",
              gap: 14,
              paddingVertical: 12,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: COLORS.border,
            }}
          >
            <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: COLORS.text }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>{p.titulo}</Text>
              <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 2, lineHeight: 20 }}>{p.texto}</Text>
            </View>
            <Ionicons name={p.icone} size={20} color={COLORS.sub} style={{ marginTop: 3 }} />
          </View>
        ))}
      </Cartao>

      <View style={{ flexDirection: largo ? "row" : "column", gap: 12, marginTop: 6 }}>
        <View style={{ flex: largo ? 1 : undefined }}>
          <RotuloSecao texto="Fase 1 — vem primeiro" />
          <Cartao>{FASE1.map((t, i) => item(t, i, "checkmark-circle-outline"))}</Cartao>
        </View>
        <View style={{ flex: largo ? 1 : undefined }}>
          <RotuloSecao texto="Fase 2 — fica para depois" direita={<TagFase2 />} />
          <Cartao>
            {FASE2.map((t, i) => item(t, i, "time-outline"))}
            <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 8, lineHeight: 19 }}>
              Já aparecem na maquete, para se ver como seriam, mas sempre com o selo "Fase 2".
            </Text>
          </Cartao>
        </View>
      </View>

      <RotuloSecao texto="Bom saber" />
      <Cartao style={{ gap: 2 }}>
        {item("Quem vê o quê: os técnicos nunca veem as folhas uns dos outros. A produtora só vê o que cada um enviou, e nunca muda os valores de ninguém.", 0, "eye-outline")}
        {item("O NIF e o IBAN do técnico só chegam à produtora quando ele envia a folha — e o ecrã de envio diz isso com todas as letras.", 1, "shield-checkmark-outline")}
        {item("A área da produtora é só no computador (no site). A app do iPhone e do Android não a mostra.", 2, "desktop-outline")}
      </Cartao>

      <View style={{ marginTop: 24, alignItems: "center", gap: 8 }}>
        <Botao
          titulo="Recomeçar a maquete"
          tipo="contorno"
          icone="refresh"
          pequeno
          onPress={() => {
            reporMaquete();
            toast.mostrar("Maquete reposta: dados de exemplo do início");
          }}
        />
        <Text style={{ fontSize: 12, color: COLORS.sub, textAlign: "center" }}>
          Desfaz o que foi carregado (envios, aprovações, produções novas).
        </Text>
      </View>
    </PaginaMaquete>
  );
}
