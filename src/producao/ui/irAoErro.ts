// src/producao/ui/irAoErro.ts
//
// Depois de carregar em "Criar" ou "Guardar" com algo por corrigir, leva a pessoa
// ao primeiro campo assinalado: num formulário comprido o erro ficava fora do
// ecrã e parecia que o botão não fazia nada. Só na web; na app o aviso junto ao
// botão diz que falta alguma coisa.

/** O que um campo com erro leva (data-erro="1"), para se encontrar aqui. */
export const marcaErro = (erro: unknown): object => (erro ? { dataSet: { erro: "1" } } : {});

export function irAoPrimeiroErro(): void {
  if (typeof document === "undefined") return;
  // Só depois de o ecrã se desenhar com os erros
  setTimeout(() => {
    const campos = Array.from(document.querySelectorAll<HTMLElement>('[data-erro="1"]'));
    // Um ecrã que ficou por trás continua no documento, sem tamanho
    const campo = campos.find((x) => x.getClientRects().length > 0);
    if (!campo) return;
    campo.scrollIntoView({ block: "center", behavior: "smooth" });
    campo.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
  }, 60);
}
