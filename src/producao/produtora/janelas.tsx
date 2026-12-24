// src/producao/produtora/janelas.tsx
//
// As janelas da página de uma produção: o convite de um lugar (ver, trocar a
// pessoa, cancelar, mudar, tirar), lembrar quem falta, juntar lugares ou um
// departamento, editar, fechar e apagar. Cada uma monta-se só quando aberta.
//
// `recarregar` volta a ler a produção: a janela do convite mostra sempre o lugar
// como está agora, e é assim que o código novo aparece logo a seguir à troca.
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { codigoLegivel } from "../codigos";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { fmtData, hojeIso } from "../datas";
import { podeTirarLugar, temFolha } from "../estados";
import { abrirLink } from "../ficheiros";
import { contarEstados, encontrarLugar, funcaoDoLugar, nomeDoLugar, todosLugares } from "../frente";
import { lugaresEmFalta, linkWhatsApp, mensagemLembrete, mensagemPara, type LugarEmFalta } from "../lembrete";
import { chaveNome, DEPARTAMENTOS_SUGERIDOS, departamentoComNome, equipaHabitual } from "../procurar";
import { dataDeApagar, PRAZO_DADOS_MESES } from "../retencao";
import type { Departamento, Producao } from "../tipos";
import { Aviso, Botao, BotaoCopiar, BotaoJuntar, Campo, Contador, EstadoChip, Janela, LinkTexto, RotuloSecao } from "../ui/pecas";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { P, quantos } from "./comum";
import { CamposAcordo, CamposDados } from "./dados";
import { comLugares, comPessoa, errosDoDepartamento, formDe, lerDados, lugarVazio, oQueSeMudou, type LugarForm } from "./formulario";
import { EscolherLogos } from "./logos";
import { EquipaHabitual, ListaLugares } from "./lugares";
import { escreverEuros, lerEuros } from "./valores";

type Base = { p: Producao; onFechar: () => void; recarregar: () => Promise<void> };

/** Quem já trabalhou com esta produtora e ainda não está nesta produção. */
function useEquipa(p: Producao, postos: string[] = []) {
  const { repo } = useProducao();
  const pessoas = useLeitura(() => repo.equipa(), "equipa").dados ?? [];
  return equipaHabitual(pessoas, p, [...todosLugares(p).map(({ lugar, indice }) => nomeDoLugar(lugar, indice)), ...postos]);
}

const BotaoWhatsApp = ({ texto, titulo = "WhatsApp", pequeno, tipo = "contorno" }: { texto: string; titulo?: string; pequeno?: boolean; tipo?: "cheio" | "contorno" }) => (
  <Botao titulo={titulo} icone="logo-whatsapp" tipo={tipo} pequeno={pequeno} onPress={() => abrirLink(linkWhatsApp(texto))} />
);

// ─── O convite de um lugar ────────────────────────────────────────────────────

type Modo = "ver" | "trocar" | "cancelar" | "editar" | "tirar";

