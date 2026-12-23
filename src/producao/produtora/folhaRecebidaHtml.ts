// src/producao/produtora/folhaRecebidaHtml.ts
//
// A folha de horas que um técnico enviou, como a produtora a vê: o desenho da
// app (buildPdfHtml) com os dias recalculados pelo motor, na língua, na região e
// com as condições do técnico. Só leitura.
//
// A folha foi escrita por OUTRA pessoa: folhaSegura deixa só o que uma folha pode
// ter e buildPdfHtml escapa os textos. No ecrã abre-se num <iframe
// sandbox="allow-scripts"> sem allow-same-origin, por isso o script de baixo não
// conta com nada da página de fora.
import { calcProject } from "../../calc/project";
import { buildPdfHtml, type PdfTabela } from "../../export/buildPdfHtml";
import de from "../../i18n/de.json";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import fr from "../../i18n/fr.json";
import it from "../../i18n/it.json";
import nl from "../../i18n/nl.json";
import pl from "../../i18n/pl.json";
import ptBR from "../../i18n/pt-BR.json";
import pt from "../../i18n/pt.json";
import { caixasComAcordo } from "../condicoesAcordo";
import { folhaSegura } from "../folhaSegura";
import type { Envio } from "../tipos";

const TEXTOS: Record<string, { tax_disclaimer: string }> = { pt, "pt-BR": ptBR, en, es, fr, de, it, nl, pl };
/** O aviso fiscal vai na língua da folha, que pode não ser a de quem a lê. */
const avisoFiscal = (idioma: string) => (TEXTOS[idioma] ?? TEXTOS[idioma.slice(0, 2)] ?? pt).tax_disclaimer;

/** Encolhe a folha até caber na largura da moldura: o mesmo ajuste do ecrã do
 *  projeto (app/projects/[id].tsx). Aqui as margens são pequenas, o corpo alarga
 *  com a tabela dos dias (no telefone a coluna TOTAL ficava rente à borda) e o
 *  link da marca não leva a lado nenhum: abria o site dentro da moldura. */
const AJUSTE = `<style>@media screen { body { box-sizing: border-box; width: fit-content; min-width: 100%; margin: 0; padding: 12px; } a { pointer-events: none; } }</style>
<script>
(function(){
  function fit(){
    document.documentElement.style.zoom = '1';
    var w = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    var z = w > 0 ? Math.min(1, window.innerWidth / w) : 1;
    document.documentElement.style.zoom = String(z);
    // Com zoom pequeno (telefone) a folha refaz o layout e fica uns px mais
    // larga do que a medida a 100% — a coluna TOTAL ficava cortada. Corrige.
    for (var i = 0; i < 3; i++) {
      var sw = document.documentElement.scrollWidth;
      if (!(sw > window.innerWidth + 1)) break;
      z = z * window.innerWidth / sw;
      document.documentElement.style.zoom = String(z);
    }
  }
  document.addEventListener('DOMContentLoaded', function(){ fit(); setTimeout(fit, 60); setTimeout(fit, 300); });
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function(){ setTimeout(fit, 250); });
  fit(); setTimeout(fit, 60);
})();
</script>`;

/** `pdf` = para exportar; `ecra` = a mesma folha, ajustada à largura da moldura. */
export function folhaRecebidaHtml(e: Envio): { pdf: string; ecra: string } {
  const f = folhaSegura(e.folha);
  const idioma = f.idioma ?? "pt";
  const c = calcProject({ formato: f.formato, dias: f.dias, tabela: f.tabela, fiscal: f.fiscal });
  const pdf = buildPdfHtml(
    f.perfil, f.projeto, f.dias, c.calc, c.totais, f.tabela as PdfTabela, f.notas,
    idioma, f.regiao?.toLowerCase() ?? "pt", f.moeda ?? "EUR", avisoFiscal(idioma), f.condicoes,
    { fiscal: f.fiscal, condTitulo: f.condTitulo, condBoxes: caixasComAcordo(f, e.regras), semMarca: f.semMarca, emitidoEm: e.enviadoEm }
  );
  return { pdf, ecra: pdf.replace("</body>", () => `${AJUSTE}</body>`) };
}
