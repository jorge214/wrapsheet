// O envio da folha para a cloud, no ecrã da folha (app/projects/[id].tsx), vai
// com atraso: a folha grava a cada tecla e um envio por tecla chegava ao
// servidor por qualquer ordem. Um envio por pausa de escrita (800 ms).
//
// O atraso só se salta quando já NÃO podem vir mais teclas: o ecrã perdeu o
// foco (ficou por baixo de outro — p.ex. o registo rápido) e o editor está
// fechado. Com o editor ainda aberto por cima (no nativo é um Modal: tocar no
// lembrete a meio da escrita abre o /hoje e o editor fica), as teclas
// continuam a chegar — saltar o atraso aí mandava cada tecla sozinha para a
// cloud. Módulo puro, para se testar.

/** Ainda pode vir outra tecla (espera-se pelos 800 ms) ou vai já? */
export function esperaPorMaisTeclas(focado: boolean, editorAberto: boolean): boolean {
  return focado || editorAberto;
}