export function JanelaConvite({ p, lugarId, onFechar, recarregar, avisar }: Base & { lugarId: string; avisar: (texto: string) => void }) {
  const { COLORS } = useTheme();
  const { repo, rotas } = useProducao();
  const acao = useAcao();
  const [id, setId] = useState(lugarId);
  const [modo, setModo] = useState<Modo>("ver");
  /** O que acabou de acontecer, por cima do código novo */
  const [feito, setFeito] = useState<string | null>(null);
  const achado = encontrarLugar(p, id);
  const [quem, setQuem] = useState<LugarForm>(lugarVazio);
  const equipa = useEquipa(p, [quem.nome]);
  if (!achado) return null;

  const { lugar: l, departamento: d, indice } = achado;
  const nome = nomeDoLugar(l, indice);
  const aFolha = !!l.envio;
  const mudarModo = (m: Modo) => {
    acao.limpar();
    setFeito(null);
    setQuem(m === "editar" ? { nome: l.nome ?? "", funcao: l.funcao ?? "" } : m === "trocar" ? { nome: "", funcao: funcaoDoLugar(l) } : lugarVazio());
    setModo(m);
  };
  const campos = (
    <>
      <Campo rotulo="Nome" valor={quem.nome} mudar={(v) => setQuem((q) => ({ ...q, nome: v }))} maximo={80} foco />
      <Campo rotulo="Função (opcional)" valor={quem.funcao} mudar={(v) => setQuem((q) => ({ ...q, funcao: v }))} maximo={80} />
    </>
  );
  const atras = <Botao titulo="Voltar" tipo="contorno" onPress={() => mudarModo("ver")} />;

  const renovar = (pessoa?: LugarForm) =>
    acao.correr(async () => {
      const r = await repo.renovarConvite(l.id, pessoa);
      await recarregar();
      setId(r.lugarId);
      setModo("ver");
      setFeito(
        pessoa
          ? `O lugar é agora de ${pessoa.nome.trim()}. O código antigo deixou de funcionar: manda este.`
          : "O convite antigo foi cancelado. Este código é novo e ainda não é de ninguém."
      );
    });

  if (modo === "trocar" || modo === "cancelar") {
    const trocar = modo === "trocar";
    return (
      <Janela
        onFechar={onFechar}
        titulo={trocar ? "Trocar a pessoa" : "Cancelar este convite"}
        erro={acao.erro}
        botoes={
          <>
            {atras}
            <Botao
              titulo={trocar ? "Trocar e criar convite" : "Cancelar o convite"}
              ocupado={acao.ocupado}
              desativado={trocar && !quem.nome.trim()}
              onPress={() => renovar(trocar ? quem : undefined)}
            />
          </>
        }
      >
        <P style={{ fontWeight: "800" }}>{[nome, d.nome].join(", ")}</P>
        <P>
          {aFolha && l.estado === "devolvida"
            ? `${nome} já enviou a folha, e ela está devolvida para corrigir: fica na produção, mas fora dos totais, e ${nome} já não a pode corrigir por este convite. Para a contar como está, retira primeiro a devolução. ${trocar ? "A pessoa nova entra" : "Nasce também"} num lugar novo, com outro código.`
            : aFolha
            ? `${nome} já enviou a folha. A folha fica na produção e conta nos totais, mas por este convite já não chega mais nada. ${trocar ? "A pessoa nova entra" : "Nasce também"} num lugar novo, com outro código.`
            : `O código ${codigoLegivel(l.codigo!)} deixa de funcionar${l.estado === "aceite" ? `, e ${nome} deixa de poder enviar a folha por ele` : ""}. O lugar recebe um código novo.`}
        </P>
        {trocar && campos}
        {trocar && <EquipaHabitual equipa={equipa} departamento={d.nome} produtora={p.produtora} escolher={(x) => setQuem({ nome: x.nome, funcao: x.funcao })} />}
      </Janela>
    );
  }

  if (modo === "editar") {
    return (
      <Janela
        onFechar={onFechar}
        titulo="Mudar o nome ou a função"
        erro={acao.erro}
        botoes={
          <>
            {atras}
            <Botao
              titulo="Guardar"
              ocupado={acao.ocupado}
              onPress={() => acao.correr(async () => {
                await repo.editarLugar(l.id, quem);
                await recarregar();
                setModo("ver");
              })}
            />
          </>
        }
      >
        <P fraco>É só para te orientares: o convite é o mesmo. Quando a folha chegar, vale o nome que vier nela.</P>
        {campos}
      </Janela>
    );
  }

  if (modo === "tirar") {
    return (
      <Janela
        onFechar={onFechar}
        titulo="Tirar este lugar"
        erro={acao.erro}
        botoes={
          <>
            {atras}
            <Botao
              titulo="Tirar o lugar"
              icone="trash-outline"
              ocupado={acao.ocupado}
              onPress={async () => {
                const ok = await acao.correr(async () => { await repo.tirarLugar(l.id); await recarregar(); });
                if (ok) { avisar("Lugar tirado"); onFechar(); }
              }}
            />
          </>
        }
      >
        <P>
          {nome} sai da produção e o código {codigoLegivel(l.codigo!)} deixa de funcionar. Ainda ninguém aceitou este convite, por isso não se perde nenhuma folha.
        </P>
      </Janela>
    );
  }

  const link = rotas.linkConvite(l.codigo ?? "");
  const mensagem = l.codigo ? mensagemPara(p, achado, rotas.linkConvite) : "";
  return (
    <Janela onFechar={onFechar} titulo={l.nome || aFolha ? `Convite de ${nome}` : `Convite: ${nome}`} botoes={<Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />}>
      {!!feito && <Aviso tom="ok" texto={feito} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <EstadoChip estado={l.estado} />
        <Text style={{ color: COLORS.sub, fontSize: 14, flexShrink: 1 }}>{[d.nome, funcaoDoLugar(l)].filter(Boolean).join(" · ")}</Text>
      </View>
      {l.codigo ? (
        <>
          <View style={{ alignItems: "center", gap: 6, backgroundColor: COLORS.bg, borderRadius: 14, padding: 16 }}>
            <Text selectable accessibilityLabel={`Código ${l.codigo}`} style={{ color: COLORS.text, fontSize: 32, fontWeight: "900", letterSpacing: 4 }}>{codigoLegivel(l.codigo)}</Text>
            <Text selectable style={{ color: COLORS.sub, fontSize: 13, textAlign: "center" }}>{link}</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <BotaoCopiar titulo="Copiar link" texto={link} tipo="cheio" />
            <BotaoCopiar titulo="Copiar mensagem" texto={mensagem} />
            <BotaoWhatsApp texto={mensagem} pequeno />
          </View>
          <View style={{ borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 12 }}>
            <LinkTexto texto="Trocar a pessoa" onPress={() => mudarModo("trocar")} />
            {!aFolha && <LinkTexto texto="Mudar o nome ou a função" onPress={() => mudarModo("editar")} />}
            <LinkTexto texto="Cancelar este convite" onPress={() => mudarModo("cancelar")} />
            {podeTirarLugar(l) && <LinkTexto texto="Tirar este lugar" onPress={() => mudarModo("tirar")} />}
          </View>
        </>
      ) : (
        <Aviso texto="Este convite foi cancelado. A folha que chegou por ele continua na produção." />
      )}
    </Janela>
  );
}

// ─── Lembrar quem falta ───────────────────────────────────────────────────────

export function JanelaLembrar({ p, onFechar }: Omit<Base, "recarregar">) {
  const { COLORS } = useTheme();
  const { rotas } = useProducao();
  const falta = lugaresEmFalta(p);
  const mensagem = mensagemLembrete(p, rotas.linkConvite);
  return (
    <Janela
      onFechar={onFechar}
      titulo="Lembrar quem falta"
      larga
      botoes={
        <>
          <Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />
          <BotaoCopiar titulo="Copiar" texto={mensagem} pequeno={false} />
          <BotaoWhatsApp texto={mensagem} tipo="cheio" />
        </>
      }
    >
      <P fraco>Uma mensagem para o grupo, com o link de cada pessoa. A app não manda nada sozinha: és tu que escolhes a conversa.</P>
      <View style={{ borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg, borderRadius: 12 }}>
        <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ padding: 12 }} nestedScrollEnabled>
          <Text selectable style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{mensagem}</Text>
        </ScrollView>
      </View>
      <RotuloSecao texto="Ou a cada pessoa" />
      {falta.some((x) => x.lugar.estado === "devolvida") && (
        <P fraco>A tua nota numa folha devolvida só vai na mensagem à própria pessoa. No grupo diz-se apenas que falta enviar a folha.</P>
      )}
      {falta.map((x) => <PessoaEmFalta key={x.lugar.id} x={x} mensagem={mensagemPara(p, x, rotas.linkConvite)} />)}
    </Janela>
  );
}

