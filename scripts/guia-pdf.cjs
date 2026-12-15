// Imprime la guía rápida exportada (docs/publicar/guia-rapida-checador.html, ver scripts/guia-html.mjs) a PDF tamaño carta:
// muestra Android e iPhone a la vez y abre todos los desplegables. Uso: node scripts/guia-pdf.cjs docs/publicar/guia-rapida-checador.html docs/publicar/guia-rapida-checador.pdf
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto("file://" + path.resolve(process.argv[2]), { waitUntil: "networkidle" });
  await p.addStyleTag({ content: `
    .guia-pestanas, .guia-radio { display: none !important; }
    .guia-lista-android, .guia-lista-iphone, .guia-nota-android, .guia-nota-iphone { display: block !important; }
    .guia-lista-android::before { content: "Android"; }
    .guia-lista-iphone::before { content: "iPhone"; }
    .guia-lista-android::before, .guia-lista-iphone::before { display: block; font-weight: 700; font-size: 1.05em; margin: 0 0 .4em; }
    li, .guia-nota, details, .guia-precios, .guia-precios-tramos { break-inside: avoid; }
    .guia-seccion { break-after: avoid; }
    #precios { break-before: page; }
    details > summary::after, details > summary svg { display: none !important; }
  ` });
  await p.evaluate(() => { document.querySelectorAll("details").forEach((d) => (d.open = true)); return document.fonts.ready; });
  await p.pdf({ path: process.argv[3], format: "Letter", printBackground: true, margin: { top: "14mm", bottom: "14mm", left: "12mm", right: "12mm" } });
  await b.close();
})();
