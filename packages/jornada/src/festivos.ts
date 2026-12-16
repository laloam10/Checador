/**
 * Días de descanso obligatorio (art. 74 LFT, texto vigente con la reforma DOF 30-09-2024 a la
 * fr. VII). Trabajarlos se paga con salario doble por el servicio prestado, además del salario
 * del día (art. 75, 3.er párr.).
 *
 * La misma regla está en SQL (`public.descanso_obligatorio`, migración
 * 20261216000001_festivos_y_aviso_sin_entrada.sql) para que el aviso de "no ha checado" no
 * salga en un festivo. Si cambias una, cambia la otra: las pruebas de ambas usan las mismas
 * fechas de 2027 a 2030.
 */
import { diaSemana, fechaAMinutos, minutosAFecha } from "./tiempo";
import type { FechaLocal } from "./tipos";

export interface DescansoObligatorio {
  fecha: FechaLocal;
  /** Para mostrar: "1 de enero", "Jornada electoral federal"... */
  motivo: string;
  fundamento: string;
}

const MIN_POR_DIA = 24 * 60;
const dos = (n: number) => String(n).padStart(2, "0");
const fechaDeAnio = (anio: number, mes: number, dia: number): FechaLocal => `${anio}-${dos(mes)}-${dos(dia)}`;

/** n-ésimo día de la semana `dow` (0 = domingo) del mes; n = 1 es el primero. */
function enesimo(anio: number, mes: number, dow: number, n: number): FechaLocal {
  const primero = fechaDeAnio(anio, mes, 1);
  const desfase = (dow - diaSemana(primero) + 7) % 7;
  return minutosAFecha(fechaAMinutos(primero) + (desfase + 7 * (n - 1)) * MIN_POR_DIA);
}

/**
 * Descansos obligatorios del año, en orden.
 *
 * - Fr. VII: la transmisión del Poder Ejecutivo Federal es el 1 de octubre cada seis años
 *   desde 2024 (2030, 2036...).
 * - Fr. IX: solo la jornada electoral federal ordinaria, el primer domingo de junio cada tres
 *   años desde 2024 (2027, 2030...), que es no laborable en todo el país (LGIPE art. 22). Las
 *   elecciones locales que no coinciden con la federal dependen de cada entidad y no se
 *   incluyen (ver packages/jornada/README.md, interpretaciones).
 */
export function descansosObligatorios(anio: number): DescansoObligatorio[] {
  if (!Number.isInteger(anio) || anio < 2026) throw new RangeError(`Año fuera de rango: ${anio}`);
  const f = (fecha: FechaLocal, motivo: string, fraccion: string): DescansoObligatorio => ({
    fecha,
    motivo,
    fundamento: `LFT art. 74 fr. ${fraccion}`,
  });
  const lista = [
    f(fechaDeAnio(anio, 1, 1), "1 de enero", "I"),
    f(enesimo(anio, 2, 1, 1), "Día de la Constitución (5 de febrero)", "II"),
    f(enesimo(anio, 3, 1, 3), "Natalicio de Benito Juárez (21 de marzo)", "III"),
    f(fechaDeAnio(anio, 5, 1), "Día del Trabajo (1 de mayo)", "IV"),
    f(fechaDeAnio(anio, 9, 16), "Día de la Independencia (16 de septiembre)", "V"),
    f(enesimo(anio, 11, 1, 3), "Día de la Revolución (20 de noviembre)", "VI"),
    f(fechaDeAnio(anio, 12, 25), "Navidad (25 de diciembre)", "VIII"),
  ];
  if ((anio - 2024) % 6 === 0) {
    lista.push(f(fechaDeAnio(anio, 10, 1), "Transmisión del Poder Ejecutivo Federal (1 de octubre)", "VII"));
  }
  if ((anio - 2024) % 3 === 0) {
    lista.push({
      fecha: enesimo(anio, 6, 0, 1),
      motivo: "Jornada electoral federal",
      fundamento: "LFT art. 74 fr. IX; LGIPE art. 22",
    });
  }
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** El descanso obligatorio de esa fecha, o null si es un día común. */
export function descansoObligatorioDe(fecha: FechaLocal): DescansoObligatorio | null {
  fechaAMinutos(fecha); // valida el formato
  return descansosObligatorios(Number(fecha.slice(0, 4))).find((d) => d.fecha === fecha) ?? null;
}