function PessoaEmFalta({ x, mensagem }: { x: LugarEmFalta; mensagem: string }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 }}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180 }}>
        <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{nomeDoLugar(x.lugar, x.indice)}</Text>
        <Text style={{ color: COLORS.sub, fontSize: 13 }}>{x.departamento.nome} · {x.lugar.estado === "devolvida" ? "falta corrigir a folha" : x.lugar.estado === "aceite" ? "falta enviar a folha" : "falta aceitar o convite"}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <BotaoCopiar texto={mensagem} />
        <BotaoWhatsApp texto={mensagem} pequeno />
      </View>
    </View>
  );
}

// ─── Juntar lugares ou um departamento ────────────────────────────────────────

/** Sem `dep`, junta um departamento novo. No fim mostra os convites criados. */
export function JanelaJuntar({ p, dep, onFechar, recarregar }: Base & { dep?: Departamento }) {
  const { COLORS } = useTheme();
  const { repo, rotas } = useProducao();
  const acao = useAcao();
  const [nome, setNome] = useState("");
  const [orcamento, setOrcamento] = useState("");
  const [lugares, setLugares] = useState<LugarForm[]>([lugarVazio()]);
  const [tentou, setTentou] = useState(false);
  const [criados, setCriados] = useState<string[] | null>(null);
  const equipa = useEquipa(p, lugares.map((l) => l.nome));
  const erros = dep ? {} : errosDoDepartamento({ nome, orcamento }, p.departamentos.map((d) => d.nome));

  if (criados) {
    const novos = criados.flatMap((id) => encontrarLugar(p, id) ?? []);
    const varios = novos.length > 1;
    const texto = varios
      ? novos.map((x) => `${x.departamento.nome}: ${nomeDoLugar(x.lugar, x.indice)}\n${rotas.linkConvite(x.lugar.codigo!)}`).join("\n\n")
      : novos.map((x) => rotas.linkConvite(x.lugar.codigo!)).join("");
    return (
      <Janela
        onFechar={onFechar}
        titulo={varios ? `${novos.length} convites novos` : "Um convite novo"}
        botoes={
          <>
            <Botao titulo="Fechar" tipo="contorno" onPress={onFechar} />
            <BotaoCopiar titulo={varios ? "Copiar os links todos" : "Copiar link"} texto={texto} tipo="cheio" pequeno={false} />
          </>
        }
      >
        <P>{varios ? "Manda a cada pessoa o link do lugar dela." : "Manda este link à pessoa."}</P>
        {novos.map((x) => (
          <View key={x.lugar.id} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, backgroundColor: COLORS.bg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 }}>
              <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{nomeDoLugar(x.lugar, x.indice)}</Text>
              <Text style={{ color: COLORS.sub, fontSize: 13 }}>{[x.departamento.nome, x.lugar.funcao].filter(Boolean).join(" · ")}</Text>
            </View>
            <Text selectable style={{ color: COLORS.text, fontSize: 18, fontWeight: "900", letterSpacing: 2 }}>{codigoLegivel(x.lugar.codigo!)}</Text>
            {varios && <BotaoCopiar titulo="Copiar link" texto={rotas.linkConvite(x.lugar.codigo!)} />}
          </View>
        ))}
      </Janela>
    );
  }

  const n = lugares.length;
  const juntar = () => {
    setTentou(true);
    if (Object.keys(erros).length) return irAoPrimeiroErro();
    void acao.correr(async () => {
      const r = await repo.juntarLugares(p.id, dep ? { departamentoId: dep.id } : { nome: nome.trim(), orcamento: lerEuros(orcamento) }, lugares);
      await recarregar();
      setCriados(r.map((x) => x.id));
    });
  };
  return (
    <Janela
      onFechar={onFechar}
      titulo={dep ? `Juntar lugares: ${dep.nome}` : "Juntar departamento"}
      larga
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo={dep ? `Juntar ${quantos(n, "lugar", "lugares")}` : "Juntar departamento"} icone="add" ocupado={acao.ocupado} onPress={juntar} />
        </>
      }
    >
      {!dep && (
        <>
          <Campo rotulo="Nome do departamento" valor={nome} mudar={setNome} erro={tentou || nome.trim() ? erros.nome : undefined} maximo={60} foco />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {DEPARTAMENTOS_SUGERIDOS.filter((x) => !departamentoComNome(p, x) && chaveNome(x) !== chaveNome(nome)).map((x) => <BotaoJuntar key={x} texto={x} onPress={() => setNome(x)} />)}
          </View>
          <Campo rotulo="Orçamento (opcional)" sufixo="€" teclado="decimal" valor={orcamento} mudar={setOrcamento} erro={erros.orcamento} ajuda="Só tu o vês." />
        </>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800", flexShrink: 1 }}>Quantos lugares?</Text>
        <Contador valor={n} mudar={(x) => setLugares((ls) => comLugares(ls, x))} />
      </View>
      <ListaLugares lugares={lugares} mudar={setLugares} primeiro={(dep?.lugares.length ?? 0) + 1} />
      <EquipaHabitual equipa={equipa} departamento={dep?.nome ?? nome} produtora={p.produtora} escolher={(x) => setLugares((ls) => comPessoa(ls, { nome: x.nome, funcao: x.funcao }))} />
    </Janela>
  );
}

