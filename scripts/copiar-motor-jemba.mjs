// Copia el cálculo de jornada y tiempo extra (packages/jornada) al sitio de jemba.mx
// (repositorio laloam10/nucleo-ia), para la calculadora gratis de tiempo extra.
//
// Así la calculadora usa exactamente las mismas reglas que la app (arts. 59 a 68 y 73 a 75
// de la LFT y transitorios). Si cambia alguno de estos archivos, vuelve a correr el script y
// publica el sitio.
//
// Uso: node scripts/copiar-motor-jemba.mjs ../nucleo-ia
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const destinoRepo = process.argv[2];
if (!destinoRepo) {
  console.error("Uso: node scripts/copiar-motor-jemba.mjs <carpeta de nucleo-ia>");
  process.exit(1);
}
const destino = join(resolve(destinoRepo), "lib", "jornada");
const ARCHIVOS = ["tipos.ts", "limites.ts", "tiempo.ts", "festivos.ts", "calculo.ts"];
const commit = execSync("git rev-parse --short HEAD", { cwd: raiz }).toString().trim();
const cabecera = (archivo) =>
  `// COPIA GENERADA: no editar aquí. Original: laloam10/checador, packages/jornada/src/${archivo}\n` +
  `// (commit ${commit}). Para actualizarla: node scripts/copiar-motor-jemba.mjs <esta carpeta>.\n\n`;

mkdirSync(destino, { recursive: true });
for (const a of ARCHIVOS) {
  writeFileSync(join(destino, a), cabecera(a) + readFileSync(join(raiz, "packages/jornada/src", a), "utf8"));
}
writeFileSync(
  join(destino, "index.ts"),
  cabecera("index.ts") +
    ARCHIVOS.map((a) => `export * from "./${a.replace(/\.ts$/, "")}";`).join("\n") +
    "\n",
);
console.log(`Motor copiado a ${destino} (commit ${commit}).`);
