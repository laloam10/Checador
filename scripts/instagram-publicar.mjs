#!/usr/bin/env node
// Publica en el Instagram de Jemba las publicaciones orgánicas de docs/marketing/redes/publicaciones.json con la
// API de Instagram (Graph API de Meta, «content publishing»).
//
// Uso:
//   node scripts/instagram-publicar.mjs --cuenta                 # verifica el token y la cuenta (solo lectura)
//   node scripts/instagram-publicar.mjs <id>                     # ensayo: prepara los contenedores, NO publica
//   node scripts/instagram-publicar.mjs <id> --publicar          # publica (irreversible: queda público)
//
// El token NO vive en el código ni en variables de entorno: es un secreto de red del entorno de Claude Code para
// graph.facebook.com y el proxy lo inyecta en el encabezado Authorization (por eso aquí va un valor de relleno).
// Nunca se usa en la app (CLAUDE.md, Seguridad).
//
// Las imágenes deben estar en una URL pública porque Meta las descarga. Por omisión se usan las del repositorio
// público en GitHub, fijadas al commit actual (hay que haber hecho push). Otra base: IG_BASE_URL=https://...
// Instagram solo acepta JPEG para imágenes: van en docs/marketing/redes/jpg/.
//
// Cada publicación hecha se anota en docs/marketing/redes/publicadas.json y el script se niega a repetirla.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PLAN = path.join(RAIZ, "docs/marketing/redes/publicaciones.json");
const BITACORA = path.join(RAIZ, "docs/marketing/redes/publicadas.json");
const API = "https://graph.facebook.com/v24.0";
const ENCABEZADOS = { Authorization: "Bearer relleno-lo-reemplaza-el-proxy" };

const args = process.argv.slice(2);
const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const cuenta = plan.cuenta_instagram;

async function graph(metodo, ruta, campos) {
  const url = new URL(API + ruta);
  let cuerpo;
  if (metodo === "GET") for (const [k, v] of Object.entries(campos ?? {})) url.searchParams.set(k, v);
  else cuerpo = new URLSearchParams(campos);
  const r = await fetch(url, { method: metodo, headers: ENCABEZADOS, body: cuerpo });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok || datos.error) {
    const e = datos.error ?? {};
    throw new Error(`${metodo} ${ruta}: HTTP ${r.status} ${e.type ?? ""} ${e.code ?? ""}/${e.error_subcode ?? ""} ${e.message ?? JSON.stringify(datos)}`);
  }
  return datos;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Meta procesa cada contenedor de forma asíncrona; solo se publica cuando está FINISHED.
async function esperarContenedor(id) {
  for (let i = 0; i < 30; i++) {
    const { status_code, status } = await graph("GET", `/${id}`, { fields: "status_code,status" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`Contenedor ${id}: ${status_code} ${status ?? ""}`);
    await esperar(4000);
  }
  throw new Error(`Contenedor ${id}: no terminó de procesarse`);
}

function baseUrl() {
  if (process.env.IG_BASE_URL) return process.env.IG_BASE_URL.replace(/\/$/, "");
  const commit = execSync("git rev-parse HEAD", { cwd: RAIZ }).toString().trim();
  const remoto = execSync(`git branch -r --contains ${commit}`, { cwd: RAIZ }).toString().trim();
  if (!remoto) throw new Error("El commit actual no está en GitHub: haz push antes de publicar (Meta descarga las imágenes de ahí).");
  return `https://raw.githubusercontent.com/laloam10/Checador/${commit}`;
}

async function verificarImagenes(urls) {
  for (const u of urls) {
    const r = await fetch(u, { method: "HEAD" });
    const tipo = r.headers.get("content-type") ?? "";
    if (!r.ok || !tipo.startsWith("image/jpeg")) throw new Error(`Imagen no disponible como JPEG público: ${u} (HTTP ${r.status}, ${tipo})`);
  }
}

async function main() {
  if (args[0] === "--cuenta") {
    const c = await graph("GET", `/${cuenta}`, { fields: "username,name,media_count" });
    const limite = await graph("GET", `/${cuenta}/content_publishing_limit`, { fields: "quota_usage,config" });
    console.log("Cuenta:", c, "\nLímite de publicación (24 h):", JSON.stringify(limite.data?.[0] ?? limite));
    return;
  }

  const id = args[0];
  const publicar = args.includes("--publicar");
  const pub = plan.publicaciones.find((p) => p.id === id);
  if (!pub) throw new Error(`No existe la publicación «${id}». Opciones: ${plan.publicaciones.map((p) => p.id).join(", ")}`);

  const bitacora = existsSync(BITACORA) ? JSON.parse(readFileSync(BITACORA, "utf8")) : [];
  if (bitacora.some((b) => b.id === id)) throw new Error(`«${id}» ya se publicó (ver ${path.relative(RAIZ, BITACORA)}). No se repite.`);

  for (const img of pub.imagenes) if (!existsSync(path.join(RAIZ, img))) throw new Error(`Falta el archivo ${img}`);
  const base = baseUrl();
  const urls = pub.imagenes.map((img) => `${base}/${img}`);
  await verificarImagenes(urls);

  let contenedor;
  if (urls.length === 1) {
    ({ id: contenedor } = await graph("POST", `/${cuenta}/media`, { image_url: urls[0], caption: pub.texto }));
  } else {
    const hijos = [];
    for (const u of urls) {
      const { id: h } = await graph("POST", `/${cuenta}/media`, { image_url: u, is_carousel_item: "true" });
      await esperarContenedor(h);
      hijos.push(h);
    }
    ({ id: contenedor } = await graph("POST", `/${cuenta}/media`, { media_type: "CAROUSEL", children: hijos.join(","), caption: pub.texto }));
  }
  await esperarContenedor(contenedor);
  console.log(`✓ Contenedor listo (${urls.length} imagen${urls.length > 1 ? "es" : ""}): ${contenedor}`);

  if (!publicar) {
    console.log("Ensayo: no se publicó. El contenedor caduca solo en 24 h. Para publicar, agrega --publicar.");
    return;
  }

  const { id: medio } = await graph("POST", `/${cuenta}/media_publish`, { creation_id: contenedor });
  const { permalink, timestamp } = await graph("GET", `/${medio}`, { fields: "permalink,timestamp" });
  bitacora.push({ id, medio, permalink, publicada: timestamp });
  writeFileSync(BITACORA, JSON.stringify(bitacora, null, 2) + "\n");
  console.log(`✓ Publicada: ${permalink}`);
}

main().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