// ─── Editar ───────────────────────────────────────────────────────────────────

export function JanelaDepartamento({ p, dep, onFechar, recarregar }: Base & { dep: Departamento }) {
  const { repo } = useProducao();
  const acao = useAcao();
  const [nome, setNome] = useState(dep.nome);
  const [orcamento, setOrcamento] = useState(escreverEuros(dep.orcamento));
  const erros = errosDoDepartamento({ nome, orcamento }, p.departamentos.filter((d) => d.id !== dep.id).map((d) => d.nome));
  const correr = async (f: () => Promise<void>) => {
    if (await acao.correr(async () => { await f(); await recarregar(); })) onFechar();
  };
  const guardar = () => {
    const valor = lerEuros(orcamento);
    return correr(() => repo.editarDepartamento(dep.id, {
      ...(nome.trim() !== dep.nome ? { nome: nome.trim() } : {}),
      ...(valor !== (dep.orcamento ?? null) ? { orcamento: valor } : {}),
    }));
  };
  return (
    <Janela
      onFechar={onFechar}
      titulo={`Editar ${dep.nome}`}
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Guardar" ocupado={acao.ocupado} desativado={Object.keys(erros).length > 0} onPress={guardar} />
        </>
      }
    >
      <Campo rotulo="Nome do departamento" valor={nome} mudar={setNome} erro={erros.nome} maximo={60} />
      <Campo rotulo="Orçamento (opcional)" sufixo="€" teclado="decimal" valor={orcamento} mudar={setOrcamento} erro={erros.orcamento} ajuda="Para o custo da equipa, sem IVA. Só tu o vês: os técnicos nunca o veem. Vazio é sem orçamento." foco />
      {!dep.lugares.length && <LinkTexto texto="Tirar departamento" onPress={() => correr(() => repo.tirarDepartamento(dep.id))} />}
    </Janela>
  );
}

