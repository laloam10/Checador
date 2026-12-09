// Prueba de «Tu conformidad» en Mis registros: la fecha desde la que se puede confirmar la semana en curso
// y el aviso de semanas terminadas sin revisar, con enlace a cada una (mis_semanas_por_revisar).
// Requisitos: app y Supabase local (con Mailpit), psql y semilla.sql cargada.
// Uso: node apps/web/e2e/conformidad-pendientes.e2e.mjs
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const APP = process.env.APP_URL ?? "http://127.0.0.1:3000";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const DB_URL = process.env.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const EMPRESA = "aaaaaaaa-0000-0000-0000-000000000001";
const CENTRO = "aaaaaaaa-0000-0000-0000-000000000002";
const sufijo = Date.now().toString(36);
const CORREO = `pendientes.${sufijo}@ejemplo.mx`;
const sql = (q) => execFileSync("psql", [DB_URL, "-XtAc", q], { encoding: "utf8" }).trim();
const paso = (t) => console.log(`✓ ${t}`);

// Una persona nueva con checadas en la semana de hace dos semanas (terminada y sin revisar).
const idT = sql(`insert into trabajadores (empresa_id, centro_trabajo_id, nombre, email, numero_empleado, fecha_ingreso, dia_descanso)
  values ('${EMPRESA}', '${CENTRO}', 'Pendientes ${sufijo}', '${CORREO}', 'P${sufijo.slice(-4)}', '2026-01-05', 0) returning id`).split("\n")[0];
const LUNES = sql(`select (date_trunc('week', now() at time zone 'America/Mexico_City')::date - 14)::text`);
sql(`insert into eventos (empresa_id, trabajador_id, tipo, origen, motivo, hora_efectiva) values
  ('${EMPRESA}', '${idT}', 'entrada', 'panel', 'Prueba de semanas por revisar', ('${LUNES}'::date + time '09:00') at time zone 'America/Mexico_City'),
  ('${EMPRESA}', '${idT}', 'salida', 'panel', 'Prueba de semanas por revisar', ('${LUNES}'::date + time '17:00') at time zone 'America/Mexico_City')`);

const browser = await chromium.launch();
const p = await (await browser.newContext({ ...devices["iPhone 13"], locale: "es-MX" })).newPage();
try {
  await p.goto(`${APP}/entrar`);
  const desde = Date.now() - 1000;
  await p.getByLabel("Tu correo").fill(CORREO);
  await p.getByRole("button", { name: "Enviarme un código" }).click();
  let codigo;
  for (let i = 0; i < 40 && !codigo; i++) {
    const { messages = [] } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${CORREO}`)}`)).json();
    const m = messages.find((x) => Date.parse(x.Created) >= desde);
    if (m) codigo = /\b(\d{6})\b/.exec((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()).Text)?.[1];
    if (!codigo) await new Promise((r) => setTimeout(r, 500));
  }
  await p.getByLabel("Código").fill(codigo);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/entrar"));

  await p.goto(`${APP}/registros`);
  await p.getByText(/Podrás revisar y confirmar esta semana a partir del lunes \d+ de \w+\./).waitFor();
  paso("la semana en curso dice desde qué lunes se puede confirmar");
  await p.getByText("Tienes 1 semana por revisar").waitFor();
  await p.locator(".semanas-pendientes").getByRole("link").click();
  await p.waitForURL(`${APP}/registros?semana=${LUNES}`);
  await p.getByRole("button", { name: "Estoy de acuerdo con mis registros" }).click();
  await p.getByText(/Diste tu conformidad el/).waitFor();
  paso("el aviso lleva a la semana sin revisar y ahí se confirma");
  await p.goto(`${APP}/registros`);
  await p.getByRole("heading", { name: "Tu conformidad" }).waitFor();
  if (await p.getByText(/semanas? por revisar/).count()) throw new Error("La semana confirmada sigue como pendiente");
  paso("ya confirmada, deja de aparecer como pendiente");
  console.log("\nPrueba de semanas por revisar: OK");
} catch (e) {
  await p.screenshot({ path: "e2e-fallo-pendientes.png", fullPage: true }).catch(() => {});
  console.error("\nFALLÓ:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
