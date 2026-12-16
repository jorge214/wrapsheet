// app/maquete/tecnico.tsx — /maquete/tecnico[?c=K7Q2MA]
//
// O lado do TÉCNICO, num ecrã só, por passos:
//   1) "Juntar-me a uma produção": escrever o código de 6 letras;
//   2) confirmar a produção e escolher o perfil para onde vai a folha;
//   3) a folha (dados da produção TRANCADOS, os dias, o total) e "Enviar à
//      produção";
//   4) a confirmação do envio: o total, e o que a produtora vai ver — com o
//      NIF e o IBAN ditos com todas as letras. Enviar é a aprovação do técnico:
//      a folha fecha quando a produtora aprovar também, e só reabre se o outro
//      lado aceitar.
// Depois de enviar: "Mudar uma hora" (demonstração) → "Alterações por
// enviar" → "Enviar outra vez (v2)".
//
// Os envios vão para o estado em memória da maquete (estado.ts), por isso o
// lado da produtora vê-os logo. O "onde vou no fluxo" do técnico fica numa
// variável do módulo, para sobreviver a uma ida ao lado da produtora e voltar
// (recarregar a página apaga tudo, como no resto da maquete).
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";

import { calcProject } from "../../src/calc/project";
import { fmtNum } from "../../src/export/buildPdfHtml";
import {
  codigoAnulado,
  demoMudarUmaHora,
  encontrarLugar,
  encontrarPorCodigo,
  encontrarProducao,
  fmtDataHora,
  fmtDiaMes,
  fmtPeriodo,
  folhaDemoTecnico,
  funcaoDoLugar,
  normalizarCodigo,
  PERFIS_DEMO,
  todosLugares,
  ultimoEnvio,
  type FolhaMaquete,
  type LugarEncontrado,
  type PerfilDemo,
  type Producao,
} from "../../src/maquete/dados";
import { aceitarConvite, aprovarTecnico, enviarFolha, fecharPedido, reabrir, recusarPedido, useProducoes } from "../../src/maquete/estado";
import { JanelaReabrir } from "../../src/maquete/janelas";
import {
  Aprovacoes,
  Botao,
  Cartao,
  COR,
  dinheiro,
  EstadoChip,
  Etiqueta,
  EtiquetaPorEnviar,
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
import { useIsWide } from "../../src/ui/useBreakpoint";

type NomeIcone = React.ComponentProps<typeof Ionicons>["name"];

// ─── Sessão do técnico (em memória, ao nível do módulo) ───────────────────────

type Sessao = {
  /** O que está escrito no campo do código (já normalizado) */
  codigo: string;
  passo: 1 | 2 | 3;
  prodId?: string;
  lugarId?: string;
  perfilId: string;
  /** A folha do técnico, como está agora (a cópia de trabalho) */
  folha?: FolhaMaquete;
};

const sessaoNova = (codigo = "", perfilId = PERFIS_DEMO[0].id): Sessao => ({ codigo, passo: 1, perfilId });

let sessaoGuardada: Sessao = sessaoNova();
/** Códigos que ESTE técnico já aceitou (para voltar a entrar com eles). É o
 *  código e não o lugar: se a produtora trocar a pessoa, o lugar já não é meu. */
const meusCodigos = new Set<string>();

// ─── Utilitários ──────────────────────────────────────────────────────────────

const DIAS_SEMANA = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];

function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

