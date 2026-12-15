// "Limpar projeto": a folha volta ao princípio, mas continua a ser da mesma
// pessoa. Um sítio só para a lista de projetos e para o ecrã da folha.
//
// Até 15/12/2026 apagava também o nome, o NIF e o IBAN da folha, que não
// voltavam sozinhos: a folha seguinte saía para a produtora sem dados de
// pagamento. Agora ficam, como já ficavam as tarifas. Fica também a Segurança
// Social (cinema), que vem do perfil e não da região.
//
// Numa folha de cinema, a semana seguinte e a recuperação entre semanas
// apagam-se: com a data antiga, a folha limpa cobrava 54 h de recuperação
// (6750 €) que ninguém tinha feito.
import dayjs from "dayjs";
import { semExemplo } from "./exemploMarca";
import { fimNovoDiaDe } from "./novoDia";

export function folhaLimpa<P extends object>(
  p: P,
  o: { descricao: string; fiscal: object; hoje?: dayjs.Dayjs }
): P {
  const hoje = o.hoje ?? dayjs();
  const q = p as { fiscal?: { SS_percent?: number } };
  const ss = q.fiscal?.SS_percent;
  return {
    ...semExemplo(p), // limpar a folha de exemplo é começar uma a sério
    projeto: {
      filme: "",
      produtora: "",
      nifProdutora: "",
      semana: "",
      mes: hoje.month() + 1,
      ano: hoje.year(),
    },
    notas: "",
    condicoes: "",
    // Impostos voltam à predefinição da app (Região Fiscal), não a 0/0
    fiscal: { ...o.fiscal, ...(ss != null ? { SS_percent: ss } : {}), nota: "" },
    cinema: undefined,
    dias: [
      {
        descricao: o.descricao,
        data: hoje.format("YYYY-MM-DD"),
        continuo: false,
        inicio: "08:00",
        refeicaoTrabalho: "00:00",
        jantarTrabalho: "00:00",
        fim: fimNovoDiaDe(p) ?? "18:00",
        meioDia: false,
        tempoTransporteMin: 0,
        diaSemTrabalho: false,
      },
    ],
  } as P;
}
