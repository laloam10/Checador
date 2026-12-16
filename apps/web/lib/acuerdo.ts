/**
 * Plantilla del acuerdo de registro electrónico de jornada (LFT art. 132 fr. XXXIV).
 *
 * IMPORTANTE: es una plantilla de referencia. Debe revisarla un abogado laboralista
 * antes de usarse con clientes. Cualquier cambio de redacción debe incrementar
 * PLANTILLA_VERSION para que el panel detecte que los acuerdos firmados quedaron
 * desactualizados.
 *
 * Decisiones de redacción:
 *  - No hay aceptación tácita: el silencio del trabajador NO implica conformidad
 *    (una cláusula así podría considerarse renuncia de derechos, arts. 5 y 33 LFT).
 *  - Se declara qué datos personales se recaban. No hay biometría. La ubicación solo aparece
 *    si el centro de trabajo la activó (y solo para los métodos que la usan).
 *  - El registro original nunca se modifica: las correcciones quedan visibles.
 */

export const PLANTILLA_VERSION = "1";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export interface DatosAcuerdo {
  version: number;
  fecha: string; // YYYY-MM-DD, fecha de generación (hora local del centro)
  empresa: { razonSocial: string; rfc: string | null };
  centro: {
    nombre: string;
    direccion: string | null;
    pausaPuedeSalir: boolean;
    /** Ubicación al checar; sin ella (o apagada), el texto es idéntico al de antes (no desactualiza acuerdos). */
    ubicacion?: { celular: boolean; kiosco: boolean };
    /** QR del kiosco para verificar las checadas del celular; sin él (o apagado), el texto es idéntico al de antes. */
    qr?: boolean;
  };
  trabajador: {
    nombre: string;
    numeroEmpleado: string | null;
    curp: string | null;
    email: string | null;
    /** Celular para checar por WhatsApp; sin él, el texto es idéntico al de antes (no desactualiza acuerdos). */
    telefono?: string | null;
    diaDescanso: number;
    /** Descansos adicionales pactados; si no hay, el texto es idéntico al de antes (no desactualiza acuerdos). */
    diasDescansoAdicionales?: number[];
    jornadaPactadaMin: Record<string, number> | null;
    /**
     * Rotación semanal de horarios (migración 20261221000001_rotaciones.sql): la jornada de cada
     * semana del ciclo, en orden, y el lunes en que empieza la primera. Sin ella, el texto es
     * idéntico al de antes (no desactualiza acuerdos).
     */
    rotacion?: { inicio: string; jornadas: (Record<string, number> | null)[] } | null;
  };
}

/** "; además, la persona trabajadora descansará el sábado" (días adicionales pactados, en orden lunes→domingo). */
function adicionales(dias: number[] | undefined) {
  if (!dias?.length) return "";
  const orden = [...dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => `el ${DIAS[d]}`);
  const lista = orden.length === 1 ? orden[0] : `${orden.slice(0, -1).join(", ")} y ${orden.at(-1)}`;
  return `; además, la persona trabajadora descansará ${lista}, como descanso adicional pactado`;
}

/**
 * Cláusula de ubicación (migración 20261129000001_ubicacion.sql; interpretación 12 de
 * packages/jornada/README.md). Solo para los métodos que la persona usa: celular si tiene
 * correo, kiosco si tiene número de empleado.
 */
function textoUbicacion(d: DatosAcuerdo): string | null {
  const u = d.centro.ubicacion;
  const celular = Boolean(u?.celular && d.trabajador.email);
  const kiosco = Boolean(u?.kiosco && d.trabajador.numeroEmpleado);
  if (!celular && !kiosco) return null;
  const donde = celular && kiosco
    ? "en los registros desde su teléfono celular y desde el kiosco"
    : celular ? "en los registros desde su teléfono celular" : "en los registros desde el kiosco";
  return `Además, ${donde} se registra la ubicación aproximada del dispositivo, únicamente al momento de hacer cada registro, para verificar si se realiza en el centro de trabajo. La ubicación no se usa para seguir a la persona trabajadora en ningún otro momento, no impide hacer el registro cuando no está disponible o cuando la persona no otorga el permiso, y se elimina a los 90 días. No se recaban datos biométricos.`;
}

/**
 * QR del centro (migración 20261217000001_qr_centro.sql; interpretación 14 de
 * packages/jornada/README.md). Solo aplica a los registros desde el celular.
 */
