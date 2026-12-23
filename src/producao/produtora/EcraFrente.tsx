// src/producao/produtora/EcraFrente.tsx  (?id=&dep=)
//
// A folha da frente: o custo da equipa, o orçado contra o real e uma linha por
// técnico, da produção inteira ou de um departamento. Daqui saem o PDF e o mapa
// para o contabilista. Todos os números vêm de frente.ts.
import { useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { useAcao, useLeitura, useProducao } from "../contexto";
import { fmtPeriodo, periodosDaProducao } from "../datas";
import { desvioParcial, dizFaltam, frenteDaProducao, frenteDoDepartamento, temForaDasDatas, type FrenteDepartamento, type FrenteProducao, type OrcadoReal, type TotaisFrente } from "../frente";
import type { Producao } from "../tipos";
import { Aviso, Botao, Cabecalho, Carregar, Cartao, COR, CustoEquipa, dinheiro, Escolhas, ir, OrcadoRealLinha, Pagina, RotuloSecao } from "../ui/pecas";
import { NaoExiste, P, PaginaSemDados, quantos, umParam } from "./comum";
import { csvDoContabilista, excelDoContabilista, pdfDaFrente, pdfDoContabilista } from "./exportar";
import { separarPorCorrigir, TabelaFrente } from "./tabelaFrente";

export function EcraFrente() {
  const { repo } = useProducao();
  const params = useLocalSearchParams();
  const id = umParam(params.id);
  const leitura = useLeitura(() => (id ? repo.ver(id) : Promise.resolve(null)), id);
  if (leitura.dados) return <Frente p={leitura.dados} depInicial={umParam(params.dep)} />;
  return (
    <PaginaSemDados titulo="Folha da frente">
      <Carregar leitura={leitura} naoExiste={<NaoExiste titulo="Esta produção não existe" texto="Foi apagada, ou o link não está completo." />}>
        {() => null}
      </Carregar>
    </PaginaSemDados>
  );
}

const TUDO = "";

function Frente({ p, depInicial }: { p: Producao; depInicial: string }) {
  const { rotas, maquete } = useProducao();
  const [depEscolhido, setDep] = useState(depInicial);
  const [semana, setSemana] = useState(TUDO);
  const acao = useAcao();
  const semanas = periodosDaProducao(p);
  const periodo = semanas.find((s) => s.de === semana);
  // Um departamento tirado entretanto deixa de existir: volta à produção inteira
  const depId = p.departamentos.some((d) => d.id === depEscolhido) ? depEscolhido : undefined;

  const inteira = frenteDaProducao(p, periodo);
  const um = depId ? frenteDoDepartamento(p, depId, periodo) : undefined;
  const blocos = um ? [um] : inteira.blocos;
  const t = um ? um.totais : inteira.totais;
  const { contam, porCorrigir } = separarPorCorrigir(blocos);
  const abrir = (lugarId: string) => ir(rotas.folha(p.id, lugarId));
  const naoConfere = blocos.some((b) => b.linhas.some((l) => l.naoConfere));
  const temFolhas = t.comFolha > 0;

  return (
    <Pagina maxWidth={1480}>
      <Cabecalho
        titulo="Folha da frente"
        subtitulo={`${p.nome} · ${fmtPeriodo(p.inicio, p.fim)}`}
        voltarPara={rotas.producao(p.id)}
        direita={temFolhas && <Botao titulo="Folha da frente em PDF" icone="download-outline" ocupado={acao.ocupado} onPress={() => acao.correr(() => pdfDaFrente(p, { depId, periodo, maquete }))} />}
      />
      <View style={{ gap: 14 }}>
        {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
        {p.departamentos.length > 1 && (
          <Escolhas
            rotulo="Departamento"
            opcoes={[{ valor: TUDO, texto: "Produção inteira" }, ...p.departamentos.map((d) => ({ valor: d.id, texto: d.nome }))]}
            valor={depId ?? TUDO}
            mudar={setDep}
          />
        )}
        {semanas.length > 1 && (
          <Escolhas rotulo="Datas" opcoes={[{ valor: TUDO, texto: "Todas" }, ...semanas.map((s) => ({ valor: s.de, texto: s.rotulo }))]} valor={semana} mudar={setSemana} />
        )}
        {!!periodo && temFolhas && (
          <Aviso
            texto={`Só os dias desta semana. O orçamento é da produção inteira, por isso aqui não se compara. A recuperação entre o último dia e o seguinte só entra na produção inteira.${temForaDasDatas(p) ? " Há folhas com dias ou despesas fora das datas da produção: esses só contam na produção inteira." : ""}`}
          />
        )}

        {!temFolhas ? (
          <Aviso titulo="Ainda não chegou nenhuma folha" texto="A folha da frente enche-se sozinha à medida que os técnicos enviam as folhas deles." />
        ) : (
          <CustoEquipa totais={t} detalhe={um?.departamento} />
        )}
        {temFolhas && <ComESemIva t={t} />}
      </View>

      {temFolhas && !periodo && <Orcado um={um} inteira={inteira} />}

      {blocos.some((b) => b.linhas.length) && (
        <>
          <RotuloSecao texto={um ? um.departamento : "Uma linha por técnico"} />
          <TabelaFrente blocos={contam} total={t} abrir={abrir} />
          {naoConfere && <P fraco style={{ marginTop: 8 }}>* Os totais que o técnico viu ao enviar não são iguais aos que a app calcula agora. Confirma com ele antes de pagar.</P>}
        </>
      )}
      {porCorrigir.length > 0 && (
        <>
          <RotuloSecao texto="Por corrigir (fora dos totais)" />
          <TabelaFrente blocos={porCorrigir} total={null} abrir={abrir} />
        </>
      )}
      {temFolhas && <Contabilista p={p} depId={depId} departamento={um?.departamento} comPeriodo={!!periodo} />}
    </Pagina>
  );
}

/** Quem tem IVA e quem é isento: muda o que se paga ao Estado. */
function ComESemIva({ t }: { t: TotaisFrente }) {
  if (!t.contadas) return null;
  const { comIva: com, semIva: sem } = t;
  return (
    <P fraco>
      {[
        com.folhas && `${quantos(com.folhas, "técnico", "técnicos")} com IVA (base de ${dinheiro(com.base)})`,
        sem.folhas && `${quantos(sem.folhas, "técnico", "técnicos")} sem IVA (base de ${dinheiro(sem.base)})`,
      ].filter(Boolean).join(" · ")}
    </P>
  );
}

// ─── Orçado e real ────────────────────────────────────────────────────────────

function Orcado({ um, inteira }: { um?: FrenteDepartamento; inteira: FrenteProducao }) {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  const o = um ? um.orcado : inteira.orcado;
  const faltam = um ? um.faltam : inteira.faltam;
  if (!o) return null;
  const nota = !um && inteira.orcadoParcial ? "O total só conta os departamentos com orçamento." : undefined;
  if (um || !largo)
    return (
      <>
        <RotuloSecao texto="Orçado e real" />
        <Cartao style={{ gap: 14 }}>
          {!um && inteira.blocos.map((b) => (
            <View key={b.depId} style={{ gap: 4, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 12 }}>
              <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800" }}>{b.departamento}</Text>
              {b.orcado ? <OrcadoRealLinha compacto o={b.orcado} faltam={b.faltam} /> : <P fraco>Sem orçamento. Real: {dinheiro(b.totais.base)}</P>}
            </View>
          ))}
          <View style={{ gap: 4 }}>
            {!um && <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "900" }}>Total</Text>}
            <OrcadoRealLinha o={o} faltam={faltam} nota={nota} />
          </View>
        </Cartao>
      </>
    );
  const celula = (texto: string, i: number, x: { cor?: string; forte?: boolean }) => (
    <Text key={i} style={{ flex: i === 0 ? 1.4 : 1, textAlign: i === 0 ? "left" : "right", color: x.cor ?? COLORS.text, fontSize: 14, fontWeight: x.forte ? "900" : i === 0 ? "800" : "500", fontVariant: ["tabular-nums"] }}>{texto}</Text>
  );
  const linha = (nome: string, real: number, x: OrcadoReal | null, porChegar: number, forte = false) => {
    const parcial = !!x && desvioParcial(x, porChegar);
    const cor = x && x.desvio !== 0 && !parcial ? (x.desvio > 0 ? COR.ambar : COR.verde) : undefined;
    const sinal = x && x.desvio > 0 ? "+" : "";
    return (
      <View key={nome} style={{ flexDirection: "row", gap: 12, paddingVertical: 10, borderTopWidth: forte ? 1.5 : 1, borderTopColor: forte ? COLORS.text : COLORS.border }}>
        {celula(nome, 0, { forte })}
        {celula(x ? dinheiro(x.orcado) : "sem orçamento", 1, { forte, cor: x ? undefined : COLORS.sub })}
        {celula(dinheiro(real), 2, { forte })}
        {celula(!x ? "—" : parcial ? "parcial" : `${sinal}${dinheiro(x.desvio)}`, 3, { forte, cor: x ? cor : COLORS.sub })}
        {celula(parcial ? dizFaltam(porChegar) : x?.desvioPct != null ? `${sinal}${String(x.desvioPct).replace(".", ",")} %` : "—", 4, { forte, cor: x ? cor : COLORS.sub })}
      </View>
    );
  };
  return (
    <>
      <RotuloSecao texto="Orçado e real por departamento" />
      <Cartao style={{ paddingVertical: 4 }}>
        <View style={{ flexDirection: "row", gap: 12, paddingVertical: 10 }}>
          {["Departamento", "Orçado", "Real (sem IVA)", "Desvio", "Desvio em %"].map((x, i) => (
            <Text key={x} style={{ flex: i === 0 ? 1.4 : 1, textAlign: i === 0 ? "left" : "right", color: COLORS.sub, fontSize: 12, fontWeight: "900" }}>{x}</Text>
          ))}
        </View>
        {inteira.blocos.map((b) => linha(b.departamento, b.totais.base, b.orcado, b.faltam))}
        {linha(nota ? "Total com orçamento" : "Total", o.real, o, faltam, true)}
      </Cartao>
      {!!nota && <P fraco style={{ marginTop: 6 }}>{nota} Desvio com + é acima do orçado.</P>}
    </>
  );
}

