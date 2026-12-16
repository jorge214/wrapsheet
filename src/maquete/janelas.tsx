// src/maquete/janelas.tsx
//
// As janelas do ecrã da produção (lado da produtora, MAQUETE):
//   - "Lembrar quem falta": a mensagem pronta, para copiar ou abrir no WhatsApp;
//   - "Trocar pessoa" / "Cancelar convite": anula o código antigo e mostra o novo;
//   - "Editar" um lugar (nome e função, com o mesmo convite) e a produção
//     (agência, cliente/produto e logótipos);
//   - "Acrescentar" lugares ou um departamento, e "Tirar lugar" a mais.
// E, dos dois lados, "Pedir para reabrir" uma folha já aprovada.
// Montam-se só quando abertas (o estado nasce limpo de cada vez).
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import {
  departamentoComNome,
  DEPARTAMENTOS_SUGERIDOS,
  funcaoDoLugar,
  nomeDoLugar,
  type Departamento,
  type Lado,
  type Logos,
  type Lugar,
  type Producao,
} from "./dados";
import { acrescentarLugares, cancelarConvite, editarLugar, editarProducao, pedirReabrir, tirarLugar, trocarPessoa, type Quem } from "./estado";
import { linkWhatsApp, lugaresEmFalta, mensagemLembrete } from "./lembrete";
import { EscolherLogos } from "./logos";
import { Botao, BotaoJuntar, Contador, COR, copiarTexto, JanelaMaquete, linkConviteAbsoluto } from "./ui";

const semContorno = Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null;

/** Um campo de texto com rótulo, dentro de uma janela. */
function Campo({ rotulo, valor, mudar, exemplo, foco = false, confirmar }: { rotulo: string; valor: string; mudar: (v: string) => void; exemplo: string; foco?: boolean; confirmar?: () => void }) {
  const { COLORS } = useTheme();
  return (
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
}

// ─── Editar a produção e um lugar ─────────────────────────────────────────────

export function JanelaProducao({ p, onFechar }: { p: Producao; onFechar: () => void }) {
  const { COLORS } = useTheme();
  const [agencia, setAgencia] = useState(p.agencia ?? "");
  const [cliente, setCliente] = useState(p.cliente ?? "");
  const [logos, setLogos] = useState<Logos>(p.logos ?? {});
  const guardar = () => {
    editarProducao(p.id, { agencia, cliente, logos });
    onFechar();
  };
  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo="Logótipos, agência e cliente"
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Guardar" icone="checkmark" onPress={guardar} />
        </>
      }
    >
      <Campo rotulo="Agência (opcional)" valor={agencia} mudar={setAgencia} exemplo="ex.: Agência Bússola" />
      <Campo rotulo="Cliente / produto (opcional)" valor={cliente} mudar={setCliente} exemplo="ex.: Café Serra" />
      <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18 }}>Servem para procurar a produção na lista e vão na folha da frente.</Text>
      <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4, marginTop: 4 }}>Logótipos (opcional)</Text>
      <EscolherLogos logos={logos} mudar={setLogos} />
    </JanelaMaquete>
  );
}

export function JanelaLugar({ p, lugar, indice, onFechar }: { p: Producao; lugar: Lugar; indice: number; onFechar: () => void }) {
  const { COLORS } = useTheme();
  const [nome, setNome] = useState(lugar.nome ?? "");
  const [funcao, setFuncao] = useState(lugar.funcao ?? "");
  const guardar = () => {
    editarLugar(p.id, lugar.id, { nome, funcao });
    onFechar();
  };
  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo={`Lugar ${indice + 1}: nome e função`}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Guardar" icone="checkmark" onPress={guardar} />
        </>
      }
    >
      <Campo rotulo="Nome (opcional)" valor={nome} mudar={setNome} exemplo="ex.: Rui Melo" foco confirmar={guardar} />
      <Campo rotulo="Função (opcional)" valor={funcao} mudar={setFuncao} exemplo="ex.: Operador de Câmara" confirmar={guardar} />
      <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18 }}>
        O convite ({lugar.codigo}) continua o mesmo. Se o lugar passou para outra pessoa, use "Trocar pessoa", que anula o
        convite antigo. Quando a folha chegar, valem o nome e a função que o técnico lá tiver.
      </Text>
    </JanelaMaquete>
  );
}

// ─── Acrescentar lugares ou um departamento ───────────────────────────────────

