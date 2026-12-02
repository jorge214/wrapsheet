// app/maquete/nova.tsx
//
// MAQUETE "WrapSheet Produção" — lado da PRODUTORA: criar uma produção.
// Nome, produtora, NIF, datas, logótipo (opcional) e departamentos com o nº de
// lugares (nome e função de cada lugar são opcionais). "Criar" junta-a ao
// estado EM MEMÓRIA (src/maquete/estado.ts) e abre-a — nada é gravado.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useState } from "react";
import { Image, Platform, Pressable, Text, TextInput, View } from "react-native";

import { fmtPeriodo } from "../../src/maquete/dados";
import { criarProducao } from "../../src/maquete/estado";
import {
  Botao,
  Cabecalho,
  Cartao,
  estiloToque,
  LinkTexto,
  PaginaMaquete,
  RotuloSecao,
  SeloPublicidade,
} from "../../src/maquete/ui";
import { useTheme } from "../../src/theme/ThemeProvider";
import { useIsWide } from "../../src/ui/useBreakpoint";

// ─── Datas: a pessoa escreve dd/mm/aaaa ───────────────────────────────────────

const p2 = (n: number) => String(n).padStart(2, "0");
const paraEcra = (d: Date) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;

/** "7/12/2026" ou "07/12/2026" → "2026-12-07"; inválida → null. */
function lerData(txt: string): string | null {
  const m = txt.trim().match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]), mes = Number(m[2]), a = Number(m[3]);
  const t = new Date(Date.UTC(a, mes - 1, d));
  if (t.getUTCFullYear() !== a || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== d) return null;
  return `${a}-${p2(mes)}-${p2(d)}`;
}

/** Segunda a sexta da próxima semana (só para vir já preenchido). */
function proximaSemana(): { inicio: string; fim: string } {
  const hoje = new Date();
  const ate = ((8 - hoje.getDay()) % 7) || 7; // dias até à próxima segunda
  const seg = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + ate);
  const sex = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 4);
  return { inicio: paraEcra(seg), fim: paraEcra(sex) };
}

// ─── Logótipo (só web: escolher um ficheiro de imagem) ────────────────────────

function escolherImagem(aoEscolher: (dataUri: string) => void, aoFalhar: (msg: string) => void) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > 2_000_000) {
      aoFalhar("A imagem é grande demais (máximo 2 MB).");
      return;
    }
    const r = new FileReader();
    r.onload = () => aoEscolher(String(r.result));
    r.onerror = () => aoFalhar("Não foi possível ler a imagem.");
    r.readAsDataURL(f);
  };
  input.click();
}

// ─── Departamentos ────────────────────────────────────────────────────────────

type DepForm = { chave: number; nome: string; lugares: number; comNomes: boolean; nomes: string[]; funcoes: string[] };

const SUGESTOES = ["Imagem", "Elétrica", "Maquinaria", "Arte", "Guarda-roupa", "Caracterização", "Som", "Produção"];
const MAX_LUGARES = 30;

let proximaChave = 1;
const novoDep = (nome: string, lugares: number): DepForm => ({ chave: proximaChave++, nome, lugares, comNomes: false, nomes: [], funcoes: [] });

// ─── Ecrã ─────────────────────────────────────────────────────────────────────

