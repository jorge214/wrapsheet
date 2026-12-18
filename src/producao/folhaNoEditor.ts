// src/producao/folhaNoEditor.ts
//
// A folha do editor (buildEditableSheetHtml) quando é de uma produção:
//   • aprovada ou paga → só para ver: os mesmos números no mesmo sítio, sem
//     campos nem botões;
//   • ligada e ainda aberta → os dados que vêm da produção (filme, produtora,
//     NIF e período) não se escrevem à mão: são os que seguem no envio.
//
// Mexe-se no HTML já feito, e não em buildPdfHtml.ts, para o editor de todas as
// outras folhas continuar exatamente igual. As funções servem também para as
// LINHAS que a app manda à folha aberta (__wsSetRows), que não têm <head>.

/** Campos do projeto que, numa folha ligada, são da produção */
export const CAMPOS_DA_PRODUCAO: ReadonlySet<string> = new Set(["filme", "produtora", "nifProdutora", "semana"]);

const CSS_FECHADA =
  "<style>.ei{pointer-events:none!important}.ei:empty::before{content:''!important}.addDayBar,.rowBtns{display:none!important}</style>";
const CSS_PRODUCAO = "<style>.ei.daProducao{pointer-events:none;color:#55585f}</style>";

const comEstilo = (html: string, css: string) => html.replace("</head>", `${css}</head>`);

/** Só para ver: nada se escreve, não há botões de dias. */
export const folhaSoParaVer = (html: string): string =>
  comEstilo(
    html
      .replace(/contenteditable="true"/g, 'contenteditable="false"')
      .replace(/<input class="ei/g, '<input readonly tabindex="-1" class="ei'),
    CSS_FECHADA
  );

/** Os campos da produção ficam à vista mas não se escrevem. */
export const folhaComDadosDaProducao = (html: string): string =>
  comEstilo(
    html.replace(
      /<span class="ei" contenteditable="true"([^>]* data-k="projeto" data-f="(\w+)")/g,
      (tudo, resto: string, campo: string) => (CAMPOS_DA_PRODUCAO.has(campo) ? `<span class="ei daProducao" contenteditable="false"${resto}` : tudo)
    ),
    CSS_PRODUCAO
  );
