// Imágenes de la landing del Checador en jemba.mx (repositorio laloam10/nucleo-ia), con el estilo de la campaña de
// Meta: fotos de negocios (nano banana pro en KIE AI; personas y negocios ficticios, sin marcas) y, encima, las
// capturas reales de la app (empresa de ejemplo). Sin texto en la imagen: los títulos van en el HTML.
// Uso: node docs/marketing/landing/generar.cjs <carpeta de salida>   (p. ej. ../nucleo-ia/public/productos/checador/escenas)
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { execFileSync } = require("child_process");

const SALIDA = process.argv[2];
if (!SALIDA) throw new Error("Falta la carpeta de salida");
fs.mkdirSync(SALIDA, { recursive: true });
const IMG = path.join(__dirname, "../../manual/fuente/img");
const ANUNCIOS = path.join(__dirname, "../anuncios/fondos");
const FONDOS = path.join(__dirname, "fondos");
const url = (p) => "file://" + p;

const css = `* { box-sizing: border-box; margin: 0; } body { width: var(--w); height: var(--h); overflow: hidden; background: #0a2103; }
.foto { position: absolute; inset: 0; background-size: cover; background-position: center; }
.foto::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(10,33,3,0) 45%, rgba(10,33,3,.35) 100%); }
.tel, .tab { position: absolute; overflow: hidden; border: 10px solid #1c3a12; background: #1c3a12; box-shadow: 0 40px 80px -20px rgba(0,0,0,.6), 0 0 0 2px #2c4f20; }
.tel { border-radius: 44px; } .tab { border-radius: 30px; border-width: 12px; }
.tel img, .tab img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: var(--pos, top); }`;

const escena = (fondo, disp) => `<div class="foto" style="background-image:url(${url(fondo)})"></div>${disp}`;
const tel = (img, estilo, pos = "top") => `<div class="tel" style="${estilo};--pos:${pos}"><img src="${url(path.join(IMG, img))}"></div>`;
const tab = (img, estilo) => `<div class="tab" style="${estilo}"><img src="${url(path.join(IMG, img))}"></div>`;

// «Así se usa en tu negocio»: foto + pantalla real.
const usos = [
  { archivo: "uso-celular", w: 1080, h: 1080, html: escena(path.join(ANUNCIOS, "2-carrusel-2.jpg"), tel("13-app-trabajando.png", "right:70px;bottom:-60px;width:330px;height:680px")) },
  { archivo: "uso-tableta", w: 1080, h: 1080, html: escena(path.join(ANUNCIOS, "2-carrusel-3.jpg"), tab("18-kiosco-acciones.png", "right:60px;bottom:60px;width:420px;height:560px")) },
  { archivo: "uso-panel", w: 1080, h: 1080, html: escena(path.join(ANUNCIOS, "1-ley-4x5.jpg"), tel("30-panel-celular.png", "right:70px;bottom:-60px;width:330px;height:680px")) },
];
// Mosaico de giros: solo la foto, recortada a 4:3.
const giros = [
  ["giro-oficina", path.join(ANUNCIOS, "1-ley-4x5.jpg"), "center 70%"],
  ["giro-tienda", path.join(ANUNCIOS, "2-carrusel-3.jpg"), "center"],
  ["giro-pasteleria", path.join(ANUNCIOS, "2-carrusel-2.jpg"), "center"],
  ["giro-gasolinera", path.join(ANUNCIOS, "3-respaldo-4x5.jpg"), "center 60%"],
  ["giro-panaderia", path.join(ANUNCIOS, "2-carrusel-4.jpg"), "center"],
  ["giro-tortilleria", path.join(FONDOS, "giro-tortilleria.jpg"), "center 60%"],
  ["giro-taller", path.join(FONDOS, "giro-taller.jpg"), "center"],
  ["giro-consultorio", path.join(FONDOS, "giro-consultorio.jpg"), "center"],
  ["giro-barberia", path.join(FONDOS, "giro-barberia.jpg"), "center"],
].map(([archivo, fondo, pos]) => ({ archivo, w: 960, h: 720, html: `<div class="foto" style="background-image:url(${url(fondo)});background-position:${pos}"></div>` }));

(async () => {
  const b = await chromium.launch();
  for (const p of [...usos, ...giros]) {
    const pg = await b.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 1 });
    const temporal = path.join(os.tmpdir(), `checador-landing-${process.pid}.html`);
    fs.writeFileSync(temporal, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="--w:${p.w}px;--h:${p.h}px">${p.html}</body></html>`);
    await pg.goto(url(temporal), { waitUntil: "networkidle" });
    const png = path.join(os.tmpdir(), `${p.archivo}.png`);
    await pg.screenshot({ path: png });
    execFileSync("python3", ["-c", `from PIL import Image; Image.open(${JSON.stringify(png)}).convert("RGB").save(${JSON.stringify(path.join(SALIDA, p.archivo + ".webp"))}, "WEBP", quality=80, method=6)`]);
    console.log("✓", p.archivo);
    await pg.close();
  }
  await b.close();
})();
