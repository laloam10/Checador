// Genera las piezas de la campaña de lanzamiento de Checador (Meta: Facebook e Instagram) a partir de las
// capturas del manual (empresa de ejemplo, sin datos reales). Uso: node docs/marketing/anuncios/generar.cjs
// Salida: PNG en apps/web/public/anuncios/. Sin promesas de "cumplimiento garantizado" (CLAUDE.md).
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");

const IMG = path.join(__dirname, "../../manual/fuente/img");
const FUENTES = path.join(__dirname, "../../manual/fuente/fuentes");
// Salida: apps/web/public/anuncios/, que la app sirve sin sesión para que Meta descargue las imágenes.
const SALIDA = path.join(__dirname, "../../../apps/web/public/anuncios");
// Publicaciones orgánicas (Instagram y Facebook de Jemba): no se sirven desde la app.
const REDES = path.join(__dirname, "../redes");
const ICONO = path.join(__dirname, "../../../apps/web/public/icon-512.png");
const url = (p) => "file://" + p;

const css = `
@font-face { font-family: "Space Grotesk"; src: url(${url(FUENTES + "/space-grotesk-latin-400-normal.woff2")}); font-weight: 400; }
@font-face { font-family: "Inter"; src: url(${url(FUENTES + "/inter-latin-400-normal.woff2")}); font-weight: 400; }
@font-face { font-family: "Inter"; src: url(${url(FUENTES + "/inter-latin-600-normal.woff2")}); font-weight: 600; }
@font-face { font-family: "Inter"; src: url(${url(FUENTES + "/inter-latin-700-normal.woff2")}); font-weight: 700; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: var(--w); height: var(--h); overflow: hidden; font-family: Inter, sans-serif; color: #eaf2d6;
  background: radial-gradient(900px 700px at 85% 110%, rgba(200,230,0,.18), transparent 65%), #0a2103; }
.pieza { position: relative; width: 100%; height: 100%; padding: var(--pad); display: flex; flex-direction: column; }
.foto { position: absolute; inset: 0; background-size: cover; background-position: center; }
.foto::after { content: ""; position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(10,33,3,.94) 0%, rgba(10,33,3,.82) 30%, rgba(10,33,3,.25) 55%, rgba(10,33,3,.05) 68%, rgba(10,33,3,.7) 100%); }
.pieza.con-foto > *:not(.foto) { position: relative; }
.pieza.con-foto .visual { position: static; }
body[style*="--w:1080px;--h:1080px"] .foto::after { background: linear-gradient(180deg, rgba(10,33,3,.95) 0%, rgba(10,33,3,.85) 34%, rgba(10,33,3,.35) 62%, rgba(10,33,3,.55) 100%); }
.pieza.con-foto .tel, .pieza.con-foto .tab, .pieza.con-foto .precio, .pieza.con-foto .numero, .pieza.con-foto .tabla, .pieza.con-foto .sello { position: absolute; }
.pieza.abajo .foto::after { background: linear-gradient(180deg, rgba(10,33,3,.7) 0%, rgba(10,33,3,.05) 22%, rgba(10,33,3,.15) 45%, rgba(10,33,3,.9) 70%, rgba(10,33,3,.97) 100%) !important; }
.marca { display: flex; align-items: center; gap: 18px; font-family: "Space Grotesk"; font-weight: 600; font-size: 40px; color: #fff; }
.marca img { width: 64px; height: 64px; border-radius: 16px; }
.marca small { display: block; font-size: 18px; letter-spacing: .14em; color: #9db08a; font-weight: 500; }
.ceja { margin-top: 44px; font-family: "Space Grotesk"; font-size: 24px; letter-spacing: .16em; color: #c8e600; font-weight: 600; }
h1 { margin-top: 16px; font-family: "Space Grotesk"; font-weight: 700; font-synthesis: weight; font-size: var(--h1); line-height: 1.04; letter-spacing: -.02em; color: #fff; }
h1 em { font-style: normal; color: #c8e600; }
.sub { margin-top: 22px; font-size: var(--sub); line-height: 1.35; color: #c9d6b4; max-width: 92%; }
.visual { flex: 1; position: relative; margin-top: 36px; }
.tel { position: absolute; border-radius: 46px; border: 10px solid #1c3a12; background: #1c3a12; overflow: hidden;
  box-shadow: 0 40px 80px -20px rgba(0,0,0,.6), 0 0 0 2px #2c4f20; }
.tel img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: var(--pos, top); }
.tab { position: absolute; border-radius: 30px; border: 12px solid #1c3a12; overflow: hidden; box-shadow: 0 40px 80px -20px rgba(0,0,0,.6), 0 0 0 2px #2c4f20; }
.tab img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
.precio { position: absolute; background: #c8e600; color: #0a2103; border-radius: 22px; padding: 22px 28px; font-family: "Space Grotesk"; }
.precio b { display: block; font-weight: 700; font-synthesis: weight; font-size: 64px; line-height: 1; letter-spacing: -.02em; }
.precio span { display: block; font-size: 22px; font-weight: 600; margin-top: 6px; }
.precio small { display: block; font-size: 16px; font-weight: 500; opacity: .75; margin-top: 4px; }
.vinetas { list-style: none; display: grid; gap: 16px; margin-top: 30px; }
.vinetas li { display: flex; gap: 16px; align-items: flex-start; font-size: 30px; line-height: 1.3; color: #eaf2d6; }
.vinetas li::before { content: ""; flex: none; width: 34px; height: 34px; margin-top: 3px; border-radius: 50%;
  background: #c8e600 url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M5 12.5l4.5 4.5L19 7.5' fill='none' stroke='%230a2103' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/></svg>") center/22px no-repeat; }
.pie { margin-top: auto; padding-top: 24px; font-size: 18px; color: #7f9670; }
.numero { position: absolute; top: var(--pad); right: var(--pad); font-family: "Space Grotesk"; font-size: 22px; color: #7f9670; letter-spacing: .1em; }
.grande { font-size: 96px; }
.nota { margin-top: 36px; padding: 26px 30px; border-left: 6px solid #c8e600; background: rgba(200,230,0,.08); border-radius: 0 18px 18px 0; font-size: 34px; line-height: 1.35; color: #eaf2d6; }
.cita { margin-top: auto; padding-top: 30px; font-size: 24px; color: #9db08a; letter-spacing: .02em; }
.anios { margin-top: 40px; display: grid; gap: 14px; }
.anios div { display: flex; align-items: center; gap: 24px; font-family: "Space Grotesk"; font-size: 34px; color: #c9d6b4; }
.anios span { width: 110px; }
.anios i { display: block; height: 54px; border-radius: 12px; background: #2c4f20; }
.anios b { font-weight: 700; font-synthesis: weight; color: #fff; }
.anios div.ahora i { background: #c8e600; }
.anios div.ahora { color: #fff; }
.tabla { position: absolute; background: rgba(10,33,3,.9); border: 2px solid #2c4f20; border-radius: 26px; padding: 26px 30px; font-family: "Space Grotesk"; box-shadow: 0 40px 80px -20px rgba(0,0,0,.6); }
.tabla div { display: flex; justify-content: space-between; gap: 48px; font-size: 30px; color: #c9d6b4; padding: 10px 0; border-bottom: 1px solid #2c4f20; }
.tabla div:last-of-type { border-bottom: 0; }
.tabla div b { color: #fff; font-weight: 700; font-synthesis: weight; }
.tabla div.destacado { color: #0a2103; background: #c8e600; border-radius: 14px; margin: 4px -14px; padding: 12px 14px; border: 0; }
.tabla div.destacado b { color: #0a2103; }
.tabla small { display: block; margin-top: 12px; font-size: 18px; color: #9db08a; font-family: Inter; }
.sello { position: absolute; background: #c8e600; color: #0a2103; border-radius: 18px; padding: 16px 22px; font-family: "Space Grotesk"; font-weight: 700; font-synthesis: weight; font-size: 26px; line-height: 1.2; }
`;