/** Com `dep`, junta lugares a esse departamento; sem ele, cria um novo. */
export function JanelaAcrescentar({ p, dep, onFechar }: { p: Producao; dep?: Departamento; onFechar: () => void }) {
  const { COLORS } = useTheme();
  const [nomeDep, setNomeDep] = useState("");
  const [quem, setQuem] = useState<Quem[]>([{}]);
  const [feito, setFeito] = useState<{ departamento: Departamento; lugares: Lugar[] } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const repetido = !dep && !feito && !!nomeDep.trim() ? departamentoComNome(p, nomeDep) : undefined;
  const pronto = !!dep || (!!nomeDep.trim() && !repetido);
  const n = quem.length;

  // Os que saem ao baixar o número são os últimos; o que se escreveu nos outros fica
  const mudarN = (novo: number) => setQuem((q) => Array.from({ length: novo }, (_, i) => q[i] ?? {}));
  const escrever = (i: number, campo: keyof Quem, v: string) => setQuem((q) => q.map((x, j) => (j === i ? { ...x, [campo]: v } : x)));
  const confirmar = () => {
    if (!pronto) return;
    const r = acrescentarLugares(p.id, dep ? { depId: dep.id } : { nomeDep }, quem);
    if (r) setFeito(r);
    else onFechar();
  };

  if (feito) {
    const indiceDe = (l: Lugar) => feito.departamento.lugares.indexOf(l);
    const varios = feito.lugares.length > 1;
    const copiar = async (ls: Lugar[]) => {
      const texto = ls.length === 1
        ? linkConviteAbsoluto(ls[0].codigo)
        : ls.map((l) => `${feito.departamento.nome}, ${nomeDoLugar(l, indiceDe(l))}:\n${linkConviteAbsoluto(l.codigo)}`).join("\n\n");
      const ok = await copiarTexto(texto);
      setAviso(
        ok
          ? ls.length === 1 ? `Link de ${nomeDoLugar(ls[0], indiceDe(ls[0]))} copiado.` : "Links copiados."
          : "Não deu para copiar. Use os códigos que estão aqui em cima."
      );
    };
    return (
      <JanelaMaquete
        visivel
        onFechar={onFechar}
        titulo={dep ? (varios ? "Lugares acrescentados" : "Lugar acrescentado") : "Departamento acrescentado"}
        botoes={
          <>
            <Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />
            <Botao titulo={varios ? "Copiar os links todos" : "Copiar link"} icone="link-outline" onPress={() => copiar(feito.lugares)} />
          </>
        }
      >
        <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
          {varios
            ? `${feito.departamento.nome} tem mais ${feito.lugares.length} lugares, cada um com o seu convite. Mande a cada técnico o link dele.`
            : `${feito.departamento.nome} tem mais um lugar, com este convite. Mande o link ao técnico.`}
        </Text>
        {feito.lugares.map((l) => (
          <View key={l.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap", backgroundColor: COLORS.bg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
            <View style={{ flexGrow: 1, flexBasis: 130, minWidth: 0 }}>
              <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }} numberOfLines={1}>{nomeDoLugar(l, indiceDe(l))}</Text>
              {!!l.funcao && <Text style={{ color: COLORS.sub, fontSize: 13 }} numberOfLines={1}>{l.funcao}</Text>}
            </View>
            <Text selectable style={{ color: COLORS.text, fontSize: 18, fontWeight: "900", letterSpacing: 2 }}>{l.codigo}</Text>
            {varios && <Botao titulo="Copiar link" tipo="contorno" pequeno onPress={() => copiar([l])} />}
          </View>
        ))}
        {!!aviso && <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "800" }}>{aviso}</Text>}
      </JanelaMaquete>
    );
  }

  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo={dep ? `Acrescentar lugares: ${dep.nome}` : "Acrescentar departamento"}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo={!dep ? "Acrescentar departamento" : n === 1 ? "Acrescentar 1 lugar" : `Acrescentar ${n} lugares`} icone="add" desativado={!pronto} onPress={confirmar} />
        </>
      }
    >
      {!dep && (
        <>
          <Campo rotulo="Nome do departamento" valor={nomeDep} mudar={setNomeDep} exemplo="ex.: Iluminação" foco />
          {repetido && (
            <Text style={{ color: COR.ambar, fontSize: 14, fontWeight: "800" }}>
              O departamento {repetido.nome} já existe. Feche e use "Acrescentar lugares" nesse departamento.
            </Text>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {DEPARTAMENTOS_SUGERIDOS.filter((x) => !departamentoComNome(p, x) && x !== nomeDep).map((x) => (
              <BotaoJuntar key={x} texto={x} onPress={() => setNomeDep(x)} />
            ))}
          </View>
        </>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: dep ? 0 : 4 }}>
        <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800", flexShrink: 1 }}>Quantos lugares?</Text>
        <Contador valor={n} mudar={mudarN} />
      </View>
      {quem.map((q, i) => {
        const numero = (dep?.lugares.length ?? 0) + i + 1;
        return (
          <View key={i} style={{ gap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 }}>
            <Campo rotulo={`Lugar ${numero}: nome (opcional)`} valor={q.nome ?? ""} mudar={(v) => escrever(i, "nome", v)} exemplo="ex.: Rui Melo" />
            <Campo rotulo={`Lugar ${numero}: função (opcional)`} valor={q.funcao ?? ""} mudar={(v) => escrever(i, "funcao", v)} exemplo="ex.: Operador de Câmara" />
          </View>
        );
      })}
      <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18 }}>
        Cada lugar recebe um convite novo. Os convites e as folhas que já existem ficam como estão.
      </Text>
    </JanelaMaquete>
  );
}

