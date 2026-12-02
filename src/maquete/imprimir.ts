// src/maquete/imprimir.ts
//
// CÓPIA do printFallback de src/export/pdf.web.ts, só para a MAQUETE. A
// maquete não chama o exportPDF nem a api/pdf (que pedem sessão e falam com a
// Vercel): tira o PDF pela impressão do browser ("Guardar como PDF").
//
// Nada aqui toca em window/document/navigator ao carregar o módulo — o
// `expo export` avalia os módulos em Node, sem browser.
import { Platform } from "react-native";

function eIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const ipadDesktop = /Macintosh/.test(ua) && typeof document !== "undefined" && "ontouchend" in document;
  return /iPhone|iPad|iPod/i.test(ua) || ipadDesktop;
}

/** Abre a impressão do browser com o HTML dado (web). Noutras plataformas não faz nada. */
export function imprimirHtml(html: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  if (eIOS()) {
    // iOS Safari: iframe.contentWindow.print() imprime a app, não a folha.
    const printScript =
      '<scr' + 'ipt>window.addEventListener("load",function(){setTimeout(function(){window.print();},400);});<\/scr' + 'ipt>';
    const blob = new Blob([html.replace("</body>", printScript + "</body>")], { type: "text/html; charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) window.location.href = url;
    else setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;border:none;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try { iframe.contentWindow!.print(); } catch (e) { console.error(e); }
    setTimeout(() => { if (document.body.contains(iframe)) document.body.removeChild(iframe); }, 2000);
  }, 700);
}