function diaCurto(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${fmtDiaMes(iso)}`;
}

const horas = (h: number) => `${fmtNum(h, Math.abs(h % 1) > 0.001 ? 1 : 0)} h`;

const copia = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** A folha da demonstração, com as datas encaixadas no início da produção
 *  (a Doce Lua começa a 23 nov.; as outras produções têm outras datas). */
function folhaParaProducao(prod: Producao, depNome: string, perfil: PerfilDemo): FolhaMaquete {
  const base = folhaDemoTecnico(prod, depNome, perfil);
  const duracao = Math.max(1, Math.round((Date.parse(prod.fim) - Date.parse(prod.inicio)) / 86400000) + 1);
  const dias = base.dias.slice(0, Math.min(base.dias.length, duracao)).map((d, i) => ({ ...d, data: somarDias(prod.inicio, i) }));
  return { ...base, dias };
}

/** O que mudou da versão enviada para a de agora, em palavras simples. */
function resumoMudancas(antes: FolhaMaquete, agora: FolhaMaquete): string {
  const frases: string[] = [];
  for (const d of agora.dias) {
    const a = antes.dias.find((x) => x.data === d.data);
    const n = Number(d.data.slice(8, 10));
    if (!a) {
      frases.push(`Dia ${n}: dia novo.`);
      continue;
    }
    if (a.inicio !== d.inicio) frases.push(`Dia ${n}: a entrada passou das ${a.inicio} para as ${d.inicio}.`);
    if (a.fim !== d.fim) frases.push(`Dia ${n}: a saída passou das ${a.fim} para as ${d.fim}.`);
    if (Number(a.ajRefeicao) !== Number(d.ajRefeicao)) frases.push(`Dia ${n}: a refeição passou a ${dinheiro(Number(d.ajRefeicao))}.`);
  }
  for (const a of antes.dias) if (!agora.dias.some((x) => x.data === a.data)) frases.push(`Dia ${Number(a.data.slice(8, 10))}: tirado da folha.`);
  return frases.join(" ") || (JSON.stringify(antes) !== JSON.stringify(agora) ? "Mudanças na folha." : "");
}

// ─── Ecrã ─────────────────────────────────────────────────────────────────────

export default function MaqueteTecnico() {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const toast = useToast(2600);
  const producoes = useProducoes();

  const params = useLocalSearchParams<{ c?: string }>();
  const codigoDoLink = normalizarCodigo(String(params.c ?? "")).slice(0, 6);

  const [sessao, setSessao] = useState<Sessao>(() => {
    if (codigoDoLink && codigoDoLink !== sessaoGuardada.codigo) sessaoGuardada = sessaoNova(codigoDoLink, sessaoGuardada.perfilId);
    return sessaoGuardada;
  });
  const mudar = useCallback((f: (s: Sessao) => Sessao) => {
    setSessao((antes) => {
      const depois = f(antes);
      sessaoGuardada = depois;
      return depois;
    });
  }, []);

  // Um link novo (?c=…) com outro código recomeça no passo 1, com o código escrito
  useEffect(() => {
    if (!codigoDoLink) return;
    mudar((s) => (s.codigo === codigoDoLink ? s : sessaoNova(codigoDoLink, s.perfilId)));
  }, [codigoDoLink, mudar]);

  const [confirmar, setConfirmar] = useState(false);
  const [pedindo, setPedindo] = useState(false);

  // O lugar escolhido (passos 2 e 3), lido do estado da maquete
  const escolhido: LugarEncontrado | undefined = encontrarLugar(encontrarProducao(producoes, sessao.prodId), sessao.lugarId);

  // "Recomeçar a maquete" apagou o convite aceite, ou a produtora cancelou-o
  // (o lugar tem outro código, ou o convite está fechado): volta ao passo 1
  const conviteMorto = !escolhido || escolhido.lugar.codigo !== sessao.codigo || !!escolhido.lugar.conviteFechado;
  useEffect(() => {
    if (sessao.passo === 1) return;
    if (conviteMorto || (sessao.passo === 3 && escolhido?.lugar.estado === "convidado")) {
      setConfirmar(false);
      setPedindo(false);
      mudar((s) => ({ ...sessaoNova(s.codigo, s.perfilId) }));
    }
  }, [conviteMorto, escolhido, sessao.passo, mudar]);

  // ── Passo 1: o código ──
  const achado = sessao.codigo.length === 6 ? encontrarPorCodigo(producoes, sessao.codigo) : undefined;
  // Um convite aceite (por mim ou por outro) já não está livre: cada convite
  // serve a uma pessoa só — igual ao que a produtora e a página do convite mostram.
  // (Se "Recomeçar a maquete" o pôs outra vez como convidado, deixa de ser meu.)
  const eMeu = !!achado && meusCodigos.has(achado.lugar.codigo) && achado.lugar.estado !== "convidado";
  const livre = !!achado && achado.lugar.estado === "convidado";
  // O atalho "para experimentar" segue o lugar da Ana, mesmo depois de a
  // produtora lhe trocar o convite (o código de origem deixa de funcionar). Se o
  // lugar foi tirado, serve outro ainda por aceitar; sem nenhum, não há atalho.
  const lugares = producoes.flatMap((p) => todosLugares(p).map((x) => ({ ...x, producao: p })));
  const demo =
    lugares.find(({ lugar: l }) => l.id.startsWith("dl-img-1") && !l.conviteFechado) ??
    lugares.find(({ lugar: l }) => l.estado === "convidado");
  const codigoOk = eMeu || livre;

  const continuarComCodigo = () => {
    if (!achado || !codigoOk) return;
    const { producao, departamento, lugar } = achado;
    if (eMeu) {
      // Já aceitei este lugar: volto à minha folha (a última versão enviada,
      // a cópia de trabalho se ainda não enviei, ou uma folha nova)
      const ult = ultimoEnvio(lugar);
      mudar((s) => ({
        ...s,
        passo: 3,
        prodId: producao.id,
        lugarId: lugar.id,
        folha: ult
          ? copia(ult.folha)
          : s.lugarId === lugar.id && s.folha
            ? s.folha
            : folhaParaProducao(producao, departamento.nome, PERFIS_DEMO.find((p) => p.id === s.perfilId) ?? PERFIS_DEMO[0]),
      }));
    } else {
      mudar((s) => ({ ...s, passo: 2, prodId: producao.id, lugarId: lugar.id, folha: undefined }));
    }
  };

  // ── Passo 2: aceitar ──
  const perfil = PERFIS_DEMO.find((p) => p.id === sessao.perfilId) ?? PERFIS_DEMO[0];
  const aceitar = () => {
    if (!escolhido) return;
    const { producao, departamento, lugar } = escolhido;
    aceitarConvite(producao.id, lugar.id);
    meusCodigos.add(lugar.codigo);
    mudar((s) => ({ ...s, passo: 3, folha: folhaParaProducao(producao, departamento.nome, perfil) }));
    toast.mostrar("Convite aceite: a folha já está na tua lista");
  };

  // ── Passo 3: a folha ──
  const folha = sessao.folha;
  const pc = useMemo(() => (folha ? calcProject(folha) : null), [folha]);
  const lugar = escolhido?.lugar;
  const ult = lugar ? ultimoEnvio(lugar) : undefined;
  const porEnviar = !!(ult && folha && JSON.stringify(ult.folha) !== JSON.stringify(folha));
  const fechada = lugar?.estado === "aprovada";
  const devolvida = lugar?.estado === "devolvida";
  const pedido = lugar?.pedidoReabrir;
  /** Enviada mas sem a minha aprovação: foi reaberta */
  const reaberta = lugar?.estado === "enviada" && !lugar.tecnicoAprovou;
  const proximaVersao = (lugar?.envios.length ?? 0) + 1;
  const ultimoDia = folha?.dias[folha.dias.length - 1];
  const podeMudarHora = !!ultimoDia && Number(ultimoDia.fim.slice(0, 2)) < 23;

  const mudarUmaHora = () => {
    if (!folha) return;
    const r = demoMudarUmaHora(folha);
    mudar((s) => ({ ...s, folha: r.folha }));
    if (r.resumo) toast.mostrar(r.resumo);
  };

  const enviar = () => {
    if (!escolhido || !folha) return;
    const resumo = ult ? resumoMudancas(ult.folha, folha) : undefined;
    const envio = enviarFolha(escolhido.producao.id, escolhido.lugar.id, folha, resumo);
    meusCodigos.add(escolhido.lugar.codigo);
    setConfirmar(false);
    if (envio) toast.mostrar(`Aprovada por ti e enviada · v${envio.versao}`);
  };

  const aprovarComoEsta = () => {
    if (!escolhido) return;
    const l = aprovarTecnico(escolhido.producao.id, escolhido.lugar.id);
    toast.mostrar(l?.estado === "aprovada" ? "Aprovada pelos dois: a folha está fechada" : "Aprovada por ti. Falta a produtora.");
  };

  const trocarDeConvite = () => mudar((s) => sessaoNova("", s.perfilId));

  // Enviada e sem alterações: os quatro passos feitos, nenhum a meio
  const passoAtivo = confirmar ? 4 : sessao.passo === 3 && !!ult && !porEnviar && !devolvida && !reaberta ? 5 : sessao.passo;

  // ─── Peças ──────────────────────────────────────────────────────────────────

  const Passos = (
    <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 18 }}>
      {["Código", "Confirmar", "Preencher", "Enviar"].map((t, i) => {
        const n = i + 1;
        const feito = n < passoAtivo;
        const ativo = n === passoAtivo;
        const cheio = feito || ativo;
        return (
          <React.Fragment key={t}>
            {i > 0 && <View style={{ flex: 1, height: 2, marginTop: 13, backgroundColor: n <= passoAtivo ? COLORS.text : COLORS.border }} />}
            <View style={{ alignItems: "center", width: largo ? 92 : 64 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1.5,
                  borderColor: cheio ? COLORS.text : COLORS.border,
                  backgroundColor: cheio ? COLORS.text : COLORS.card,
                }}
              >
                {feito && !ativo ? (
                  <Ionicons name="checkmark" size={16} color={COLORS.bg} />
                ) : (
                  <Text style={{ fontSize: 13, fontWeight: "900", color: cheio ? COLORS.bg : COLORS.sub }}>{n}</Text>
                )}
              </View>
              <Text style={{ fontSize: 12, fontWeight: ativo ? "900" : "700", color: ativo ? COLORS.text : COLORS.sub, marginTop: 4 }}>{t}</Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );

  const linha = (rotulo: string, valor: string, ultima = false) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9, borderBottomWidth: ultima ? 0 : 1, borderBottomColor: COLORS.border }}>
      <Text style={{ fontSize: 14, color: COLORS.sub }}>{rotulo}</Text>
      <Text style={{ fontSize: 14, fontWeight: "800", color: COLORS.text, flexShrink: 1, textAlign: "right" }}>{valor}</Text>
    </View>
  );

  // No telefone os campos compridos ocupam a linha toda (a meia largura cortavam-se)
  const campo = (rotulo: string, valor: string, trancado: boolean, icone?: NomeIcone, longo = false) => (
    <View key={rotulo} style={{ flexGrow: 1, flexBasis: largo ? (rotulo === "IBAN" ? 330 : 200) : longo ? "100%" : 140, gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.sub }}>{rotulo}</Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: COLORS.border,
          backgroundColor: trancado ? COLORS.bg : COLORS.card,
          paddingHorizontal: 12,
          paddingVertical: 10,
        }}
      >
        {trancado && <Ionicons name="lock-closed" size={14} color={COLORS.sub} />}
        {!trancado && icone && <Ionicons name={icone} size={14} color={COLORS.sub} />}
        <Text style={{ flex: 1, fontSize: 15, fontWeight: trancado ? "700" : "600", color: trancado ? COLORS.sub : COLORS.text }} numberOfLines={1}>
          {valor}
        </Text>
      </View>
    </View>
  );

  const aviso = (cor: string, fundo: string, icone: NomeIcone, titulo: string, texto: string, fase2 = false) => (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: fundo, borderColor: cor, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 }}>
      <Ionicons name={icone} size={22} color={cor} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ fontSize: 15, fontWeight: "900", color: cor }}>{titulo}</Text>
          {fase2 && <TagFase2 />}
        </View>
        <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>{texto}</Text>
      </View>
    </View>
  );

  // ─── Passo 1 ────────────────────────────────────────────────────────────────

  const passo1 = () => {
    let mensagem: { texto: string; erro: boolean } | null = null;
    if (sessao.codigo.length === 6) {
      if (codigoAnulado(producoes, sessao.codigo)) mensagem = { texto: "Este convite já não é válido: a produção cancelou-o. Pede-lhe um código novo.", erro: true };
      else if (!achado) mensagem = { texto: "Não encontrámos este código. Confirma as letras com quem to mandou.", erro: true };
      else if (!codigoOk) mensagem = { texto: "Este convite já foi usado por outra pessoa. Cada convite serve a uma pessoa só.", erro: true };
      else mensagem = { texto: `${achado.producao.nome} · ${achado.departamento.nome}`, erro: false };
    }
    return (
      <Cartao style={{ padding: 22 }}>
        <Text style={{ fontSize: 22, fontWeight: "900", color: COLORS.text }}>Código do convite</Text>
        <Text style={{ fontSize: 15, color: COLORS.sub, marginTop: 6, lineHeight: 21 }}>
          Escreve o código de 6 letras que a produção te mandou. Se abriste o link do convite, já vem escrito.
        </Text>
        <TextInput
          value={sessao.codigo}
          onChangeText={(t) => mudar((s) => ({ ...s, codigo: normalizarCodigo(t).slice(0, 6) }))}
          onSubmitEditing={continuarComCodigo}
          placeholder="K7Q2MA"
          placeholderTextColor={COLORS.border}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          accessibilityLabel="Código do convite"
          style={[
            {
              marginTop: 18,
              fontSize: 30,
              fontWeight: "900",
              letterSpacing: 8,
              textAlign: "center",
              color: COLORS.text,
              backgroundColor: COLORS.bg,
              borderWidth: 1.5,
              borderColor: mensagem?.erro ? COR.ambarBorda : COLORS.border,
              borderRadius: 14,
              paddingVertical: 14,
            },
            Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null,
          ]}
        />
        {mensagem && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
            <Ionicons name={mensagem.erro ? "alert-circle-outline" : "checkmark-circle"} size={18} color={mensagem.erro ? COR.ambar : COR.verde} />
            <Text style={{ flex: 1, fontSize: 14, fontWeight: "700", color: mensagem.erro ? COR.ambar : COR.verde }}>{mensagem.texto}</Text>
          </View>
        )}
        <View style={{ marginTop: 18 }}>
          <Botao titulo="Continuar" icone="arrow-forward" larguraToda desativado={!codigoOk} onPress={continuarComCodigo} />
        </View>
        {demo && (
          <View style={{ marginTop: 18, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 13, color: COLORS.sub }}>Para experimentar:</Text>
            <LinkTexto texto={`usar o código ${demo.lugar.codigo}`} onPress={() => mudar((s) => ({ ...s, codigo: demo.lugar.codigo }))} />
            <Text style={{ fontSize: 13, color: COLORS.sub }}>({demo.producao.nome}, {demo.departamento.nome})</Text>
          </View>
        )}
      </Cartao>
    );
  };

  // ─── Passo 2 ────────────────────────────────────────────────────────────────

  const passo2 = () => {
    if (!escolhido) return null;
    const { producao, departamento, lugar: l, indice } = escolhido;
    return (
      <>
        <Cartao style={{ padding: 22 }}>
          <Text style={{ fontSize: 13, fontWeight: "900", color: COLORS.sub, textTransform: "uppercase", letterSpacing: 0.4 }}>Confirma a produção</Text>
          <Text style={{ fontSize: 24, fontWeight: "900", color: COLORS.text, marginTop: 6 }}>{producao.nome}</Text>
          <View style={{ marginTop: 12 }}>
            {linha("Produtora", producao.produtora)}
            {linha("NIF da produtora", producao.nif)}
            {linha("Datas", fmtPeriodo(producao.inicio, producao.fim))}
            {linha("Departamento", departamento.nome)}
            {linha("Lugar", funcaoDoLugar(l) || `Lugar ${indice + 1}`, !l.nome)}
            {!!l.nome && linha("Indicado para", l.nome, true)}
          </View>
        </Cartao>

        <RotuloSecao texto="Para que perfil vai esta folha?" />
        <View style={{ gap: 10 }}>
          {PERFIS_DEMO.map((p) => {
            const sel = p.id === perfil.id;
            return (
              <Cartao
                key={p.id}
                onPress={() => mudar((s) => ({ ...s, perfilId: p.id }))}
                style={{ flexDirection: "row", alignItems: "center", gap: 14, borderWidth: sel ? 2 : 1, borderColor: sel ? COLORS.text : COLORS.border }}
              >
                <Ionicons name={sel ? "radio-button-on" : "radio-button-off"} size={22} color={sel ? COLORS.text : COLORS.sub} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.text }}>
                    {p.nome} — {p.funcao}
                  </Text>
                  <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 2 }}>
                    Salário dia {dinheiro(p.salarioDia)} · IRS {p.irs} % · IVA {p.iva} %
                  </Text>
                </View>
              </Cartao>
            );
          })}
        </View>
        <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 10, lineHeight: 19 }}>
          Cada perfil tem a sua tabela (salário, IRS, IVA). A folha nasce com os valores do perfil escolhido; o nome
          do filme, a produtora, o NIF e as datas vêm da produção.
        </Text>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
          <Botao titulo="Voltar" tipo="contorno" icone="chevron-back" onPress={() => mudar((s) => ({ ...s, passo: 1 }))} />
          <Botao titulo="Aceitar o convite" icone="checkmark" onPress={aceitar} />
        </View>
      </>
    );
  };

  // ─── Passo 3 ────────────────────────────────────────────────────────────────

  const tabelaDias = () => {
    if (!folha || !pc) return null;
    const antes = ult?.folha;
    const mudou = (data: string, chave: "inicio" | "fim") => {
      const a = antes?.dias.find((x) => x.data === data);
      const d = folha.dias.find((x) => x.data === data);
      return !!(a && d && a[chave] !== d[chave]);
    };
    const realce = (on: boolean) => (on ? { backgroundColor: COR.ambarFundo, borderRadius: 6, paddingHorizontal: 4 } : null);
    const cel = (texto: string, flex: number, alinhar: "left" | "right" = "left", forte = false, on = false) => (
      <View style={{ flex, alignItems: alinhar === "right" ? "flex-end" : "flex-start" }}>
        <Text style={[{ fontSize: 14, fontWeight: forte ? "800" : "500", color: COLORS.text }, realce(on)]}>{texto}</Text>
      </View>
    );

    if (largo) {
      const cab = (t: string, flex: number, alinhar: "left" | "right" = "left") => (
        <Text style={{ flex, fontSize: 11, fontWeight: "900", color: COLORS.sub, textTransform: "uppercase", letterSpacing: 0.3, textAlign: alinhar }}>{t}</Text>
      );
      return (
        <Cartao style={{ padding: 0, overflow: "hidden" }}>
          <View style={{ flexDirection: "row", paddingHorizontal: 16, paddingVertical: 10, backgroundColor: COLORS.bg, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
            {cab("Dia", 1.4)}
            {cab("Entrada", 1)}
            {cab("Saída", 1)}
            {cab("Horas", 0.9)}
            {cab("Extra", 0.9)}
            {cab("Refeição", 1, "right")}
            {cab("Viatura", 1, "right")}
            {cab("Total do dia", 1.3, "right")}
          </View>
          {folha.dias.map((d, i) => {
            const c = pc.calc[i];
            const extra = c.HEA_h + c.HEB_h + c.HR_h;
            return (
              <View key={d.data} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.border }}>
                {cel(diaCurto(d.data), 1.4, "left", true)}
                {cel(d.inicio, 1, "left", false, mudou(d.data, "inicio"))}
                {cel(d.fim, 1, "left", false, mudou(d.data, "fim"))}
                {cel(d.meioDia ? "½ dia" : horas(c.HT_min / 60), 0.9)}
                {cel(extra > 0 ? horas(extra) : "—", 0.9)}
                {cel(c.ajRef ? dinheiro(c.ajRef) : "—", 1, "right")}
                {cel(c.ajViat ? dinheiro(c.ajViat) : "—", 1, "right")}
                {cel(dinheiro(c.totalDia), 1.3, "right", true)}
              </View>
            );
          })}
        </Cartao>
      );
    }

    return (
      <Cartao style={{ paddingVertical: 4 }}>
        {folha.dias.map((d, i) => {
          const c = pc.calc[i];
          const extra = c.HEA_h + c.HEB_h + c.HR_h;
          const mudouAlgo = mudou(d.data, "inicio") || mudou(d.data, "fim");
          return (
            <View key={d.data} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>{diaCurto(d.data)}</Text>
                <Text style={[{ fontSize: 13, color: COLORS.sub, marginTop: 2, alignSelf: "flex-start" }, realce(mudouAlgo)]}>
                  {d.inicio} – {d.fim} · {d.meioDia ? "½ dia" : horas(c.HT_min / 60)}
                  {extra > 0 ? ` · ${horas(extra)} extra` : ""}
                  {c.ajRef ? " · refeição" : ""}
                </Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text }}>{dinheiro(c.totalDia)}</Text>
            </View>
          );
        })}
      </Cartao>
    );
  };

  const passo3 = () => {
    if (!escolhido || !folha || !pc || !lugar) return null;
    const { producao } = escolhido;
    const f = folha;
    const t = pc.totais;
    return (
      <>
        {/* Cabeçalho da folha */}
        <Cartao style={{ padding: 20 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <SeloPublicidade />
            <EstadoChip estado={lugar.estado} />
            {!!ult && <Etiqueta texto={`v${ult.versao}`} cor={COLORS.sub} />}
            {porEnviar && <EtiquetaPorEnviar />}
          </View>
          <Text style={{ fontSize: 24, fontWeight: "900", color: COLORS.text, marginTop: 10 }}>{producao.nome}</Text>
          <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 2 }}>
            Folha de {f.perfil.nome} · {f.perfil.funcao}
          </Text>
          {!!ult && (
            <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 6 }}>
              Última versão enviada: v{ult.versao}, {fmtDataHora(ult.enviadoEm)}
            </Text>
          )}
        </Cartao>

        <View style={{ height: 12 }} />
        {devolvida &&
          aviso(
            COR.ambar,
            COR.ambarFundo,
            "return-down-back",
            "A produção devolveu a folha",
            `${lugar.notaDevolucao ? `«${lugar.notaDevolucao}» ` : ""}Corrige o que for preciso e envia outra vez.`,
            true
          )}
        {/* Um pedido da produtora espera por mim: vai no topo, no lugar do aviso verde */}
        {fechada && pedido?.de === "produtora" && (
          <View style={{ marginBottom: 12 }}>
            {aviso(COR.ambar, COR.ambarFundo, "lock-open-outline", "A produtora pediu para reabrir", `«${pedido.motivo}» A folha está aprovada pelos dois. Se aceitares, podes corrigi-la, e voltam a ser precisas as duas aprovações.`, true)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Botao titulo="Aceitar e reabrir" icone="lock-open-outline" onPress={() => { reabrir(producao.id, lugar.id); toast.mostrar("Folha reaberta"); }} />
              <Botao titulo="Manter fechada" icone="lock-closed-outline" tipo="contorno" onPress={() => { recusarPedido(producao.id, lugar.id); toast.mostrar("A folha continua fechada"); }} />
            </View>
          </View>
        )}
        {fechada && pedido?.de !== "produtora" &&
          aviso(
            COR.verde,
            COR.verdeFundo,
            "checkmark-circle",
            "Folha aprovada pelos dois",
            pedido
              ? "Está fechada. Pediste para a reabrir e falta a produtora aceitar."
              : lugar.pedidoRecusado?.de === "tecnico"
                ? `A produtora não aceitou reabri-la (${fmtDataHora(lugar.pedidoRecusado.em)}). Continua fechada: ninguém a muda.`
                : "Está fechada: ninguém a muda.",
            true
          )}
        {reaberta &&
          aviso(
            COR.ambar,
            COR.ambarFundo,
            "lock-open-outline",
            "A folha foi reaberta",
            lugar.produtoraAprovou
              ? "A produtora já a aprovou como está. Falta a tua aprovação; se mudares alguma coisa e enviares, ela tem de aprovar outra vez."
              : "Corrige o que for preciso e envia outra vez, ou aprova-a como está. Voltam a ser precisas as duas aprovações.",
            true
          )}
        <Aprovacoes lugar={lugar} eu="tecnico" />

        <RotuloSecao texto="Dados da produção" direita={<Ionicons name="lock-closed" size={14} color={COLORS.sub} />} />
        <Cartao>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {campo("Filme / anúncio", f.projeto.filme ?? producao.nome, true, undefined, true)}
            {campo("Produtora", f.projeto.produtora ?? producao.produtora, true, undefined, true)}
            {campo("NIF da produtora", f.projeto.nifProdutora ?? producao.nif, true)}
            {campo("Datas", fmtPeriodo(producao.inicio, producao.fim), true, undefined, true)}
          </View>
          <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 12 }}>
            Vêm da produção e não se mudam (o cadeado). O resto da folha é teu.
          </Text>
        </Cartao>

        <RotuloSecao texto="Os teus dados" />
        <Cartao>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {campo("Nome", f.perfil.nome ?? "", false, "person-outline")}
            {campo("Função", f.perfil.funcao ?? "", false, "briefcase-outline", true)}
            {campo("Departamento", f.perfil.departamento ?? "", false, "people-outline")}
            {campo("Salário dia", dinheiro(Number(f.tabela.salarioDia)), false, "cash-outline")}
            {campo("NIF", f.perfil.nif ?? "", false, "card-outline")}
            {campo("IBAN", f.perfil.iban ?? "", false, "business-outline", true)}
          </View>
          <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 12 }}>
            {ult
              ? `Vêm do teu perfil. A produção recebeu-os com a v${ult.versao}.`
              : "Vêm do teu perfil. A produção só os vê quando enviares a folha."}
          </Text>
        </Cartao>

        <RotuloSecao texto="Dias" />
        {tabelaDias()}

        <Cartao style={{ marginTop: 12 }}>
          {linha("Valor bruto", dinheiro(t.ValorBruto))}
          {linha(`IRS (${fmtNum(Number(f.fiscal.IRS_percent), 0)} %)`, `− ${dinheiro(t.IRS_valor)}`)}
          {linha(`IVA (${fmtNum(Number(f.fiscal.IVA_percent), 0)} %)`, `+ ${dinheiro(t.IVA_valor)}`)}
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "900", color: COLORS.text }}>Valor final</Text>
            <Text style={{ fontSize: 24, fontWeight: "900", color: COLORS.text }}>{dinheiro(t.ValorFinal)}</Text>
          </View>
        </Cartao>

        {/* Ações */}
        {porEnviar && !!ult && (
          <View style={{ marginTop: 18, gap: 12 }}>
            <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
              {fechada
                ? `Tens alterações que não chegaste a enviar. A versão aprovada pelos dois é a v${ult.versao}, sem elas.`
                : reaberta
                  ? `Tens alterações por enviar. Para aprovares a v${ult.versao} como está, volta primeiro a ela.`
                  : `Tens alterações por enviar. A produção continua com a v${ult.versao}.`}
            </Text>
            <Botao titulo={`Voltar à v${ult.versao}`} icone="arrow-undo-outline" tipo="contorno" onPress={() => mudar((s) => ({ ...s, folha: copia(ult.folha) }))} />
          </View>
        )}
        {fechada && pedido?.de !== "produtora" && (
          <View style={{ marginTop: 18, gap: 12 }}>
            {pedido ? (
              <>
                <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
                  Pediste para reabrir: «{pedido.motivo}» Está à espera da produtora.
                </Text>
                <Botao titulo="Retirar o pedido" icone="arrow-undo-outline" tipo="contorno" onPress={() => { fecharPedido(producao.id, lugar.id); toast.mostrar("Pedido retirado"); }} />
              </>
            ) : (
              <>
                <Text style={{ fontSize: 14, color: COLORS.sub, lineHeight: 20 }}>
                  Viste um erro? Pede para reabrir. A produtora tem de aceitar.
                </Text>
                <Botao titulo="Pedir para reabrir" icone="lock-open-outline" tipo="contorno" fase2 onPress={() => setPedindo(true)} />
              </>
            )}
          </View>
        )}
        {!fechada && (
          <View style={{ marginTop: 18, gap: 12 }}>
            {!ult ? (
              <Botao titulo="Enviar à produção" icone="paper-plane-outline" larguraToda onPress={() => setConfirmar(true)} />
            ) : porEnviar || devolvida ? (
              <Botao titulo={`Enviar outra vez (v${proximaVersao})`} icone="paper-plane-outline" larguraToda onPress={() => setConfirmar(true)} />
            ) : reaberta ? (
              <Botao titulo="Aprovar como está" icone="checkmark" larguraToda fase2 onPress={aprovarComoEsta} />
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14 }}>
                <Ionicons name="checkmark-circle" size={22} color={COR.verde} />
                <Text style={{ flex: 1, fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
                  <Text style={{ fontWeight: "900" }}>Enviada · v{ult.versao}.</Text> A produção já tem esta versão, aprovada por ti. Se mudares
                  alguma coisa, aparece "Alterações por enviar" e podes enviar outra vez.
                </Text>
              </View>
            )}

            {!!ult && (
              <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, borderRadius: 14, padding: 14, gap: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: "900", color: COLORS.sub, textTransform: "uppercase", letterSpacing: 0.4 }}>
                  Experimenta
                </Text>
                <Text style={{ fontSize: 14, color: COLORS.text, lineHeight: 20 }}>
                  Na app, o técnico muda a folha como sempre. Aqui, para ver o que acontece, este botão põe a saída do último
                  dia uma hora mais tarde.
                </Text>
                <Botao titulo="Mudar uma hora" tipo="contorno" icone="time-outline" pequeno desativado={!podeMudarHora} onPress={mudarUmaHora} />
              </View>
            )}
          </View>
        )}

        <View style={{ marginTop: 22, gap: 12 }}>
          {!!ult && (
            <LinkTexto texto="Ver a folha como a produtora a vê" onPress={() => ir(`/maquete/folha?id=${producao.id}&lugar=${lugar.id}`)} />
          )}
          <LinkTexto texto="Trocar de convite" cor={COLORS.sub} onPress={trocarDeConvite} />
        </View>
      </>
    );
  };

  // ─── Janela de confirmação (passo 4) ────────────────────────────────────────

  const janela = () => {
    if (!escolhido || !folha || !pc) return null;
    const t = pc.totais;
    const p = folha.perfil;
    const resumo = ult ? resumoMudancas(ult.folha, folha) : "";
    const ponto = (icone: NomeIcone, texto: React.ReactNode) => (
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Ionicons name={icone} size={17} color={COLORS.text} style={{ marginTop: 1 }} />
        <Text style={{ flex: 1, fontSize: 14, color: COLORS.text, lineHeight: 20 }}>{texto}</Text>
      </View>
    );
    return (
      <JanelaMaquete
        visivel={confirmar}
        onFechar={() => setConfirmar(false)}
        titulo={ult ? `Enviar outra vez (v${proximaVersao})?` : "Enviar à produção?"}
        botoes={
          <>
            <Botao titulo="Cancelar" tipo="contorno" onPress={() => setConfirmar(false)} />
            <Botao titulo="Aprovar e enviar" icone="paper-plane-outline" onPress={enviar} />
          </>
        }
      >
        <View style={{ backgroundColor: COLORS.bg, borderRadius: 14, padding: 16, alignItems: "center" }}>
          <Text style={{ fontSize: 12, fontWeight: "900", color: COLORS.sub, textTransform: "uppercase", letterSpacing: 0.4 }}>Valor final a enviar</Text>
          <Text style={{ fontSize: 30, fontWeight: "900", color: COLORS.text, marginTop: 4 }}>{dinheiro(t.ValorFinal)}</Text>
          <Text style={{ fontSize: 13, color: COLORS.sub, marginTop: 4, textAlign: "center" }}>
            {dinheiro(t.ValorBruto)} − IRS {dinheiro(t.IRS_valor)} + IVA {dinheiro(t.IVA_valor)}
          </Text>
        </View>

        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: COR.verdeFundo, borderColor: COR.verde, borderWidth: 1, borderRadius: 12, padding: 12 }}>
          <Ionicons name="checkmark-circle" size={18} color={COR.verde} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, fontSize: 14, color: COR.verde, lineHeight: 20, fontWeight: "700" }}>
            Ao enviar, confirmas estas horas e valores: é a tua aprovação. A folha fecha quando a produtora aprovar também.
          </Text>
        </View>

        {!!ult && !!resumo && (
          <View style={{ backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "900", color: COR.ambar }}>O que mudou desde a v{ult.versao}</Text>
            <Text style={{ fontSize: 14, color: COLORS.text, marginTop: 4, lineHeight: 20 }}>{resumo}</Text>
          </View>
        )}

        <Text style={{ fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 4 }}>
          A {escolhido.producao.produtora} vai passar a ver:
        </Text>
        {ponto("calendar-outline", "Os dias, as horas, as ajudas e os valores desta folha")}
        {ponto("person-outline", `O teu nome, função, email e telefone (${p.nome}, ${p.funcao})`)}
        {ponto("card-outline", <>O teu NIF: <Text style={{ fontWeight: "900" }}>{p.nif}</Text></>)}
        {ponto("business-outline", <>O teu IBAN: <Text style={{ fontWeight: "900" }}>{p.iban}</Text></>)}

        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12, marginTop: 4 }}>
          <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.text} />
          <Text style={{ flex: 1, fontSize: 13, color: COLORS.text, lineHeight: 19 }}>
            {ult
              ? "A produtora passa a ver esta versão nova. A anterior fica guardada, para se saber o que mudou."
              : "O teu NIF e o teu IBAN só chegam à produtora agora, com este envio. Até aqui ela não viu nada da tua folha."}{" "}
            Enquanto a folha não fechar, podes mudá-la e enviar outra vez.
          </Text>
        </View>
      </JanelaMaquete>
    );
  };

  // ─── Página ─────────────────────────────────────────────────────────────────

  const titulo = sessao.passo === 3 ? "A minha folha" : "Juntar-me a uma produção";
  return (
    <PaginaMaquete
      maxWidth={820}
      sobreposto={
        <>
          {janela()}
          {pedindo && escolhido && (
            <JanelaReabrir prodId={escolhido.producao.id} lugarId={escolhido.lugar.id} de="tecnico" onFechar={() => setPedindo(false)} onPedido={() => toast.mostrar("Pedido enviado à produtora")} />
          )}
          {toast.elemento}
        </>
      }
    >
      <View style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <Ionicons name="phone-portrait-outline" size={16} color={COLORS.sub} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: COLORS.sub }}>O que o técnico vê na app WrapSheet (iPhone, Android ou computador)</Text>
        </View>
        <Text style={{ fontSize: 28, fontWeight: "900", color: COLORS.text }}>{titulo}</Text>
      </View>
      {Passos}
      {sessao.passo === 1 && passo1()}
      {sessao.passo === 2 && passo2()}
      {sessao.passo === 3 && passo3()}
    </PaginaMaquete>
  );
}