const foto = (archivo) => `<div class="foto" style="background-image:url(${url(path.join(__dirname, "fondos", archivo))})"></div>`;
const existe = (archivo) => fs.existsSync(path.join(__dirname, "fondos", archivo));
const marca = `<div class="marca"><img src="${url(ICONO)}"><div>checador<small>POR JEMBA</small></div></div>`;
const tel = (img, estilo, pos = "top") => `<div class="tel" style="${estilo};--pos:${pos}"><img src="${url(IMG + "/" + img)}"></div>`;
const tab = (img, estilo) => `<div class="tab" style="${estilo}"><img src="${url(IMG + "/" + img)}"></div>`;
const precio = (estilo) => `<div class="precio" style="${estilo}"><b>$180</b><span>al mes · hasta 5 personas</span><small>Más IVA · 14 días de prueba</small></div>`;

const FORMATOS = {
  "4x5": { w: 1080, h: 1350, pad: 72, h1: 76, sub: 32 },
  "9x16": { w: 1080, h: 1920, pad: 84, h1: 88, sub: 36 },
  "1x1": { w: 1080, h: 1080, pad: 72, h1: 72, sub: 30 },
};

// Todas las piezas llevan un fondo fotográfico de fondos/ (generado con nano banana pro en KIE AI; personas y
// negocios ficticios, sin marcas). Encima van las capturas reales de la app y el texto, para que nada lo invente la IA.
const pieza = (fondo, contenido, clase = "") => `<div class="pieza con-foto ${clase}">${foto(fondo)}${marca}${contenido}</div>`;
const piezas = [
  // Anuncio 1: la ley (oficina contable)
  ...["4x5", "9x16"].map((f) => ({ archivo: `1-ley-${f}.png`, formato: f, html: pieza(`1-ley-${f}.jpg`, `
      <div class="ceja">REGISTRO ELECTRÓNICO DE JORNADA</div>
      <h1>La ley ya pide registrar la jornada de <em>tu personal.</em></h1>
      <p class="sub">Art. 132, fr. XXXIV de la LFT. Con Checador tu equipo checa desde su celular o en una tableta, y tú ves horas y tiempo extra al momento.</p>
      ${tel("13-app-trabajando.png", f === "4x5" ? "right:64px;bottom:64px;width:280px;height:540px" : "right:72px;bottom:400px;width:340px;height:660px")}
      ${precio(f === "4x5" ? "left:72px;bottom:72px" : "left:84px;bottom:420px")}`) })),
  // Anuncio 3: respaldo (gasolinera)
  ...["4x5", "9x16"].map((f) => ({ archivo: `3-respaldo-${f}.png`, formato: f, html: pieza(`3-respaldo-${f}.jpg`, `
      <div class="ceja">TU PERSONAL CONFIRMA SUS HORAS</div>
      <h1>Cada semana, <em>de acuerdo</em> las dos partes.</h1>
      <ul class="vinetas" style="max-width:${f === "4x5" ? 620 : 900}px">
        <li>Registros que no se pueden alterar</li>
        <li>Acuerdo de registro firmado por ambos</li>
        <li>Objeciones atendidas a tiempo</li>
      </ul>
      ${tel("14-app-registros.png", f === "4x5" ? "right:64px;bottom:64px;width:280px;height:500px" : "right:72px;bottom:400px;width:340px;height:640px", "bottom")}
      ${precio(f === "4x5" ? "left:72px;bottom:72px" : "left:84px;bottom:420px")}`) })),
  // Anuncio 4: precio (cocina de fonda). Cifras de apps/web/lib/precios.ts (tramos del 2026-12-02), más IVA.
  { archivo: "4-precio-4x5.png", formato: "4x5", html: pieza("4-precio-4x5.jpg", `
      <div class="ceja">PRECIO CLARO, SIN SALTOS DE PLAN</div>
      <h1>20 personas por <em>$460</em> al mes.</h1>
      <p class="sub">Más IVA. Pagas por persona, en tramos: sin brincos de plan. Nada que comprar ni instalar.</p>
      <div class="tabla" style="left:72px;bottom:72px;width:470px">
        <div><span>Hasta 5 personas</span><b>$180</b></div>
        <div><span>10 personas</span><b>$280</b></div>
        <div class="destacado"><span>20 personas</span><b>$460</b></div>
        <div><span>50 personas</span><b>$940</b></div>
        <small>Al mes, más IVA · 14 días de prueba</small>
      </div>`) },
  // Anuncio 5: prueba (oficina de la dueña). Fundamento: LFT arts. 784 fr. VIII y 804 (docs/analisis-legal.md §5.2).
  // Sin amenazas de multas: el argumento es tener con qué demostrar la jornada.
  { archivo: "5-prueba-4x5.png", formato: "4x5", html: pieza("5-prueba-4x5.jpg", `
      <div class="ceja">SI UN DÍA HAY UNA DIFERENCIA</div>
      <h1>Tu trabajador confirma sus horas cada semana. <em>Nada se borra.</em></h1>
      <p class="sub">En un juicio laboral, al patrón le toca probar la jornada (art. 784, fr. VIII de la LFT). Ten registros que tu propio personal revisó.</p>
      ${tel("14-app-registros.png", "left:72px;bottom:64px;width:290px;height:520px", "bottom")}
      <div class="sello" style="left:400px;bottom:72px;max-width:300px">Una corrección es un registro nuevo: el original se queda.</div>`) },
  // Anuncio 2: carrusel 1:1
  { archivo: "2-carrusel-1.png", formato: "1x1", html: pieza("2-carrusel-1.jpg", `<div class="numero">1 / 4</div>
      <div style="margin:auto 0 0">
        <div class="ceja" style="margin-top:0">¿TODAVÍA ASÍ?</div>
        <h1 style="font-size:96px">¿Lista en papel o reloj checador?</h1>
        <p class="sub" style="font-size:32px;margin-top:24px">Firmas que se olvidan, horas que nadie suma y un aparato que se descompone.</p>
        <div class="pie" style="margin-top:22px;padding-top:0;font-size:24px;color:#c8e600">Desliza →</div>
      </div>`, "abajo") },
  { archivo: "2-carrusel-2.png", formato: "1x1", html: pieza("2-carrusel-2.jpg", `<div class="numero">2 / 4</div>
      <h1 style="margin-top:44px;max-width:600px">Tu personal checa desde <em>su celular.</em></h1>
      <p class="sub" style="max-width:560px">Entrada, pausa y salida en un toque. La hora la pone el sistema, no el teléfono.</p>
      ${tel("13-app-trabajando.png", "right:64px;bottom:-120px;width:300px;height:620px")}`) },
  { archivo: "2-carrusel-3.png", formato: "1x1", html: pieza("2-carrusel-3.jpg", `<div class="numero">3 / 4</div>
      <h1 style="margin-top:44px;max-width:600px">¿Sin celular? Una <em>tableta</em> en tu negocio.</h1>
      <p class="sub" style="max-width:540px">Cada quien checa con su número de empleado y su PIN.</p>
      ${tab("18-kiosco-acciones.png", "right:56px;bottom:56px;width:380px;height:500px")}`) },
  { archivo: "2-carrusel-4.png", formato: "1x1", html: pieza("2-carrusel-4.jpg", `<div class="numero">4 / 4</div>
      <h1 style="margin-top:44px">Nada que comprar <em>ni instalar.</em></h1>
      <ul class="vinetas" style="margin-top:24px">
        <li>Horas y tiempo extra calculados</li>
        <li>Exporta tus registros para una inspección</li>
      </ul>
      ${precio("right:72px;bottom:72px")}`) },
];

