// app/maquete/index.tsx
//
// A capa da maquete da WrapSheet Produção: diz o que isto é, abre as duas portas
// (produtora e técnico) e explica o percurso. Os ecrãs a seguir são os da app a
// sério, com dados inventados (src/maquete).
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Text, View } from "react-native";

import { CODIGO_DEMO, FOLHA_DEMO_FATURAR } from "../../src/maquete/exemplos";
import { reporMaquete } from "../../src/maquete/memoria";
import { useProducao } from "../../src/producao/contexto";
import { Botao, Cabecalho, Cartao, Fila, ir, LinkTexto, Pagina, RotuloSecao, useToast, type NomeIcone } from "../../src/producao/ui/pecas";
import { useTheme } from "../../src/theme/ThemeProvider";
import { useIsWide } from "../../src/ui/useBreakpoint";

const PASSOS: { titulo: string; texto: string }[] = [
  { titulo: "A produtora cria a produção", texto: "Dados, departamentos e lugares, com orçamento por departamento se quiser. Diz também as horas combinadas: quando começam a HE A e a HE B e qual é o descanso mínimo. Quem já trabalhou com ela aparece como sugestão." },
  { titulo: "Cada lugar tem um convite", texto: "Um código de 6 letras e um link, para mandar pelo WhatsApp. Dá para trocar a pessoa ou cancelar: o código antigo deixa de funcionar." },
  { titulo: "O técnico preenche a folha dele", texto: "Na WrapSheet, como sempre. Os dados da produção e as horas combinadas já vêm postos. O salário, as ajudas e as taxas são dele." },
  { titulo: "Junta as despesas, com o documento", texto: "As que fatura ele entram no recibo. As que têm fatura em nome da produtora são devolvidas à parte." },
  { titulo: "Envia à produção", texto: "Só nessa altura é que a produtora vê a folha e os dados para faturar. Se mudar alguma coisa, envia outra vez e fica a versão nova." },
  { titulo: "A produtora aprova ou devolve", texto: "Aprovada, a folha fica fechada e só a produtora a reabre. Devolvida, leva uma nota e sai dos totais até o técnico a corrigir. O técnico recebe um email de cada vez." },
  { titulo: "O técnico fatura", texto: "A app dá-lhe os valores exatos e a descrição para copiar para o recibo verde. Depois junta o PDF, e a app diz se o recibo bate certo com a folha." },
  { titulo: "A produtora paga e fecha as contas", texto: "Marca a folha como paga. A folha da frente faz-se sozinha, com o custo da equipa, o orçado e o real. Para o contabilista há PDF e Excel." },
];

const BOM_SABER: { icone: NomeIcone; texto: string }[] = [
  { icone: "eye-outline", texto: "Um técnico nunca vê as folhas dos outros. A produtora só vê o que cada um enviou, e nunca muda os valores de ninguém." },
  { icone: "shield-checkmark-outline", texto: "O NIF, a morada e o IBAN do técnico só chegam à produtora dentro de uma folha enviada. Apagam-se 12 meses depois de a produção fechar." },
  { icone: "pricetag-outline", texto: "A WrapSheet não recomenda nem divulga preços. Nenhum ecrã sugere valores em euros." },
  { icone: "calculator-outline", texto: "As regras do IVA, da retenção e das despesas ainda vão ser revistas por um contabilista." },
  { icone: "desktop-outline", texto: "A área da produtora é só no site. O técnico usa a app de sempre." },
];

export default function MaqueteInicio() {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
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

  return (
    <Pagina sobreposto={toast.elemento}>
      <Cabecalho titulo="WrapSheet Produção" subtitulo="Os ecrãs da produtora e do técnico, com dados inventados. Para experimentar antes de usar a sério." />

      <Cartao style={{ gap: 8 }}>
        <Text style={{ fontSize: 15, color: COLORS.text, lineHeight: 22 }}>
          A produtora deixa de receber folhas soltas por email. Cria a produção, convida cada técnico, e cada um envia a sua folha pela
          WrapSheet. Com as folhas aprovadas, a folha da frente faz-se sozinha.
        </Text>
        <Text style={{ fontSize: 14, color: COLORS.sub, lineHeight: 20 }}>
          Os nomes, as produções e os valores são inventados. Carrega em tudo à vontade: nada é gravado nem sai daqui, e ao recarregar a
          página volta tudo ao princípio.
        </Text>
      </Cartao>

      <RotuloSecao texto="Por onde queres começar" />
      <Fila gap={12}>
        {porta("business-outline", "Ver como produtora", "As produções, os convites, as folhas recebidas e a folha da frente.", rotas.producoes)}
        {porta("person-outline", "Ver como técnico", "Aceitar um convite, enviar a folha e faturar.", "/maquete/tecnico")}
      </Fila>

      <RotuloSecao texto="Ir direto a" />
      <Cartao style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 22, rowGap: 12 }}>
        <LinkTexto texto="Uma produção a meio" onPress={() => ir(rotas.producao("doce-lua"))} />
        <LinkTexto texto="Folha da frente" onPress={() => ir(rotas.frente("doce-lua"))} />
        <LinkTexto texto="Uma folha por aprovar" onPress={() => ir(rotas.folha("doce-lua", "dl-img-2"))} />
        <LinkTexto texto="Um recibo que não bate certo" onPress={() => ir(rotas.folha("banco-horizonte", "bh-img-3"))} />
        <LinkTexto texto="Abrir um convite" onPress={() => ir(rotas.convite(CODIGO_DEMO))} />
        <LinkTexto texto="Pronto a faturar" onPress={() => ir(rotas.faturar(FOLHA_DEMO_FATURAR))} />
      </Cartao>

      <RotuloSecao texto="Como funciona" />
      <Cartao style={{ paddingVertical: 6 }}>
        {PASSOS.map((p, i) => (
          <View key={p.titulo} style={{ flexDirection: "row", gap: 14, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: COLORS.border }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: COLORS.text }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>{p.titulo}</Text>
              <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 2, lineHeight: 20 }}>{p.texto}</Text>
            </View>
          </View>
        ))}
      </Cartao>

      <RotuloSecao texto="Bom saber" />
      <Cartao style={{ gap: 12 }}>
        {BOM_SABER.map((x) => (
          <View key={x.icone} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
            <Ionicons name={x.icone} size={18} color={COLORS.text} style={{ marginTop: 1 }} />
            <Text style={{ flex: 1, fontSize: 15, color: COLORS.text, lineHeight: 21 }}>{x.texto}</Text>
          </View>
        ))}
      </Cartao>

      <View style={{ marginTop: 24, alignItems: "center", gap: 8 }}>
        <Botao
          titulo="Recomeçar a maquete"
          tipo="contorno"
          icone="refresh"
          pequeno
          onPress={() => {
            reporMaquete();
            toast.mostrar("Maquete reposta");
          }}
        />
        <Text style={{ fontSize: 13, color: COLORS.sub, textAlign: "center" }}>Desfaz o que carregaste: envios, aprovações, produções novas.</Text>
      </View>
    </Pagina>
  );
}