function usaQr(d: DatosAcuerdo): boolean {
  return Boolean(d.centro.qr && d.trabajador.email);
}

function horas(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "lunes: 8 h; martes: 8 h" (en orden lunes→domingo); null si no hay jornada pactada. */
function distribucion(j: Record<string, number> | null | undefined): string | null {
  if (!j || !Object.keys(j).length) return null;
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((dia) => j[String(dia)] != null)
    .map((dia) => `${DIAS[dia]}: ${horas(j[String(dia)]!)}`)
    .join("; ");
}

/**
 * Rotación semanal (art. 58: las partes fijan la duración de la jornada; aquí, una distribución
 * por cada semana del ciclo). Interpretación 16 de packages/jornada/README.md.
 */
function textoRotacion(r: { inicio: string; jornadas: (Record<string, number> | null)[] }): string {
  const semanas = r.jornadas
    .map((j, i) => `semana ${i + 1}, ${distribucion(j) ?? "sin jornada pactada"}`)
    .join("; ");
  return `La persona trabajadora rota de horario cada semana. Las partes acuerdan la siguiente distribución de la jornada ordinaria de cada semana del ciclo (artículo 58 de la Ley Federal del Trabajo), a partir de la semana que inicia el lunes ${fechaLarga(r.inicio)} y repitiéndose en el mismo orden al terminar el ciclo: ${semanas}.`;
}

function fechaLarga(fecha: string) {
  const [a, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  return `${d} de ${meses[m - 1]} de ${a}`;
}

export function generarTextoAcuerdo(d: DatosAcuerdo): string {
  const t = d.trabajador;
  const identificacion = [
    t.numeroEmpleado ? `número de empleado ${t.numeroEmpleado}` : null,
    t.curp ? `CURP ${t.curp}` : null,
  ].filter(Boolean).join(", ");

  const metodos: string[] = [];
  if (t.email) {
    metodos.push(
      `a) Aplicación web en su teléfono celular, a la que accede con el correo electrónico ${t.email} y un código de un solo uso enviado a ese correo.`,
    );
  }
  if (t.email && usaQr(d)) {
    metodos[0] += " Al registrar desde el teléfono, la persona trabajadora puede leer con la aplicación el código QR que muestra el kiosco del centro de trabajo, que cambia cada 30 segundos; el sistema guarda si el código leído era vigente y de su centro de trabajo, como verificación de que el registro se hizo en el lugar. Leer el código es opcional y no impide hacer el registro.";
  }
  if (t.numeroEmpleado) {
    metodos.push(
      `${metodos.length ? "b" : "a"}) Kiosco instalado en el centro de trabajo, con su número de empleado ${t.numeroEmpleado} y un PIN personal, confidencial e intransferible.`,
    );
  }
  if (t.telefono) {
    metodos.push(
      `${"abc"[metodos.length]}) Mensajes de WhatsApp enviados desde su teléfono celular con número ${t.telefono} al número de WhatsApp del sistema, previa activación con un código de un solo uso que le entrega la persona empleadora.`,
    );
  }
  if (!metodos.length) metodos.push("a) Captura en el sistema por parte de la persona empleadora, con el motivo de cada registro.");

  const pactada = distribucion(t.jornadaPactadaMin);

  return `ACUERDO PARA EL REGISTRO ELECTRÓNICO DE LA JORNADA DE TRABAJO
Versión ${d.version} · Plantilla ${PLANTILLA_VERSION} · ${fechaLarga(d.fecha)}

Que celebran, por una parte, ${d.empresa.razonSocial}${d.empresa.rfc ? `, con RFC ${d.empresa.rfc}` : ""}, en lo sucesivo "la persona empleadora", y por la otra, ${t.nombre}${identificacion ? `, con ${identificacion}` : ""}, en lo sucesivo "la persona trabajadora", con fundamento en el artículo 132, fracción XXXIV, de la Ley Federal del Trabajo, respecto del centro de trabajo ${d.centro.nombre}${d.centro.direccion ? `, ubicado en ${d.centro.direccion}` : ""}.

CLÁUSULAS

PRIMERA. Objeto. Las partes acuerdan el método y las reglas para registrar de manera electrónica la jornada laboral de la persona trabajadora, incluido el horario de inicio y de finalización, en términos del artículo 132, fracción XXXIV, de la Ley Federal del Trabajo.

SEGUNDA. Método de registro. La jornada se registrará en el sistema electrónico "Checador" mediante:
${metodos.join("\n")}
Se registran el inicio y el fin de la jornada y de las pausas. La hora de cada registro la fija el servidor del sistema. Cuando un registro se haga sin conexión a internet, se conservarán tanto la hora del dispositivo como la hora en que llegó al servidor, y el registro quedará identificado como hecho sin conexión.

TERCERA. Jornada. ${t.rotacion?.jornadas.length
    ? textoRotacion(t.rotacion)
    : pactada
    ? `Las partes acuerdan la siguiente distribución de la jornada ordinaria (artículo 58 de la Ley Federal del Trabajo): ${pactada}.`
    : "La jornada ordinaria diaria será la prevista en el artículo 61 de la Ley Federal del Trabajo según su tipo (diurna, nocturna o mixta)."} En ningún caso la jornada ordinaria excederá el máximo semanal vigente conforme a la ley y a sus disposiciones transitorias. El día de descanso semanal será el ${DIAS[t.diaDescanso]}${adicionales(t.diasDescansoAdicionales)}.

CUARTA. Pausas. ${d.centro.pausaPuedeSalir
    ? "Durante la pausa para reposo o comida la persona trabajadora puede salir del centro de trabajo; ese tiempo no se computa como jornada."
    : "Durante la pausa para reposo o comida la persona trabajadora no puede salir del centro de trabajo; ese tiempo se computa como tiempo efectivo de la jornada, conforme al artículo 64 de la Ley Federal del Trabajo."}

QUINTA. Tiempo extraordinario. El tiempo que exceda la jornada ordinaria se registrará y se pagará conforme a los artículos 66, 67 y 68 de la Ley Federal del Trabajo.

SEXTA. Correcciones. La persona empleadora podrá registrar correcciones, anulaciones o registros faltantes, siempre indicando el motivo. Ninguna corrección modifica ni elimina el registro original, que se conserva junto con la fecha, la hora y la cuenta de quien hizo la corrección. Las correcciones serán visibles para la persona trabajadora.

SÉPTIMA. Consulta y conformidad. La persona trabajadora puede consultar sus registros en todo momento y manifestar, por cada semana, su conformidad o su objeción. La falta de manifestación no implica conformidad. Una objeción no impide que posteriormente manifieste su conformidad una vez atendida.

OCTAVA. Integridad y conservación. Los registros se almacenan de forma que cualquier alteración posterior sea detectable. Se conservarán al menos durante la relación de trabajo y un año después de su terminación, conforme al artículo 804 de la Ley Federal del Trabajo, y se proporcionarán a la autoridad cuando lo requiera.

NOVENA. Datos personales. Para este registro se tratan: nombre, número de empleado, correo electrónico, ${t.telefono ? "número de teléfono celular, " : ""}horarios registrados y, por cada registro, la dirección IP y el tipo de dispositivo${t.telefono ? " o, en los registros por WhatsApp, el número de teléfono y el identificador del mensaje. Los mensajes de WhatsApp se transmiten por medio de ese servicio, operado por un tercero (Meta Platforms)" : ""}. ${textoUbicacion(d) ?? (usaQr(d) ? "No se recaban datos biométricos ni la ubicación del dispositivo." : "No se recaban datos biométricos ni de ubicación.")}${usaQr(d) ? " En los registros verificados con el código QR del centro se guarda solo el resultado de la verificación; la cámara del teléfono se usa únicamente para leer el código y no se guardan imágenes." : ""} La finalidad es cumplir las obligaciones laborales de la persona empleadora. El tratamiento se rige por el aviso de privacidad de la persona empleadora.

DÉCIMA. Derechos irrenunciables. Nada de lo previsto en este acuerdo implica renuncia de derechos de la persona trabajadora, en términos de los artículos 5 y 33 de la Ley Federal del Trabajo, ni limita las pruebas que pueda ofrecer.

DÉCIMA PRIMERA. Vigencia. Este acuerdo surte efectos a partir de que lo firmen ambas partes y estará vigente hasta que ambas firmen una versión posterior.`;
}

/** Folio corto que se imprime junto al acuerdo (primeros 12 caracteres del SHA-256). */
export function folio(hashHex: string) {
  return hashHex.replace(/^\\x/, "").slice(0, 12);
}
