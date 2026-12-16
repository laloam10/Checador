/**
 * Vacaciones (LFT arts. 76 a 81, texto vigente con la reforma DOF 27-12-2022, "vacaciones dignas").
 *
 * - Art. 76: con más de un año de servicios, 12 días laborables; aumenta 2 por año hasta 20
 *   (quinto año) y, a partir del sexto, 2 más por cada 5 años de servicios.
 * - Art. 78: al menos 12 días continuos del total; el resto, como lo decida la persona.
 * - Art. 81: deben concederse dentro de los 6 meses siguientes a cada aniversario, y el patrón
 *   entrega una constancia anual con la antigüedad, los días y la fecha en que deben disfrutarse.
 * - Art. 784 fr. X: en juicio, el patrón prueba el disfrute y pago de las vacaciones.
 *
 * Interpretaciones (packages/jornada/README.md, 15): los días se cuentan en días laborables de la
 * persona (sin su descanso semanal ni los descansos obligatorios del art. 74); los días tomados se
 * aplican al periodo más antiguo con días pendientes; los que se toman antes del aniversario son
 * un anticipo del periodo siguiente. Checador no calcula el pago ni la prima vacacional (art. 80).
 */
import { descansoObligatorioDe } from "./festivos";
import { pasoRotacion } from "./rotacion";
import type { Horario } from "./horario";
import { diaSemana, fechaAMinutos, sumarDias } from "./tiempo";
import type { FechaLocal } from "./tipos";

/** Días de vacaciones que corresponden al cumplir `anioServicio` años (art. 76). */
export function diasVacacionesDelAnio(anioServicio: number): number {
  if (!Number.isInteger(anioServicio) || anioServicio < 1) throw new RangeError(`Año de servicio inválido: ${anioServicio}`);
  if (anioServicio <= 5) return 10 + 2 * anioServicio;
  return 20 + 2 * Math.ceil((anioServicio - 5) / 5);
}

const dos = (n: number) => String(n).padStart(2, "0");