export function JanelaEditar({ p, onFechar, recarregar }: Base) {
  const { repo } = useProducao();
  const acao = useAcao();
  const [form, setForm] = useState(() => formDe(p));
  const { dados, erros } = lerDados(form, p.nif);
  // A base de dados recusa o mesmo (producao_editar, em 0011)
  const trancado = todosLugares(p).some(({ lugar: l }) => temFolha(l.estado) && l.estado !== "devolvida");
  const guardar = async () => {
    if (!dados) return;
    const mudou = oQueSeMudou(p, dados);
    if (!Object.keys(mudou).length) return onFechar();
    if (await acao.correr(async () => { await repo.editar(p.id, mudou); await recarregar(); })) onFechar();
  };
  return (
    <Janela
      onFechar={onFechar}
      titulo="Editar a produção"
      larga
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Guardar" ocupado={acao.ocupado} desativado={!dados} onPress={guardar} />
        </>
      }
    >
      {trancado && (
        <Aviso icone="lock-closed-outline" texto="Já há folhas enviadas com o nome, a produtora, o NIF e o acordo de horas, por isso estes já não se mudam. O resto podes mudar sempre." />
      )}
      <CamposDados form={form} mudar={(m) => setForm((f) => ({ ...f, ...m }))} erros={erros} trancado={trancado} />
      <RotuloSecao texto="Logótipos" />
      <EscolherLogos logos={form.logos} mudar={(f) => setForm((x) => ({ ...x, logos: f(x.logos) }))} />
      <RotuloSecao texto="Acordo desta produção" />
      <CamposAcordo form={form} mudar={(m) => setForm((f) => ({ ...f, ...m }))} erros={erros} trancado={trancado} />
    </Janela>
  );
}

// ─── Fechar e apagar ──────────────────────────────────────────────────────────