// Publicaciones orgánicas (sin foto, 4:5). Fundamento: docs/analisis-legal.md §2 y §3 (texto verificado de la LFT y
// transitorios del decreto DOF 01-05-2026). Sin amenazas de multas.
const lisa = (contenido, n) => `<div class="pieza" style="--h1:92px;--sub:38px">${marca}${n ? `<div class="numero">${n}</div>` : ""}${contenido}</div>`;
const publicaciones = [
  { archivo: "ley-1.png", html: lisa(`
      <div style="margin:auto 0">
        <div class="ceja" style="margin-top:0">REFORMA A LA LFT · DOF 01-05-2026</div>
        <h1 style="font-size:92px">Registro electrónico de jornada: <em>lo que tu negocio debe saber.</em></h1>
        <p class="sub">Cuatro puntos, en un minuto.</p>
        <div class="pie" style="margin-top:40px;padding-top:0;font-size:26px;color:#c8e600">Desliza →</div>
      </div>`, "1 / 5") },
  { archivo: "ley-2.png", html: lisa(`
      <div class="ceja">1 · QUÉ PIDE LA LEY</div>
      <h1>Registrar <em>de forma electrónica</em> la entrada y la salida de cada persona.</h1>
      <p class="sub">Y entregar ese registro a la autoridad cuando lo pida.</p>
      <div class="nota">No exige reloj checador ni huella: pide un registro electrónico.</div>
      <div class="cita">LFT, art. 132, fr. XXXIV</div>`, "2 / 5") },
  { archivo: "ley-3.png", html: lisa(`
      <div class="ceja">2 · DESDE CUÁNDO</div>
      <h1 style="font-size:110px"><em>1 de enero de 2027.</em></h1>
      <p class="sub">Ese día entran en vigor las reglas de la Secretaría del Trabajo que definen quién está obligado y quién no.</p>
      <div class="nota">Si tienes personal, conviene empezar a registrar antes y no el último día.</div>
      <div class="cita">Decreto DOF 01-05-2026, transitorio quinto</div>`, "3 / 5") },
  { archivo: "ley-4.png", html: lisa(`
      <div class="ceja">3 · LO MÁS IMPORTANTE</div>
      <h1>Si lo acuerdan las dos partes, el registro <em>hace prueba plena.</em></h1>
      <p class="sub">La ley dice que el contenido del registro hace prueba plena si se acredita que lo acordaron la persona trabajadora y quien la emplea.</p>
      <div class="nota">Un registro que nadie firmó ni revisó vale mucho menos.</div>
      <div class="cita">LFT, art. 132, fr. XXXIV, último párrafo</div>`, "4 / 5") },
  { archivo: "ley-5.png", html: lisa(`
      <div class="ceja">4 · CÓMO LO RESUELVE CHECADOR</div>
      <h1>Acuerdo firmado, confirmación semanal y <em>nada se borra.</em></h1>
      <ul class="vinetas" style="max-width:600px">
        <li>Tu personal checa desde su celular o en una tableta</li>
        <li>Cada semana revisa y confirma sus horas</li>
        <li>Tú ves horas y tiempo extra al momento</li>
      </ul>
      ${tel("13-app-trabajando.png", "right:72px;bottom:64px;width:300px;height:560px")}
      ${precio("left:72px;bottom:72px")}`, "5 / 5") },
  { archivo: "jornada-40.png", html: lisa(`
      <div class="ceja">LA JORNADA BAJA CADA AÑO</div>
      <h1>De 48 a <em>40 horas</em> a la semana.</h1>
      <p class="sub">Cada 1 de enero baja el máximo de la jornada ordinaria.</p>
      <div class="anios">
        <div><span>2026</span><i style="width:576px"></i><b>48 h</b></div>
        <div class="ahora"><span>2027</span><i style="width:552px"></i><b>46 h</b></div>
        <div><span>2028</span><i style="width:528px"></i><b>44 h</b></div>
        <div><span>2029</span><i style="width:504px"></i><b>42 h</b></div>
        <div><span>2030</span><i style="width:480px"></i><b>40 h</b></div>
      </div>
      <div class="nota" style="margin-top:44px">Checador calcula jornada y tiempo extra con el límite de cada año.</div>
      <div class="cita">LFT, art. 59; decreto DOF 01-05-2026, transitorio segundo</div>`) },
];
for (const p of publicaciones) Object.assign(p, { formato: "4x5", archivo: "redes-" + p.archivo, dir: REDES });
piezas.push(...publicaciones);