/** La misma fecha `meses` después; si ese día no existe (29 de febrero, 31), el último del mes. */
export function sumarMeses(fecha: FechaLocal, meses: number): FechaLocal {
  fechaAMinutos(fecha);
  const [a, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + meses;
  const anio = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${dos(mes)}-${dos(Math.min(d, ultimo))}`;
}

/** Descanso obligatorio del art. 74; antes de 2026 el calendario no está cargado y no se descuenta. */
function esFestivo(fecha: FechaLocal): boolean {
  return Number(fecha.slice(0, 4)) >= 2026 && descansoObligatorioDe(fecha) !== null;
}

export interface DatosLaborables {
  /** Horario asignado; sin horario (o sin horario fijo), todos los días salvo los descansos son laborables. */
  horario: Pick<Horario, "dias"> | null;
  /** 0 = domingo. */
  diaDescanso: number;
  diasDescansoAdicionales?: readonly number[];
  /** Rotación semanal: el horario de cada fecha es el de su semana (sustituye a `horario`). */
  rotacion?: { inicio: FechaLocal; horarios: readonly (Pick<Horario, "dias"> | null)[] } | null;
}

/** Si la persona trabaja normalmente ese día: no es su descanso, ni un descanso obligatorio, y su horario lo incluye. */
export function esDiaLaborable(fecha: FechaLocal, d: DatosLaborables): boolean {
  const dow = diaSemana(fecha);
  if (dow === d.diaDescanso || d.diasDescansoAdicionales?.includes(dow)) return false;
  if (esFestivo(fecha)) return false;
  const horario = d.rotacion ? d.rotacion.horarios[pasoRotacion(d.rotacion, fecha)] ?? null : d.horario;
  return horario ? horario.dias[String(dow)] !== undefined : true;
}

/** Días laborables de la persona entre dos fechas, ambas incluidas. */
export function diasLaborablesEntre(desde: FechaLocal, hasta: FechaLocal, d: DatosLaborables): FechaLocal[] {
  if (hasta < desde) throw new RangeError("La fecha final es anterior a la inicial.");
  const dias: FechaLocal[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    if (esDiaLaborable(f, d)) dias.push(f);
    if (dias.length > 400) throw new RangeError("Periodo demasiado largo.");
  }
  return dias;
}

export interface PeriodoVacacional {
  /** 1 = al cumplir el primer año. */
  anioServicio: number;
  /** Fecha en que se cumple el año de servicios. */
  aniversario: FechaLocal;
  /** Fecha límite para concederlas (art. 81): 6 meses después del aniversario. */
  limite: FechaLocal;
  dias: number;
  tomados: number;
  pendientes: number;
  /** Ya se cumplió el año. Si es false, es el periodo en curso y lo tomado es un anticipo. */
  ganado: boolean;
  /** Pasó la fecha límite con días pendientes. */
  fueraDePlazo: boolean;
}

export interface VacacionesTomadas {
  /** Fecha en que empezaron (para el orden). */
  desde: FechaLocal;
  dias: number;
}

export interface VacacionesPrevias {
  /** Año de servicio al que corresponden los días ya disfrutados antes de usar Checador. */
  anioServicio: number;
  dias: number;
}

export interface SaldoVacaciones {
  periodos: PeriodoVacacional[];
  /** Días ganados que aún no se toman (sin restar anticipos). */
  pendientes: number;
  /** Días tomados por adelantado del periodo en curso. */
  anticipados: number;
  /** Próximo aniversario y los días que dará. */
  proximo: { aniversario: FechaLocal; dias: number; anioServicio: number };
}

/**
 * Saldo de vacaciones a la fecha `hoy`. Los días previos se aplican a su año de servicio (lo que
 * sobre, al siguiente) y luego los tomados en Checador, en orden, al periodo más antiguo con
 * pendientes. Lo que no cabe en los periodos ganados queda como anticipo del periodo en curso.
 */
export function saldoVacaciones(
  fechaIngreso: FechaLocal,
  hoy: FechaLocal,
  tomadas: readonly VacacionesTomadas[],
  previas: readonly VacacionesPrevias[] = [],
): SaldoVacaciones {
  fechaAMinutos(fechaIngreso);
  fechaAMinutos(hoy);
  const periodos: PeriodoVacacional[] = [];
  for (let k = 1; ; k++) {
    const aniversario = sumarMeses(fechaIngreso, 12 * k);
    const ganado = aniversario <= hoy;
    periodos.push({
      anioServicio: k,
      aniversario,
      limite: sumarMeses(aniversario, 6),
      dias: diasVacacionesDelAnio(k),
      tomados: 0,
      pendientes: 0,
      ganado,
      fueraDePlazo: false,
    });
    if (!ganado) break;
  }

  const aplicar = (dias: number, desde: number) => {
    let resto = dias;
    for (let i = desde; i < periodos.length && resto > 0; i++) {
      const p = periodos[i]!;
      const cabe = i === periodos.length - 1 ? resto : Math.max(0, p.dias - p.tomados);
      const usa = Math.min(cabe, resto);
      p.tomados += usa;
      resto -= usa;
    }
  };
  for (const p of [...previas].sort((a, b) => a.anioServicio - b.anioServicio)) {
    aplicar(p.dias, Math.min(Math.max(p.anioServicio, 1), periodos.length) - 1);
  }
  for (const t of [...tomadas].sort((a, b) => a.desde.localeCompare(b.desde))) aplicar(t.dias, 0);

  for (const p of periodos) {
    p.pendientes = Math.max(0, p.dias - p.tomados);
    p.fueraDePlazo = p.ganado && p.pendientes > 0 && hoy > p.limite;
  }
  const enCurso = periodos.at(-1)!;
  return {
    periodos,
    pendientes: periodos.filter((p) => p.ganado).reduce((s, p) => s + p.pendientes, 0),
    anticipados: enCurso.tomados,
    proximo: { aniversario: enCurso.aniversario, dias: enCurso.dias, anioServicio: enCurso.anioServicio },
  };
}
