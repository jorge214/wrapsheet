// src/producao/produtora/EcraNovaProducao.tsx
//
// Criar uma produção, numa página só: os dados, o acordo de horas e os
// departamentos com os seus lugares. Se a gravação falhar, fica tudo escrito.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { fmtPeriodo } from "../datas";
import { chaveNome, DEPARTAMENTOS_SUGERIDOS, equipaHabitual, type PessoaHabitual } from "../procurar";
import { Aviso, Botao, BotaoJuntar, Cabecalho, Campo, Cartao, Contador, estiloToque, Fila, Pagina, RotuloSecao, voltar } from "../ui/pecas";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { P } from "./comum";
import { useFicha } from "./contextoFicha";
import { CamposAcordo, CamposDados } from "./dados";
import { comAFicha, comAUltima, comLugares, comPessoa, faltavaNaFicha, formVazio, lerDados, lerDepartamentos, lugarVazio, type DepForm, type ErrosDep, type FormDados } from "./formulario";
import { EscolherLogos } from "./logos";
import { EquipaHabitual, ListaLugares } from "./lugares";

export function EcraNovaProducao() {
  const { repo, rotas } = useProducao();
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const anteriores = useLeitura(() => repo.lista(), "lista").dados;
  const pessoas = useLeitura(() => repo.equipa(), "equipa").dados ?? [];
  const ficha = useFicha();
  const acao = useAcao();

  const [form, setForm] = useState<FormDados>(formVazio);
  const [deps, setDeps] = useState<DepForm[]>([]);
  const [tentou, setTentou] = useState(false);
  const proxima = useRef(1);
  const mudar = (m: Partial<FormDados>) => setForm((f) => ({ ...f, ...m }));

  // A produtora, o NIF e o logótipo vêm da ficha, e o acordo da última produção,
  // se a pessoa não começou já a escrever outros
  const ultima = [...(anteriores ?? [])].sort((a, b) => (b.criadaEm ?? b.inicio).localeCompare(a.criadaEm ?? a.inicio))[0];
  useEffect(() => {
    setForm((f) => {
      const g = ficha.dados ? comAFicha(f, ficha.dados) : f;
      return ultima ? comAUltima(g, ultima) : g;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anteriores, ficha.dados?.id]);

  const dados = lerDados(form);
  const repetiu = !!ultima?.regras && !!dados.dados?.regras && (["heA", "heB", "descanso"] as const).every((k) => ultima.regras![k] === dados.dados!.regras[k]);
  // Em branco, só se pede depois de tentar criar; mal escrito, diz-se logo
  const errosAcordo = Object.fromEntries((["heA", "heB", "descanso"] as const).filter((k) => tentou || form[k].trim()).map((k) => [k, dados.erros[k]]));
  const lidos = lerDepartamentos(deps);
  // Um nome repetido diz-se logo; o que falta só depois de tentar criar
  const errosDe = (d: DepForm): ErrosDep => {
    const e = lidos.erros[d.chave];
    return { orcamento: e.orcamento, nome: tentou || d.nome.trim() ? e.nome : undefined };
  };

  const mexer = (chave: number, f: (d: DepForm) => DepForm) => setDeps((ds) => ds.map((d) => (d.chave === chave ? f(d) : d)));
  const juntar = (nome: string) => setDeps((ds) => [...ds, { chave: proxima.current++, nome, orcamento: "", lugares: [lugarVazio()] }]);
  const usados = new Set(deps.map((d) => chaveNome(d.nome)));
  const habituais = equipaHabitual(pessoas, form, deps.flatMap((d) => d.lugares.map((l) => l.nome)));
  const nLugares = deps.reduce((s, d) => s + d.lugares.length, 0);
  const falta = !dados.dados || !lidos.departamentos;

  const criar = async () => {
    setTentou(true);
    if (!dados.dados || !lidos.departamentos) return irAoPrimeiroErro();
    const nova = { ...dados.dados, departamentos: lidos.departamentos };
    await acao.correr(async () => {
      const id = await repo.criar(nova);
      const falta = ficha.dados && faltavaNaFicha(ficha.dados, nova);
      // Se não der, a produção já está criada: o NIF volta a pedir-se na seguinte
      if (falta) await repo.gravarProdutora(falta).catch(() => {});
      void ficha.recarregar();
      router.replace(rotas.producao(id) as any); // o "Voltar" de lá vai para a lista, não para aqui
    });
  };

  return (
    <Pagina maxWidth={860}>
      <Cabecalho titulo="Nova produção" subtitulo="Estes dados seguem já preenchidos para a folha de cada técnico." voltarPara={rotas.producoes} />

      <RotuloSecao texto="A produção" />
      <Cartao>
        <CamposDados form={form} mudar={mudar} erros={tentou ? dados.erros : {}} foco={largo} />
        {!!dados.dados && <P fraco style={{ marginTop: 14 }}>Datas: {fmtPeriodo(form.inicio, form.fim)}</P>}
      </Cartao>

      <RotuloSecao texto="Logótipos (opcional)" />
      <Cartao>
        <EscolherLogos logos={form.logos} mudar={(f) => setForm((x) => ({ ...x, logos: f(x.logos) }))} />
      </Cartao>

      <RotuloSecao texto="Acordo desta produção" />
      <Cartao style={{ gap: 14 }}>
        <P fraco>São as horas combinadas para esta produção, e as folhas dos técnicos seguem-nas. Os salários e as taxas continuam a ser os de cada técnico.</P>
        <CamposAcordo form={form} mudar={mudar} erros={errosAcordo} />
        {repetiu && <P fraco>São as horas da tua última produção, «{ultima.nome}». Confirma se nesta são as mesmas.</P>}
      </Cartao>

      <RotuloSecao texto="Departamentos e lugares" />
      <P fraco style={{ marginBottom: 12 }}>
        Um lugar por técnico, cada um com o seu convite. Os nomes e as funções podem ficar em branco. O orçamento é opcional e só tu o vês.
      </P>
      <View style={{ gap: 12 }}>
        {deps.map((d) => (
          <CartaoDepartamento
            key={d.chave}
            dep={d}
            erros={errosDe(d)}
            mudar={(f) => mexer(d.chave, f)}
            tirar={() => setDeps((ds) => ds.filter((x) => x.chave !== d.chave))}
            equipa={habituais}
            produtora={form.produtora}
          />
        ))}
      </View>
      <Cartao style={{ marginTop: deps.length ? 12 : 0, gap: 10, borderStyle: "dashed" }}>
        <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{deps.length ? "Juntar outro departamento" : "Escolhe os departamentos"}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {DEPARTAMENTOS_SUGERIDOS.filter((n) => !usados.has(chaveNome(n))).map((n) => (
            <BotaoJuntar key={n} texto={n} onPress={() => juntar(n)} />
          ))}
          <BotaoJuntar texto="Outro" tracejado onPress={() => juntar("")} />
        </View>
      </Cartao>

      <View style={{ marginTop: 26, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 18, gap: 14 }}>
        <P>
          {nLugares
            ? nLugares === 1
              ? "Vais criar 1 lugar, com o seu convite. A seguir, é só mandar o link à pessoa."
              : `Vais criar ${nLugares} lugares, cada um com o seu convite. A seguir, é só mandar o link a cada pessoa.`
            : "Ainda sem lugares. Podes criar a produção assim e juntá-los depois."}
        </P>
        {tentou && falta && <Aviso tom="erro" texto="Falta corrigir o que está assinalado a vermelho." />}
        {!!acao.erro && <Aviso tom="erro" titulo="A produção não ficou criada" texto={`${acao.erro} O que escreveste continua aqui.`} />}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Botao titulo="Criar produção" icone="checkmark" larguraToda={!largo} ocupado={acao.ocupado} onPress={criar} />
          <Botao titulo="Cancelar" tipo="contorno" larguraToda={!largo} onPress={() => voltar(rotas.producoes)} />
        </View>
      </View>
    </Pagina>
  );
}

function CartaoDepartamento({ dep: d, erros, mudar, tirar, equipa, produtora }: { dep: DepForm; erros: ErrosDep; mudar: (f: (d: DepForm) => DepForm) => void; tirar: () => void; equipa: PessoaHabitual[]; produtora: string }) {
  const { COLORS } = useTheme();
  return (
    <Cartao style={{ gap: 14 }}>
      <Fila>
        <Campo rotulo="Departamento" valor={d.nome} mudar={(nome) => mudar((x) => ({ ...x, nome }))} erro={erros.nome} maximo={60} foco={!d.nome} />
        <Campo rotulo="Orçamento (opcional)" sufixo="€" teclado="decimal" valor={d.orcamento} mudar={(orcamento) => mudar((x) => ({ ...x, orcamento }))} erro={erros.orcamento} />
      </Fila>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Contador valor={d.lugares.length} mudar={(n) => mudar((x) => ({ ...x, lugares: comLugares(x.lugares, n) }))} />
        <Pressable
          onPress={tirar}
          accessibilityRole="button"
          accessibilityLabel={`Tirar o departamento ${d.nome}`.trim()}
          hitSlop={6}
          style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6 })}
        >
          <Ionicons name="trash-outline" size={16} color={COLORS.sub} />
          <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>Tirar departamento</Text>
        </Pressable>
      </View>
      <ListaLugares lugares={d.lugares} mudar={(lugares) => mudar((x) => ({ ...x, lugares }))} />
      <EquipaHabitual
        equipa={equipa}
        departamento={d.nome}
        produtora={produtora}
        escolher={(p) => mudar((x) => ({ ...x, lugares: comPessoa(x.lugares, { nome: p.nome, funcao: p.funcao }) }))}
      />
    </Cartao>
  );
}