export default function MaqueteNovaProducao() {
  const { COLORS } = useTheme();
  const wide = useIsWide();

  const [nome, setNome] = useState("");
  const [produtora, setProdutora] = useState("Maré Alta Filmes");
  const [nif, setNif] = useState("500 000 000");
  const [datas] = useState(proximaSemana);
  const [inicio, setInicio] = useState(datas.inicio);
  const [fim, setFim] = useState(datas.fim);
  const [logo, setLogo] = useState<string | undefined>();
  const [deps, setDeps] = useState<DepForm[]>(() => [novoDep("Imagem", 3), novoDep("Som", 2)]);
  const [tentou, setTentou] = useState(false);
  const [erroLogo, setErroLogo] = useState<string | null>(null);

  const mexerDep = (chave: number, f: (d: DepForm) => DepForm) => setDeps((ds) => ds.map((d) => (d.chave === chave ? f(d) : d)));

  // Validação em palavras simples
  const isoInicio = lerData(inicio);
  const isoFim = lerData(fim);
  const erros: Record<string, string | undefined> = {
    nome: nome.trim() ? undefined : "Escreva o nome do filme ou anúncio.",
    produtora: produtora.trim() ? undefined : "Escreva o nome da produtora.",
    inicio: isoInicio ? undefined : "Data como 07/12/2026.",
    fim: !isoFim ? "Data como 11/12/2026." : isoInicio && isoFim < isoInicio ? "O fim não pode ser antes do início." : undefined,
    deps: deps.some((d) => d.nome.trim() && d.lugares > 0) ? undefined : "Junte pelo menos um departamento com um lugar.",
  };
  const valido = !Object.values(erros).some(Boolean);
  const totalLugares = deps.filter((d) => d.nome.trim()).reduce((s, d) => s + d.lugares, 0);
  const nomesUsados = new Set(deps.map((d) => d.nome.trim().toLowerCase()));

  function criar() {
    setTentou(true);
    if (!valido || !isoInicio || !isoFim) return;
    const p = criarProducao({
      nome,
      produtora,
      nif,
      inicio: isoInicio,
      fim: isoFim,
      logo,
      departamentos: deps.map((d) => ({
        nome: d.nome,
        lugares: d.comNomes
          ? Array.from({ length: d.lugares }, (_, i) => ({ nome: d.nomes[i], funcao: d.funcoes[i] }))
          : d.lugares,
      })),
    });
    // replace: o "Voltar" do ecrã novo vai para a lista, não para este formulário
    router.replace(`/maquete/producao?id=${encodeURIComponent(p.id)}&nova=1` as any);
  }

  const erro = (k: string) => (tentou ? erros[k] : undefined);

  return (
    <PaginaMaquete maxWidth={820}>
      <Cabecalho
        titulo="Nova produção"
        subtitulo="Os dados da produção vão para a folha de cada técnico já preenchidos e trancados: ele não os pode mudar."
        voltarPara="/maquete/producoes"
        voltarTexto="Produções"
      />

      {/* ── Dados da produção ── */}
      <RotuloSecao texto="A produção" direita={<SeloPublicidade />} />
      <Cartao style={{ gap: 14 }}>
        <Campo rotulo="Filme / anúncio" valor={nome} mudar={setNome} exemplo="ex.: Café Serra — Inverno" erro={erro("nome")} />
        <Fila wide={wide}>
          <Campo rotulo="Produtora" valor={produtora} mudar={setProdutora} erro={erro("produtora")} />
          <Campo rotulo="NIF da produtora" valor={nif} mudar={setNif} exemplo="500 000 000" teclado="numeric" />
        </Fila>
        <Fila wide={wide}>
          <Campo rotulo="Primeiro dia" valor={inicio} mudar={setInicio} exemplo="dd/mm/aaaa" teclado="numeric" erro={erro("inicio")} />
          <Campo rotulo="Último dia" valor={fim} mudar={setFim} exemplo="dd/mm/aaaa" teclado="numeric" erro={erro("fim")} />
        </Fila>
        {isoInicio && isoFim && isoFim >= isoInicio && (
          <Text style={{ color: COLORS.sub, fontSize: 13 }}>Período: {fmtPeriodo(isoInicio, isoFim)}</Text>
        )}

        {/* Logótipo */}
        <View style={{ gap: 6 }}>
          <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>
            Logótipo (opcional)
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {logo ? (
              <Image source={{ uri: logo }} style={{ width: 64, height: 64, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border }} resizeMode="contain" />
            ) : (
              <View style={{ width: 64, height: 64, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="image-outline" size={24} color={COLORS.sub} />
              </View>
            )}
            <Botao
              titulo={logo ? "Trocar imagem" : "Escolher imagem"}
              tipo="contorno"
              pequeno
              icone="cloud-upload-outline"
              onPress={() => {
                setErroLogo(null);
                escolherImagem(setLogo, setErroLogo);
              }}
            />
            {logo && <LinkTexto texto="Tirar" cor={COLORS.sub} onPress={() => setLogo(undefined)} />}
          </View>
          <Text style={{ color: erroLogo ? COLORS.danger : COLORS.sub, fontSize: 13 }}>
            {erroLogo ?? "Aparece no cimo da folha da frente. Sem logótipo, vai o nome da produção."}
          </Text>
        </View>
      </Cartao>

      {/* ── Departamentos ── */}
      <RotuloSecao texto="Departamentos e lugares" />
      <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20, marginBottom: 10 }}>
        Um lugar por técnico. Cada lugar recebe o seu convite (um código de 6 letras e um link). O nome e a função
        são só uma ajuda para si: quem aceitar o convite preenche a folha com os dados dele.
      </Text>

      <View style={{ gap: 12 }}>
        {deps.map((d) => (
          <Cartao key={d.chave} style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <TextInput
                value={d.nome}
                onChangeText={(v) => mexerDep(d.chave, (x) => ({ ...x, nome: v }))}
                placeholder="Nome do departamento"
                placeholderTextColor={COLORS.sub}
                accessibilityLabel="Nome do departamento"
                style={[estiloCampo(COLORS), { flexGrow: 1, flexBasis: 180, fontWeight: "800" }]}
              />
              <Contador
                valor={d.lugares}
                mudar={(n) => mexerDep(d.chave, (x) => ({ ...x, lugares: n }))}
              />
              <Pressable
                onPress={() => setDeps((ds) => ds.filter((x) => x.chave !== d.chave))}
                accessibilityRole="button"
                accessibilityLabel={`Tirar o departamento ${d.nome}`}
                style={estiloToque({ padding: 8, marginLeft: "auto" })}
              >
                <Ionicons name="trash-outline" size={20} color={COLORS.sub} />
              </Pressable>
            </View>

            {d.lugares > 0 && (
              <LinkTexto
                texto={d.comNomes ? "Esconder nomes e funções" : "Escrever nomes e funções (opcional)"}
                cor={COLORS.sub}
                onPress={() => mexerDep(d.chave, (x) => ({ ...x, comNomes: !x.comNomes }))}
              />
            )}

            {d.comNomes && (
              <View style={{ gap: 8 }}>
                {Array.from({ length: d.lugares }, (_, i) => (
                  <View key={i} style={{ flexDirection: wide ? "row" : "column", gap: 8, alignItems: wide ? "center" : "stretch" }}>
                    <Text style={{ width: 70, color: COLORS.sub, fontWeight: "800", fontSize: 13 }}>Lugar {i + 1}</Text>
                    <TextInput
                      value={d.nomes[i] ?? ""}
                      onChangeText={(v) => mexerDep(d.chave, (x) => { const nomes = [...x.nomes]; nomes[i] = v; return { ...x, nomes }; })}
                      placeholder="Nome (opcional)"
                      placeholderTextColor={COLORS.sub}
                      style={[estiloCampo(COLORS), wide ? { flex: 1 } : null]}
                    />
                    <TextInput
                      value={d.funcoes[i] ?? ""}
                      onChangeText={(v) => mexerDep(d.chave, (x) => { const funcoes = [...x.funcoes]; funcoes[i] = v; return { ...x, funcoes }; })}
                      placeholder="Função (opcional)"
                      placeholderTextColor={COLORS.sub}
                      style={[estiloCampo(COLORS), wide ? { flex: 1 } : null]}
                    />
                  </View>
                ))}
              </View>
            )}
          </Cartao>
        ))}
      </View>

      {/* Juntar departamento */}
      <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "800", marginTop: 14, marginBottom: 8 }}>Juntar departamento</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {SUGESTOES.filter((n) => !nomesUsados.has(n.toLowerCase())).map((n) => (
          <Pressable
            key={n}
            onPress={() => setDeps((ds) => [...ds, novoDep(n, 1)])}
            accessibilityRole="button"
            style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, paddingHorizontal: 12, paddingVertical: 7 })}
          >
            <Ionicons name="add" size={15} color={COLORS.text} />
            <Text style={{ color: COLORS.text, fontWeight: "800", fontSize: 13 }}>{n}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => setDeps((ds) => [...ds, novoDep("", 1)])}
          accessibilityRole="button"
          style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, paddingHorizontal: 12, paddingVertical: 7 })}
        >
          <Ionicons name="add" size={15} color={COLORS.sub} />
          <Text style={{ color: COLORS.sub, fontWeight: "800", fontSize: 13 }}>Outro</Text>
        </Pressable>
      </View>
      {!!erro("deps") && <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700", marginTop: 8 }}>{erro("deps")}</Text>}

      {/* ── Criar ── */}
      <View style={{ marginTop: 26, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 18, gap: 12 }}>
        <Text style={{ color: COLORS.text, fontSize: 15 }}>
          Vai criar <Text style={{ fontWeight: "900" }}>{totalLugares} {totalLugares === 1 ? "lugar" : "lugares"}</Text>, cada um com o seu
          convite. Depois é só mandar o link a cada técnico.
        </Text>
        {tentou && !valido && (
          <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700" }}>Falta corrigir o que está assinalado acima.</Text>
        )}
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          <Botao titulo="Criar produção" icone="checkmark" onPress={criar} larguraToda={!wide} />
          <Botao
            titulo="Cancelar"
            tipo="contorno"
            larguraToda={!wide}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/maquete/producoes" as any))}
          />
        </View>
      </View>
    </PaginaMaquete>
  );
}