// ─── Para o contabilista ──────────────────────────────────────────────────────

function Contabilista({ p, depId, departamento, comPeriodo }: { p: Producao; depId?: string; departamento?: string; comPeriodo: boolean }) {
  const { maquete } = useProducao();
  const acao = useAcao();
  return (
    <>
      <RotuloSecao texto="Para o contabilista" />
      <Cartao style={{ gap: 12 }}>
        <P>
          Uma linha por técnico, com NIF, IBAN, base, IVA, retenção, líquido e recibos. {departamento ? `Só ${departamento}.` : "Da produção inteira."}
          {comPeriodo ? " Leva sempre as datas todas, não só a semana escolhida." : ""}
        </P>
        {!!p.dadosApagadosEm && <P fraco>Os dados fiscais já foram apagados: o NIF, a morada e o IBAN saem em branco.</P>}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Botao titulo="Excel" icone="grid-outline" tipo="contorno" onPress={() => excelDoContabilista(p, depId)} />
          <Botao titulo="CSV" icone="document-text-outline" tipo="contorno" onPress={() => csvDoContabilista(p, depId)} />
          <Botao titulo="PDF" icone="download-outline" tipo="contorno" ocupado={acao.ocupado} onPress={() => acao.correr(() => pdfDoContabilista(p, { depId, maquete }))} />
        </View>
        {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
      </Cartao>
    </>
  );
}