(async () => {
  const b = await chromium.launch();
  const solo = process.argv.slice(2);
  for (const p of piezas.filter((x) => !solo.length || solo.some((s) => x.archivo.startsWith(s)))) {
    const f = FORMATOS[p.formato];
    const pg = await b.newPage({ viewport: { width: f.w, height: f.h }, deviceScaleFactor: 1 });
    // Archivo local (no setContent): desde about:blank el navegador no carga imágenes ni fuentes file://.
    const temporal = path.join(os.tmpdir(), `checador-anuncio-${process.pid}.html`);
    fs.writeFileSync(temporal, `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><style>${css}</style></head>
      <body style="--w:${f.w}px;--h:${f.h}px;--pad:${f.pad}px;--h1:${f.h1}px;--sub:${f.sub}px">${p.html}</body></html>`);
    await pg.goto(url(temporal), { waitUntil: "networkidle" });
    const rotas = await pg.$$eval("img", (ims) => ims.filter((i) => !i.naturalWidth).map((i) => i.src));
    if (rotas.length) throw new Error(`${p.archivo}: imágenes que no cargan: ${rotas.join(", ")}`);
    await pg.evaluate(() => document.fonts.ready);
    fs.mkdirSync(p.dir || SALIDA, { recursive: true });
    await pg.screenshot({ path: path.join(p.dir || SALIDA, p.archivo) });
    console.log("✓", p.archivo);
    await pg.close();
  }
  await b.close();
})();