// ─── Peças do formulário ──────────────────────────────────────────────────────

const estiloCampo = (COLORS: { border: string; text: string; card: string }) => ({
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 12,
  backgroundColor: COLORS.card,
  color: COLORS.text,
  fontSize: 16,
  paddingHorizontal: 12,
  paddingVertical: 10,
  minWidth: 0,
});

function Campo({
  rotulo,
  valor,
  mudar,
  exemplo,
  erro,
  teclado,
}: {
  rotulo: string;
  valor: string;
  mudar: (v: string) => void;
  exemplo?: string;
  erro?: string;
  teclado?: "numeric";
}) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
      <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{rotulo}</Text>
      <TextInput
        value={valor}
        onChangeText={mudar}
        placeholder={exemplo}
        placeholderTextColor={COLORS.sub}
        accessibilityLabel={rotulo}
        inputMode={teclado}
        style={[estiloCampo(COLORS), erro ? { borderColor: COLORS.danger } : null]}
      />
      {!!erro && <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700" }}>{erro}</Text>}
    </View>
  );
}

/** Dois campos lado a lado no computador, um por baixo do outro no telemóvel. */
function Fila({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  return <View style={{ flexDirection: wide ? "row" : "column", gap: 14 }}>{children}</View>;
}

/** − n + (nº de lugares) */
function Contador({ valor, mudar }: { valor: number; mudar: (n: number) => void }) {
  const { COLORS } = useTheme();
  const botao = (icone: "remove" | "add", alvo: number, desligado: boolean, rotulo: string) => (
    <Pressable
      onPress={desligado ? undefined : () => mudar(alvo)}
      disabled={desligado}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={desligado ? { width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center", opacity: 0.4 } : estiloToque({ width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: COLORS.text, alignItems: "center", justifyContent: "center" })}
    >
      <Ionicons name={icone} size={18} color={COLORS.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {botao("remove", valor - 1, valor <= 1, "Menos um lugar")}
      <View style={{ minWidth: 74, alignItems: "center" }}>
        <Text style={{ fontSize: 18, fontWeight: "900", color: COLORS.text }}>{valor}</Text>
        <Text style={{ fontSize: 11, color: COLORS.sub, fontWeight: "700" }}>{valor === 1 ? "lugar" : "lugares"}</Text>
      </View>
      {botao("add", valor + 1, valor >= MAX_LUGARES, "Mais um lugar")}
    </View>
  );
}
