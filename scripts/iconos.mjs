// Genera los íconos de la app (apps/web/public/):
//   * Producción: a partir de public/icon.svg (icon-180, icon-192, icon-512 e icon-maskable-512).
//   * Pruebas y local: el mismo reloj sobre fondo mandarina suave con la franja «PRUEBAS» (icon-pruebas.svg
//     e icon-pruebas-*.png), para distinguir la app de pruebas de la productiva en un mismo teléfono.
//     Cuál se usa lo decide lib/ambiente.ts.
// Uso: node scripts/iconos.mjs   (requiere Playwright con Chromium)
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const svg = readFileSync(`${web}public/icon.svg`, "utf8");
// Contenido del ícono sin el fondo redondeado, para las variantes a sangre completa.
const interior = svg.replace(/<rect[^>]*\/>/, "").replace(/^<svg[^>]*>|<\/svg>$/g, "");
const VERDE = "#2F6E10";

function completo(escala) {
  const d = (64 * (1 - escala)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${VERDE}"/><g transform="translate(${d} ${d}) scale(${escala})">${interior}</g></svg>`;
}

// Pruebas: fondo mandarina suave, reloj oscuro con palomita verde y franja «PRUEBAS» de lado a lado.
// `redondeado`: esquinas como el ícono normal; `escala`: zona segura de Android (maskable).
function pruebas({ redondeado = true, escala = 1 } = {}) {
  const y = (v) => 32 + (v - 32) * escala; // acerca al centro en vertical para la zona segura
  const marca = `<g transform="translate(32 ${y(26)}) scale(${0.74 * escala}) translate(-32 -32)">`
    + `<circle cx="32" cy="32" r="19.5" fill="none" stroke="#0A2103" stroke-width="5"/>`
    + `<path d="M32 7.5v5.5" stroke="#0A2103" stroke-width="5" stroke-linecap="round"/>`
    + `<path d="M23.5 32.5l6 6 11.5-13" fill="none" stroke="#2F6E10" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  const franja = `<rect x="0" y="${y(45)}" width="64" height="${12 * escala}" fill="#0A2103"/>`
    + `<text x="32" y="${y(54.2)}" text-anchor="middle" font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900" `
    + `font-size="${9 * escala}" letter-spacing="0.4" fill="#FFE8CC">PRUEBAS</text>`;
  const contenido = `<rect width="64" height="64" fill="#F7B98B"/>${marca}${franja}`;
  return redondeado
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><clipPath id="r"><rect width="64" height="64" rx="16"/></clipPath><g clip-path="url(#r)">${contenido}</g></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${contenido}</svg>`;
}

writeFileSync(`${web}public/icon-pruebas.svg`, pruebas() + "\n");
console.log("✓ icon-pruebas.svg");

const variantes = [
  // iOS redondea por su cuenta y no admite transparencia: fondo completo.
  { archivo: "icon-180.png", tamano: 180, html: completo(1) },
  { archivo: "icon-192.png", tamano: 192, html: svg },
  { archivo: "icon-512.png", tamano: 512, html: svg },
  // Android recorta con su propia forma: la marca dentro de la zona segura (80 %).
  { archivo: "icon-maskable-512.png", tamano: 512, html: completo(0.8) },
  { archivo: "icon-pruebas-180.png", tamano: 180, html: pruebas({ redondeado: false }) },
  { archivo: "icon-pruebas-192.png", tamano: 192, html: pruebas() },
  { archivo: "icon-pruebas-512.png", tamano: 512, html: pruebas() },
  { archivo: "icon-pruebas-maskable-512.png", tamano: 512, html: pruebas({ redondeado: false, escala: 0.8 }) },
];

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
for (const v of variantes) {
  await pagina.setViewportSize({ width: v.tamano, height: v.tamano });
  await pagina.setContent(`<html><body style="margin:0;background:transparent">${v.html.replace("<svg ", `<svg width="${v.tamano}" height="${v.tamano}" `)}</body></html>`);
  await pagina.screenshot({ path: `${web}public/${v.archivo}`, omitBackground: true });
  console.log("✓", v.archivo);
}
await navegador.close();