/** O que ainda está por fazer, em frases curtas, para se saber antes de fechar. */
function porFazer(p: Producao): string[] {
  const n = contarEstados(p);
  const semRecibo = todosLugares(p).filter(({ lugar: l }) => (l.estado === "aprovada" || l.estado === "paga") && !l.recibo).length;
  const semFolha = n.convidado + n.aceite;
  return [
    semFolha && quantos(semFolha, "lugar sem folha", "lugares sem folha"),
    n.enviada && quantos(n.enviada, "folha por aprovar", "folhas por aprovar"),
    n.devolvida && quantos(n.devolvida, "folha por corrigir", "folhas por corrigir"),
    n.aprovada && quantos(n.aprovada, "folha por pagar", "folhas por pagar"),
    semRecibo && quantos(semRecibo, "recibo em falta", "recibos em falta"),
  ].filter((x): x is string => !!x);
}

export function JanelaFechar({ p, onFechar, recarregar }: Base) {
  const { COLORS } = useTheme();
  const { repo } = useProducao();
  const acao = useAcao();
  const falta = porFazer(p);
  return (
    <Janela
      onFechar={onFechar}
      titulo="Fechar a produção"
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao
            titulo="Fechar a produção"
            icone="lock-closed-outline"
            ocupado={acao.ocupado}
            onPress={async () => { if (await acao.correr(async () => { await repo.fechar(p.id); await recarregar(); })) onFechar(); }}
          />
        </>
      }
    >
      {falta.length > 0 && (
        <Aviso tom="alerta" titulo="Ainda falta">
          {falta.map((x) => <Text key={x} style={{ color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{x}</Text>)}
        </Aviso>
      )}
      <P>A produção fica só para consulta: os técnicos já não enviam folhas nem recibos, e tu já não mudas nada.</P>
      <P>
        Passados {PRAZO_DADOS_MESES} meses, a {fmtData(dataDeApagar(hojeIso())!)}, apagam-se os dados fiscais dos técnicos (NIF, morada, IBAN, documentos e recibos). Até lá podes reabri-la e exportar tudo.
      </P>
    </Janela>
  );
}

export function JanelaApagar({ p, onFechar, aoApagar }: { p: Producao; onFechar: () => void; aoApagar: () => void }) {
  const { repo } = useProducao();
  const acao = useAcao();
  const lugares = todosLugares(p).map((x) => x.lugar);
  const aceites = lugares.filter((l) => l.estado === "aceite").length;
  const folhas = lugares.filter((l) => l.envio).length;
  // Com folhas recebidas, um toque a mais não chega: escreve-se o nome
  const [nome, setNome] = useState("");
  const [tentou, setTentou] = useState(false);
  const certo = !folhas || chaveNome(nome) === chaveNome(p.nome);
  const apagar = async () => {
    setTentou(true);
    if (certo && (await acao.correr(() => repo.apagar(p.id)))) aoApagar();
  };
  return (
    <Janela
      onFechar={onFechar}
      titulo="Apagar a produção"
      erro={acao.erro}
      botoes={
        <>
          <Botao titulo="Cancelar" tipo="contorno" onPress={onFechar} />
          <Botao titulo="Apagar" icone="trash-outline" ocupado={acao.ocupado} onPress={apagar} />
        </>
      }
    >
      {folhas ? (
        <>
          <P>«{p.nome}» desaparece da tua conta com {quantos(folhas, "folha recebida", "folhas recebidas")}, as despesas e as fotografias delas. Não dá para voltar atrás.</P>
          <Aviso tom="alerta" texto={`Quem ${folhas === 1 ? "a enviou recebe" : "as enviou recebe"} um email a avisar, e continua com a sua folha. Se só a queres tirar da frente, arquiva-a.`} />
          <Campo rotulo="Escreve o nome da produção para confirmar" valor={nome} mudar={setNome} exemplo={p.nome} erro={tentou && !certo ? "Não é o nome desta produção" : null} confirmar={apagar} />
        </>
      ) : (
        <P>«{p.nome}» desaparece e os convites deixam de funcionar. Ainda ninguém enviou nenhuma folha. Não dá para voltar atrás.</P>
      )}
      {aceites > 0 && (
        <Aviso
          tom="alerta"
          texto={`${aceites === 1 ? "1 técnico já aceitou o convite e está" : `${aceites} técnicos já aceitaram o convite e estão`} a preencher a folha. Recebem um email a avisar que a produção foi apagada, e a folha continua a ser deles.`}
        />
      )}
    </Janela>
  );
}