export function JanelaTirarLugar({ p, dep, lugar, indice, onFechar, onTirado }: { p: Producao; dep: Departamento; lugar: Lugar; indice: number; onFechar: () => void; onTirado: () => void }) {
  const { COLORS } = useTheme();
  const tirar = () => {
    const ok = tirarLugar(p.id, lugar.id);
    onFechar();
    if (ok) onTirado();
  };
  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo="Tirar lugar"
      botoes={
        <>
          <Botao titulo="Voltar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Tirar lugar" icone="trash-outline" onPress={tirar} />
        </>
      }
    >
      <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
        O lugar de {nomeDoLugar(lugar, indice)} sai da produção e o convite {lugar.codigo} deixa de funcionar. Ainda ninguém
        o aceitou, por isso não se perde nenhuma folha.
      </Text>
      {dep.lugares.length === 1 && (
        <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22, fontWeight: "800" }}>
          É o único lugar de {dep.nome}: o departamento sai também.
        </Text>
      )}
    </JanelaMaquete>
  );
}

// ─── Pedir para reabrir (os dois lados) ───────────────────────────────────────

export function JanelaReabrir({ prodId, lugarId, de, onFechar, onPedido }: { prodId: string; lugarId: string; de: Lado; onFechar: () => void; onPedido: () => void }) {
  const { COLORS } = useTheme();
  const [motivo, setMotivo] = useState("");
  const tecnico = de === "tecnico";
  const pedir = () => {
    if (!motivo.trim()) return;
    pedirReabrir(prodId, lugarId, de, motivo);
    onFechar();
    onPedido();
  };
  return (
    <JanelaMaquete
      visivel
      onFechar={onFechar}
      titulo="Pedir para reabrir"
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Enviar pedido" icone="lock-open-outline" desativado={!motivo.trim()} onPress={pedir} />
        </>
      }
    >
      <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
        {tecnico
          ? "A folha está aprovada pelos dois. Se a produtora aceitar reabri-la, podes corrigi-la, e voltam a ser precisas as duas aprovações."
          : "A folha está aprovada pelos dois. Se o técnico aceitar reabri-la, pode corrigi-la, e voltam a ser precisas as duas aprovações."}
      </Text>
      <Campo rotulo="Motivo" valor={motivo} mudar={setMotivo} exemplo="ex.: Falta a viatura de dia 25." foco confirmar={pedir} />
    </JanelaMaquete>
  );
}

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
                    : `A folha que ${quem} já enviou fica na produção, com o valor dela.${
                        lugar.estado === "enviada" && !lugar.tecnicoAprovou
                          ? " Mas foi reaberta e o técnico ainda não a voltou a aprovar: sem o convite, já não a pode fechar."
                          : lugar.pedidoReabrir
                            ? " O pedido para a reabrir cai, e a folha fica fechada como está."
                            : ""
                      }`
                } O convite novo fica num lugar novo, logo a seguir.`
              : `${quem} já tinha aceitado: deixa de poder enviar a folha para esta produção.`}
          </Text>
        </View>
      )}
      {trocar && <Campo rotulo="Nome de quem entra (opcional)" valor={nome} mudar={setNome} exemplo="ex.: Rui Melo" foco confirmar={confirmar} />}
      {trocar && <Campo rotulo="Função (opcional)" valor={funcao} mudar={setFuncao} exemplo="ex.: Operador de Câmara" confirmar={confirmar} />}
    </JanelaMaquete>
  );
}
