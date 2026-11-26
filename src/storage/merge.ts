// Edição feita sobre uma versão que entretanto ficou velha.
//
// O ecrã do projeto guarda em memória a versão que carregou (projectRef). Se a
// app ficar no fundo (a PWA no Dock do Mac, por exemplo), o sync descarrega a
// versão mais recente do outro aparelho para o armazenamento, mas o ecrã não
// dá por isso. A primeira tecla que o utilizador carregar gravaria a versão
// VELHA inteira com um carimbo novo — e o outro aparelho perdia o título, as
// horas, tudo o que tinha feito entretanto (os italianos, 12/10/2026).
//
// Aqui aplica-se só o que o utilizador mudou AGORA (as chaves de topo que
// diferem entre a versão carregada e a editada) por cima da versão guardada.
// Módulo puro, para se testar. Os carimbos aceitam ISO (storage) ou número
// (o tipo antigo de models/), porque os dois ProjectState ainda coexistem.
type Carimbado = { updatedAt?: string | number };

const ts = (v?: string | number) => {
  if (typeof v === "number") return v;
  const n = Date.parse(v || "");
  return Number.isFinite(n) ? n : 0;
};

/** A versão guardada é mais recente do que a que o ecrã carregou? */
export function guardadoMaisRecente(carregado: Carimbado, guardado: Carimbado | null | undefined): boolean {
  return !!guardado && ts(guardado.updatedAt) > ts(carregado.updatedAt);
}

// Duas linhas iguais em TUDO, sem depender da ordem das chaves nem de chaves a
// undefined: a cópia do ecrã passa pelo loadProject, que mete o jantar e o
// transporte à frente das outras chaves, e a do armazenamento não.
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) o[k] = canon(x);
    }
    return o;
  }
  return v;
}
const igual = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/**
 * Onde está, na lista guardada, a linha que o ecrã tinha no índice `i`: no
 * mesmo sítio, se lá continua igual; senão a igual a ela (entrou ou saiu uma
 * linha antes) — havendo várias iguais em TUDO (gémeas: um dia duplicado), a
 * primeira que ainda não foi usada (`usadas`): é indiferente qual, são iguais,
 * e desistir levava a lista velha inteira e tirava da folha o dia que o
 * registo rápido acrescentou; senão a ÚNICA com a mesma data (o outro lado
 * mexeu nela). -1 = não se sabe qual é (desapareceu, ou há várias com a data).
 */
function ondeEsta(linha: any, i: number, guardadas: readonly any[], usadas: ReadonlySet<number>): number {
  if (i < guardadas.length && !usadas.has(i) && igual(guardadas[i], linha)) return i;
  const indices = (serve: (g: any) => boolean) => guardadas.map((g, j) => (serve(g) ? j : -1)).filter((j) => j >= 0);
  const iguais = indices((g) => igual(g, linha));
  if (iguais.length) return iguais.find((j) => !usadas.has(j)) ?? -1;
  const data = linha?.data;
  if (!data) return -1;
  const comData = indices((g) => g?.data === data);
  return comData.length === 1 ? comData[0] : -1;
}

/**
 * O editor só mudou CÉLULAS (a lista dele tem o tamanho de sempre) e a lista
 * guardada tem outro tamanho: o registo rápido (/hoje) ou outro aparelho
 * acrescentou ou tirou um dia entretanto. Parte-se da lista GUARDADA e
 * troca-se só cada linha que o editor mudou, no sítio onde ela agora está.
 * null = uma das linhas mudadas não se encontra (ou duas iam dar à mesma).
 */
function juntarCelulas(a: readonly any[], e: readonly any[], g: readonly any[]): any[] | null {
  const out = [...g];
  const usadas = new Set<number>();
  for (let i = 0; i < e.length; i++) {
    if (JSON.stringify(a[i]) === JSON.stringify(e[i])) continue;
    const alvo = ondeEsta(a[i], i, g, usadas);
    if (alvo < 0 || usadas.has(alvo)) return null;
    usadas.add(alvo);
    out[alvo] = e[i];
  }
  return out;
}

/**
 * `anterior` = o que o ecrã tinha; `editado` = o mesmo com a edição de agora;
 * `guardado` = o que está no armazenamento (mais recente). Devolve `guardado`
 * com as chaves que mudaram entre `anterior` e `editado` por cima.
 */
export function aplicarEdicaoSobre<T extends Record<string, any>>(anterior: T, editado: T, guardado: T): T {
  const out: Record<string, any> = { ...guardado };
  const chaves = new Set([...Object.keys(anterior), ...Object.keys(editado)]);
  for (const k of chaves) {
    if (k === "updatedAt" || k === "id") continue;
    if (JSON.stringify(anterior[k]) === JSON.stringify(editado[k])) continue;
    // Os DIAS juntam-se linha a linha: mudar a data de UM dia num ecrã com a
    // cópia velha repunha TODOS os dias dessa cópia por cima dos que o outro
    // aparelho tinha mudado ("mudas o primeiro dia e ele muda os outros").
    // Só se foi O EDITOR a mudar a forma da lista (dias acrescentados ou
    // removidos nele) é que vai a lista toda, que aí não há linha a linha que
    // faça sentido.
    const a = anterior[k], e = editado[k], g = guardado[k];
    if (k === "dias" && Array.isArray(a) && Array.isArray(e) && Array.isArray(g) && a.length === e.length) {
      if (g.length === e.length) {
        out[k] = e.map((row: any, i: number) => (JSON.stringify(a[i]) !== JSON.stringify(row) ? row : g[i]));
        continue;
      }
      // A lista GUARDADA é que mudou de tamanho: o dia que o registo rápido
      // (/hoje) acrescentou com a Entrada de hoje não pode sair da folha por
      // se ter mexido numa célula de outro dia num editor com a cópia velha
      // (ia a lista velha inteira, carimbada de novo, e subia para a cloud).
      const juntas = juntarCelulas(a, e, g);
      if (juntas) {
        out[k] = juntas;
        continue;
      }
    }
    out[k] = editado[k];
  }
  return out as T;
}
