"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { aHoraLocal, localAInstante } from "@checador/jornada";
import { generarTextoAcuerdo } from "@/lib/acuerdo";
import { sincronizarPersonas } from "@/lib/cobro";
import { legalPublicado, versionesLegales } from "@/lib/legal";
import { datosActuales, estadosAcuerdosEmpresa } from "@/lib/acuerdosDatos";
import { trabajadorPorId } from "@/lib/datos";
import { horarioDesdeFormulario } from "@/lib/horarios";
import { rotacionDesdeFormulario } from "@/lib/rotaciones";
import { decodificar, MAX_BYTES, validarImportacion } from "@/lib/importacion";
import { esGestor, requierePanel, ZONAS_MX } from "@/lib/panel";
import { whatsappDisponible } from "@/lib/disponibilidad";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

/**
 * Acciones del panel del empleador. Cada acción es un endpoint público: se
 * vuelve a verificar la sesión, y la autorización final la imponen las
 * políticas RLS y las funciones de la base.
 */

export type Estado = {
  ok: boolean;
  mensaje: string;
  /** Enlace de wa.me y su QR (SVG como data URI) para activar WhatsApp sin dictar el código. */
  activacion?: { enlace: string; qr: string };
} | null;

const ok = (mensaje: string): Estado => ({ ok: true, mensaje });
const fallo = (mensaje: string): Estado => ({ ok: false, mensaje });
const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function traducir(error: { code?: string; message: string }): string {
  if (error.code === "23505") {
    if (error.message.includes("numero_empleado")) return "Ya existe un trabajador con ese número de empleado.";
    if (error.message.includes("email")) return "Ese correo ya está registrado o tiene una invitación pendiente.";
    if (error.message.includes("telefono")) return "Ese celular ya está registrado para otra persona activa.";
    return "Ese registro ya existe.";
  }
  if (error.code === "42501") return "No tienes permiso para hacer esto.";
  if (error.code === "23514") {
    if (error.message.includes("rfc")) return "El RFC no tiene un formato válido.";
    if (error.message.includes("curp")) return "La CURP no tiene un formato válido.";
    if (error.message.includes("telefono")) return "El celular no es válido: escribe los 10 dígitos.";
    if (error.message.includes("email")) return "El correo no tiene un formato válido.";
    return error.message;
  }
  return error.message;
}

const refrescar = () => revalidatePath("/panel", "layout");

// --- Alta de empresa ----------------------------------------------------------

export async function crearEmpresa(_: Estado, fd: FormData): Promise<Estado> {
  const supabase = await crearClienteServidor();
  if (!(await usuarioActual(supabase))) redirect("/entrar?siguiente=/alta-empresa");

  const razon = texto(fd, "razon_social");
  const rfc = texto(fd, "rfc").toUpperCase() || null;
  const centro = texto(fd, "centro") || "Matriz";
  const zona = texto(fd, "zona_horaria") || "America/Mexico_City";
  const pausa = texto(fd, "pausa_puede_salir");
  if (!razon) return fallo("Escribe la razón social o nombre del negocio.");
  if (pausa !== "si" && pausa !== "no") return fallo("Indica si tu personal puede salir del lugar durante la pausa de comida.");
  if (legalPublicado() && fd.get("acepto") !== "on") return fallo("Para crear la empresa, acepta los Términos del servicio y el Aviso de privacidad.");

  const { data: empresaId, error } = await supabase.rpc("crear_empresa", { p_razon_social: razon, p_rfc: rfc });
  if (error) return fallo(traducir(error));
  const [r1, r2] = await Promise.all([
    supabase.from("empresas").update({ zona_horaria: zona }).eq("id", empresaId),
    supabase.from("centros_trabajo").insert({
      empresa_id: empresaId,
      nombre: centro,
      zona_horaria: zona,
      pausa_puede_salir: pausa === "si",
    }),
  ]);
  if (r1.error) return fallo(traducir(r1.error));
  if (r2.error) return fallo(traducir(r2.error));
  // Aceptación de los términos (fecha, cuenta, versiones, IP y navegador). Si fallara, el panel la vuelve a pedir.
  if (legalPublicado()) await registrarAceptacionLegal(supabase, String(empresaId));
  redirect("/panel");
}

/** Registra que el propietario aceptó las versiones vigentes de los términos y el aviso de privacidad. */
async function registrarAceptacionLegal(supabase: Awaited<ReturnType<typeof crearClienteServidor>>, empresaId: string) {
  const v = versionesLegales();
  const { error } = await supabase.rpc("aceptar_documentos_legales", {
    p_empresa: empresaId, p_terminos: v.terminos, p_privacidad: v.privacidad, p_evidencia: await evidenciaAccion(),
  });
  return error;
}

/** Aceptar las versiones vigentes desde el panel (empresas creadas antes o con una versión nueva). */
export async function aceptarDocumentosLegales(_: Estado): Promise<Estado> {
  const ctx = await requierePanel();
  if (ctx.rol !== "propietario") return fallo("Solo el propietario de la cuenta puede aceptarlos.");
  const error = await registrarAceptacionLegal(ctx.supabase, ctx.empresa.id);
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Gracias: quedó registrada tu aceptación.");
}

// --- Centros de trabajo -----------------------------------------------------------

/** Número del formulario, o null si está vacío; NaN si no es número. */
function numeroDe(fd: FormData, campo: string): number | null {
  const v = texto(fd, campo).replace(",", ".");
  return v ? Number(v) : null;
}

export async function guardarCentro(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const id = texto(fd, "id");
  const latitud = numeroDe(fd, "latitud");
  const longitud = numeroDe(fd, "longitud");
  const radio = numeroDe(fd, "radio_m") ?? 150;
  const datos = {
    nombre: texto(fd, "nombre"),
    direccion: texto(fd, "direccion") || null,
    zona_horaria: texto(fd, "zona_horaria") || ctx.empresa.zonaHoraria,
    pausa_puede_salir: fd.get("pausa_puede_salir") === "on",
    // Ubicación al checar (migración 20261129000001_ubicacion.sql): opcional, por centro.
    ubicacion_celular: fd.get("ubicacion_celular") === "on",
    ubicacion_kiosco: fd.get("ubicacion_kiosco") === "on",
    // QR en el kiosco para verificar las checadas del celular (migración 20261217000001_qr_centro.sql).
    qr_kiosco: fd.get("qr_kiosco") === "on",
    latitud,
    longitud,
    radio_m: Math.round(radio),
  };
  if (!datos.nombre) return fallo("El centro necesita un nombre.");
  if ((latitud === null) !== (longitud === null)) return fallo("Captura la latitud y la longitud del centro, o deja las dos vacías.");
  if (latitud !== null && (Number.isNaN(latitud) || latitud < -90 || latitud > 90)) return fallo("La latitud debe estar entre -90 y 90.");
  if (longitud !== null && (Number.isNaN(longitud) || longitud < -180 || longitud > 180)) return fallo("La longitud debe estar entre -180 y 180.");
  if (Number.isNaN(radio) || radio < 25 || radio > 5000) return fallo("El radio del centro debe ser de 25 a 5,000 metros.");
  if ((datos.ubicacion_celular || datos.ubicacion_kiosco) && latitud === null) {
    return fallo("Para registrar la ubicación al checar, captura las coordenadas del centro (o usa «Usar mi ubicación actual» estando en el lugar).");
  }

  let cambioUbicacion = false;
  let cambioQr = false;
  if (id) {
    const { data: antes } = await ctx.supabase.from("centros_trabajo").select("ubicacion_celular, ubicacion_kiosco, qr_kiosco")
      .eq("id", id).eq("empresa_id", ctx.empresa.id).maybeSingle();
    cambioUbicacion = Boolean(antes) && (antes!.ubicacion_celular !== datos.ubicacion_celular || antes!.ubicacion_kiosco !== datos.ubicacion_kiosco);
    cambioQr = Boolean(antes) && antes!.qr_kiosco !== datos.qr_kiosco;
  }
  const { error } = id
    ? await ctx.supabase.from("centros_trabajo").update(datos).eq("id", id).eq("empresa_id", ctx.empresa.id)
    : await ctx.supabase.from("centros_trabajo").insert({ ...datos, empresa_id: ctx.empresa.id });
  if (error) return fallo(traducir(error));
  refrescar();
  const base = id ? "Centro actualizado." : "Centro creado.";
  const cambios = [cambioUbicacion && "el registro de ubicación", cambioQr && "el QR del kiosco"].filter(Boolean).join(" y ");
  return ok(cambios
    ? `${base} Cambió ${cambios}: las personas de este centro deben firmar una versión nueva del acuerdo.`
    : base);
}

// --- Recordatorios de conformidad -------------------------------------------------

/** Interruptor de recordatorios (Configuración): se guarda al tocarlo. */
export async function cambiarRecordatorios(activar: boolean): Promise<Estado> {
  const ctx = await requierePanel();
  // RLS: solo el propietario o un administrador pueden modificar la empresa.
  const { data, error } = await ctx.supabase
    .from("empresas")
    .update({ recordatorios_conformidad: activar })
    .eq("id", ctx.empresa.id)
    .select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("No tienes permiso para hacer esto.");
  refrescar();
  return ok(activar ? "Recordatorios activados." : "Recordatorios desactivados.");
}

/**
 * Aviso por correo de entradas sin checar (Configuración). Lo envía la base de datos
 * (migración 20261216000001); es informativo y no se manda en días de descanso obligatorio
 * (art. 74 LFT).
 */
export async function cambiarAvisoSinEntrada(activar: boolean): Promise<Estado> {
  const ctx = await requierePanel();
  // RLS: solo el propietario o un administrador pueden modificar la empresa.
  const { data, error } = await ctx.supabase
    .from("empresas")
    .update({ aviso_sin_entrada: activar })
    .eq("id", ctx.empresa.id)
    .select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("No tienes permiso para hacer esto.");
  refrescar();
  return ok(activar ? "Aviso activado." : "Aviso desactivado.");
}

// --- Reporte por correo (migración 20261218000001_reporte_correo.sql) ----------------

const PERIODOS_REPORTE = new Set(["ninguno", "semanal", "mensual"]);

export async function guardarReporteCorreo(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const periodo = texto(fd, "reporte_correo");
  if (!PERIODOS_REPORTE.has(periodo)) return fallo("Elige cada cuándo recibir el reporte.");
  // RLS: solo el propietario o un administrador pueden modificar la empresa.
  const { data, error } = await ctx.supabase.from("empresas").update({ reporte_correo: periodo }).eq("id", ctx.empresa.id).select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("No tienes permiso para hacer esto.");
  refrescar();
  return ok(
    periodo === "semanal" ? "Listo: recibirás el reporte cada lunes con la semana anterior."
      : periodo === "mensual" ? "Listo: recibirás el reporte el día 1 de cada mes con el mes anterior."
        : "Reporte por correo desactivado.",
  );
}

/**
 * Activa el reporte desde la tarjeta del tablero. A diferencia de guardarReporteCorreo no refresca la
 * página: la tarjeta se queda con la confirmación y deja de mostrarse en la siguiente visita.
 */
export async function activarReporteCorreo(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const periodo = texto(fd, "reporte_correo");
  if (periodo !== "semanal" && periodo !== "mensual") return fallo("Elige cada cuándo recibir el reporte.");
  const { data, error } = await ctx.supabase.from("empresas").update({ reporte_correo: periodo }).eq("id", ctx.empresa.id).select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("Solo el propietario o un administrador pueden activarlo.");
  return ok(
    `Listo: recibirás el reporte ${periodo === "semanal" ? "cada lunes con la semana anterior" : "el día 1 de cada mes con el mes anterior"}. `
      + "Puedes cambiarlo o pedir uno de prueba en Configuración → Avisos.",
  );
}

export async function enviarReportePrueba(_: Estado, _fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const { data, error } = await ctx.supabase.rpc("enviar_reporte_correo_prueba", { p_empresa: ctx.empresa.id });
  if (error) return fallo(error.code === "42501" ? "Solo el propietario o un administrador pueden pedirlo." : traducir(error));
  const r = data as { ok: boolean; codigo?: string; correo?: string };
  if (!r.ok) {
    return fallo(
      r.codigo === "ESPERA" ? "Ya se mandó un reporte a tu correo hace unos minutos. Espera 10 minutos para pedir otro."
        : r.codigo === "SIN_CORREO" ? "Tu cuenta no tiene correo."
          : "El servicio de correo no está disponible en este momento.",
    );
  }
  return ok(`Te mandamos el reporte del último periodo cerrado a ${r.correo}. Puede tardar un par de minutos.`);
}

// --- Horarios ------------------------------------------------------------------

/** Personas activas a las que les aplica un horario (el suyo o, si no tienen, el de la empresa). */
async function personasConHorario(ctx: Awaited<ReturnType<typeof requierePanel>>, horarioId: string): Promise<number> {
  const { data: empresa } = await ctx.supabase.from("empresas").select("horario_predeterminado").eq("id", ctx.empresa.id).maybeSingle();
  let q = ctx.supabase.from("trabajadores").select("id", { count: "exact", head: true }).eq("empresa_id", ctx.empresa.id)
    .is("fecha_baja", null).eq("sin_horario_fijo", false).is("rotacion_id", null);
  q = empresa?.horario_predeterminado === horarioId ? q.or(`horario_id.eq.${horarioId},horario_id.is.null`) : q.eq("horario_id", horarioId);
  const { count } = await q;
  return count ?? 0;
}

export async function guardarHorario(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden cambiar los horarios.");
  const r = horarioDesdeFormulario((k) => texto(fd, k));
  if (!r.ok) return fallo(r.error);
  const id = texto(fd, "id");
  const fila = { nombre: r.nombre, dias: r.dias, tolerancia_min: r.tolerancia };
  const { error } = id
    ? await ctx.supabase.from("horarios").update(fila).eq("id", id).eq("empresa_id", ctx.empresa.id)
    : await ctx.supabase.from("horarios").insert({ ...fila, empresa_id: ctx.empresa.id });
  if (error) return fallo(error.code === "23505" ? "Ya existe un horario con ese nombre." : traducir(error));
  refrescar();
  if (!id) return ok(`Horario «${r.nombre}» creado.`);
  const n = await personasConHorario(ctx, id);
  return ok(
    n
      ? `Horario actualizado. La jornada pactada de ${n === 1 ? "1 persona" : `${n} personas`} se recalculó: revisa sus acuerdos en Trabajadores (si cambió, quedan desactualizados).`
      : "Horario actualizado.",
  );
}

export async function eliminarHorario(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden cambiar los horarios.");
  if (texto(fd, "confirmar") !== "BORRAR") return fallo("Escribe BORRAR para confirmar.");
  const { data, error } = await ctx.supabase.from("horarios").delete().eq("id", texto(fd, "id")).eq("empresa_id", ctx.empresa.id).select("nombre");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("Ese horario ya no existe.");
  refrescar();
  return ok(`Horario «${data[0]!.nombre}» borrado. Quien lo tenía pasa al horario de la empresa.`);
}

// --- Rotaciones semanales ----------------------------------------------------------

/** Guarda (crea o edita) una rotación semanal de horarios. Ver 20261221000001_rotaciones.sql. */
export async function guardarRotacion(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden cambiar los horarios.");
  const { data: hs } = await ctx.supabase.from("horarios").select("id").eq("empresa_id", ctx.empresa.id);
  const r = rotacionDesdeFormulario((k) => texto(fd, k), (hs ?? []).map((h) => h.id as string));
  if (!r.ok) return fallo(r.error);
  const id = texto(fd, "id");
  const fila = { nombre: r.nombre, horarios: r.horarios, inicio: r.inicio };
  const { error } = id
    ? await ctx.supabase.from("rotaciones").update(fila).eq("id", id).eq("empresa_id", ctx.empresa.id)
    : await ctx.supabase.from("rotaciones").insert({ ...fila, empresa_id: ctx.empresa.id });
  if (error) return fallo(error.code === "23505" ? "Ya existe una rotación con ese nombre." : traducir(error));
  refrescar();
  if (!id) return ok(`Rotación «${r.nombre}» creada. Asígnala a cada persona en Trabajadores.`);
  const { count } = await ctx.supabase.from("trabajadores").select("id", { count: "exact", head: true })
    .eq("empresa_id", ctx.empresa.id).eq("rotacion_id", id).is("fecha_baja", null);
  return ok(
    count
      ? `Rotación actualizada. La jornada pactada de ${count === 1 ? "1 persona" : `${count} personas`} se recalculó: revisa sus acuerdos en Trabajadores (si cambió, quedan desactualizados).`
      : "Rotación actualizada.",
  );
}

export async function eliminarRotacion(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden cambiar los horarios.");
  if (texto(fd, "confirmar") !== "BORRAR") return fallo("Escribe BORRAR para confirmar.");
  const { data, error } = await ctx.supabase.from("rotaciones").delete().eq("id", texto(fd, "id")).eq("empresa_id", ctx.empresa.id).select("nombre");
  if (error) {
    return fallo(error.code === "23503"
      ? "Hay personas (activas o dadas de baja) con esta rotación: asígnales otro horario antes de borrarla."
      : traducir(error));
  }
  if (!data?.length) return fallo("Esa rotación ya no existe.");
  refrescar();
  return ok(`Rotación «${data[0]!.nombre}» borrada.`);
}

export async function cambiarHorarioPredeterminado(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden cambiar los horarios.");
  const id = texto(fd, "horario_predeterminado") || null;
  const { data, error } = await ctx.supabase.from("empresas").update({ horario_predeterminado: id }).eq("id", ctx.empresa.id).select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("No tienes permiso para hacer esto.");
  refrescar();
  return ok(id ? "Horario de la empresa guardado. Aplica a quien no tiene uno propio." : "La empresa ya no tiene horario por omisión.");
}

// --- Datos de la empresa -------------------------------------------------------

export async function guardarEmpresa(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const razon = texto(fd, "razon_social");
  const rfc = texto(fd, "rfc").toUpperCase() || null;
  const zona = texto(fd, "zona_horaria");
  if (!razon) return fallo("Escribe la razón social o nombre del negocio.");
  if (!ZONAS_MX.some((z) => z.zona === zona)) return fallo("Elige la zona horaria.");
  const aviso = texto(fd, "aviso_privacidad_url") || null;
  if (aviso && !/^https:\/\/\S+$/.test(aviso)) return fallo("El enlace al aviso de privacidad debe empezar con https://");
  const { data, error } = await ctx.supabase
    .from("empresas")
    .update({ razon_social: razon, rfc, zona_horaria: zona, aviso_privacidad_url: aviso })
    .eq("id", ctx.empresa.id)
    .select("id");
  if (error) return fallo(traducir(error));
  if (!data?.length) return fallo("No tienes permiso para hacer esto.");
  refrescar();
  return ok("Datos de la empresa actualizados.");
}

// --- Trabajadores -------------------------------------------------------------------

export async function guardarTrabajador(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const id = texto(fd, "id");
  const pactada: Record<string, number> = {};
  for (let d = 0; d < 7; d++) {
    const h = texto(fd, `pactada_${d}`);
    if (h === "") continue;
    const min = Math.round(Number(h.replace(",", ".")) * 60);
    if (!Number.isFinite(min) || min < 0 || min > 12 * 60) return fallo("La jornada pactada por día debe estar entre 0 y 12 horas.");
    pactada[String(d)] = min;
  }
  // Horario: "" = el de la empresa; "sin" = sin horario fijo; otro valor = un horario de la empresa.
  // "rot:<id>" = una rotación semanal (ver 20261221000001_rotaciones.sql).
  const horario = texto(fd, "horario");
  const rotacion = horario.startsWith("rot:") ? horario.slice(4) : null;
  const conHorario = horario !== "sin" && (horario !== "" || texto(fd, "empresa_tiene_horario") === "si");
  const datos = {
    horario_id: horario && horario !== "sin" && !rotacion ? horario : null,
    rotacion_id: rotacion,
    sin_horario_fijo: horario === "sin",
    nombre: texto(fd, "nombre"),
    numero_empleado: texto(fd, "numero_empleado") || null,
    email: texto(fd, "email").toLowerCase() || null,
    curp: texto(fd, "curp").toUpperCase() || null,
    telefono: texto(fd, "telefono").replace(/[^0-9]/g, "") || null,
    centro_trabajo_id: texto(fd, "centro_trabajo_id"),
    fecha_ingreso: texto(fd, "fecha_ingreso"),
    dia_descanso: Number(texto(fd, "dia_descanso") || 0),
    dias_descanso_adicionales: [...new Set(fd.getAll("descanso_adicional").map(Number))]
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      .sort(),
    // Con horario, la jornada pactada la calcula la base a partir de él (trigger).
    ...(conHorario ? {} : { jornada_pactada_min: Object.keys(pactada).length ? pactada : null }),
  };
  if (!datos.nombre) return fallo("Escribe el nombre del trabajador.");
  // El descanso obligatorio no se repite como adicional (art. 69: uno por cada seis días de trabajo).
  datos.dias_descanso_adicionales = datos.dias_descanso_adicionales.filter((d) => d !== datos.dia_descanso);
  if (datos.dias_descanso_adicionales.length > 3) return fallo("Máximo 3 días de descanso adicionales.");
  if (datos.telefono && !/^[0-9]{10,15}$/.test(datos.telefono)) return fallo("El celular no es válido: escribe los 10 dígitos.");
  if (!datos.centro_trabajo_id) return fallo("Elige el centro de trabajo.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_ingreso)) return fallo("Indica la fecha de ingreso.");
  if (datos.numero_empleado && !/^[0-9A-Za-z-]{1,20}$/.test(datos.numero_empleado)) {
    return fallo("El número de empleado solo puede tener letras, números y guiones (máx. 20).");
  }

  if (id) {
    const { error } = await ctx.supabase.from("trabajadores").update(datos).eq("id", id).eq("empresa_id", ctx.empresa.id);
    if (error) return fallo(traducir(error));
    refrescar();
    return ok("Datos actualizados.");
  }
  const { data, error } = await ctx.supabase
    .from("trabajadores")
    .insert({ ...datos, empresa_id: ctx.empresa.id })
    .select("id")
    .single();
  if (error) return fallo(traducir(error));
  await sincronizarPersonas(ctx);
  refrescar();
  redirect(`/panel/trabajadores/${data.id}`);
}

export async function importarTrabajadores(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (!esGestor(ctx.rol)) return fallo("Solo el propietario o un administrador pueden dar de alta personal.");
  const archivo = fd.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return fallo("Elige el archivo CSV.");
  if (archivo.size > MAX_BYTES) return fallo("El archivo es demasiado grande (máximo 500 personas por archivo).");

  const texto = decodificar(new Uint8Array(await archivo.arrayBuffer()));
  const [{ data: centros, error: e1 }, { data: existentes, error: e2 }] = await Promise.all([
    ctx.supabase.from("centros_trabajo").select("id, nombre").eq("empresa_id", ctx.empresa.id),
    // Incluye bajas: el número y el correo siguen siendo únicos dentro de la empresa.
    ctx.supabase.from("trabajadores").select("numero_empleado, email").eq("empresa_id", ctx.empresa.id),
  ]);
  if (e1 || e2) return fallo(traducir((e1 ?? e2)!));
  if (!centros?.length) return fallo("Primero crea un centro de trabajo.");

  const hoy = aHoraLocal(new Date(), ctx.empresa.zonaHoraria).slice(0, 10);
  const { trabajadores, errores } = validarImportacion(
    texto,
    centros,
    {
      numeros: (existentes ?? []).map((t) => t.numero_empleado).filter((n): n is string => Boolean(n)),
      correos: (existentes ?? []).map((t) => t.email).filter((c): c is string => Boolean(c)),
    },
    hoy,
  );
  if (errores.length) {
    const lista = errores.slice(0, 15).map((e) => `Renglón ${e.fila}: ${e.mensaje}`);
    if (errores.length > 15) lista.push(`… y ${errores.length - 15} renglón(es) más.`);
    return fallo(`No se dio de alta a nadie. Corrige el archivo y vuelve a subirlo:\n${lista.join("\n")}`);
  }

  // Una sola inserción: o entran todas las personas o ninguna.
  const { error } = await ctx.supabase
    .from("trabajadores")
    .insert(trabajadores.map((t) => ({ ...t, empresa_id: ctx.empresa.id })));
  if (error) return fallo(`No se dio de alta a nadie: ${traducir(error)}`);
  await sincronizarPersonas(ctx);
  refrescar();
  return ok(
    `Se dio de alta a ${trabajadores.length} ${trabajadores.length === 1 ? "persona" : "personas"}. ` +
      "Siguiente paso: asigna los PIN de quienes checarán en el kiosco y firma sus acuerdos.",
  );
}

export async function asignarPin(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const pin = texto(fd, "pin");
  const { error } = await ctx.supabase.rpc("asignar_pin", { p_trabajador: texto(fd, "trabajador_id"), p_pin: pin });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("PIN asignado. Entrégalo al trabajador en persona.");
}

export async function generarCodigoWhatsApp(_: Estado, fd: FormData): Promise<Estado> {
  // Aún no activo (lib/disponibilidad.ts): un código que no sirve solo confundiría a la persona.
  if (!whatsappDisponible()) return fallo("La checada por WhatsApp estará disponible próximamente.");
  const ctx = await requierePanel();
  const { data, error } = await ctx.supabase.rpc("generar_codigo_whatsapp", { p_trabajador: texto(fd, "trabajador_id") });
  if (error) return fallo(traducir(error));
  refrescar();
  const codigo = String(data);
  const mensaje = `Código de activación: ${codigo.slice(0, 3)} ${codigo.slice(3)}. Sirve una sola vez, vence en 24 horas y no se vuelve a mostrar.`;
  // Número de WhatsApp de Checador (no es secreto). Sin él solo se muestra el código.
  const numero = (process.env.WHATSAPP_NUMERO ?? "").replace(/[^0-9]/g, "");
  if (!/^[0-9]{10,15}$/.test(numero)) return ok(`${mensaje} Entrégalo en persona.`);
  // El QR se genera aquí, en el servidor: el código nunca se envía a un servicio externo.
  const enlace = `https://wa.me/${numero}?text=${encodeURIComponent(`activar ${codigo}`)}`;
  const svg = await QRCode.toString(enlace, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
  return { ok: true, mensaje, activacion: { enlace, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` } };
}

export async function darDeBaja(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const fecha = texto(fd, "fecha_baja");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fallo("Indica la fecha de baja.");
  if (texto(fd, "confirmar") !== "BAJA") return fallo('Escribe BAJA para confirmar.');
  const { error } = await ctx.supabase
    .from("trabajadores")
    .update({ fecha_baja: fecha })
    .eq("id", texto(fd, "trabajador_id"))
    .eq("empresa_id", ctx.empresa.id);
  if (error) return fallo(traducir(error));
  await sincronizarPersonas(ctx);
  refrescar();
  return ok("Baja registrada. Sus registros se conservan (art. 804 LFT).");
}

export async function revertirBaja(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const motivo = texto(fd, "motivo");
  if (motivo.length < 5) return fallo("Explica por qué se deshace la baja.");
  const { error } = await ctx.supabase.rpc("revertir_baja", { p_trabajador: texto(fd, "trabajador_id"), p_motivo: motivo });
  if (error) return fallo(traducir(error));
  await sincronizarPersonas(ctx);
  refrescar();
  return ok("Baja deshecha. La persona vuelve a estar activa; el cambio quedó en el historial.");
}

// --- Bitácora: checadas del panel ---------------------------------------------------

const TIPOS_CAPTURA = new Set(["entrada", "salida", "inicio_pausa", "fin_pausa"]);

async function contextoTrabajador(fd: FormData) {
  const ctx = await requierePanel();
  const trabajador = await trabajadorPorId(ctx.supabase, texto(fd, "trabajador_id"));
  if (!trabajador || trabajador.empresaId !== ctx.empresa.id) return null;
  return { ctx, trabajador };
}

function validarHora(hora: string, zona: string): Date | string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(hora)) return "Indica fecha y hora.";
  const instante = localAInstante(hora, zona);
  if (instante.getTime() > Date.now()) return "La hora no puede ser futura.";
  return instante;
}

export async function agregarChecada(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contextoTrabajador(fd);
  if (!c) return fallo("Trabajador no encontrado.");
  const tipo = texto(fd, "tipo");
  const motivo = texto(fd, "motivo");
  if (!TIPOS_CAPTURA.has(tipo)) return fallo("Tipo de checada inválido.");
  if (!motivo) return fallo("El motivo es obligatorio: queda en la bitácora.");
  const hora = validarHora(texto(fd, "hora"), c.trabajador.zonaHoraria);
  if (typeof hora === "string") return fallo(hora);

  const { error } = await c.ctx.supabase.from("eventos").insert({
    empresa_id: c.ctx.empresa.id,
    trabajador_id: c.trabajador.id,
    tipo,
    origen: "panel",
    motivo,
    hora_efectiva: hora.toISOString(),
    ...(tipo === "inicio_pausa" ? { puede_salir: fd.get("puede_salir") === "on" } : {}),
  });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Checada agregada a la bitácora.");
}

export async function corregirChecada(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contextoTrabajador(fd);
  if (!c) return fallo("Trabajador no encontrado.");
  const motivo = texto(fd, "motivo");
  if (!motivo) return fallo("El motivo es obligatorio: queda en la bitácora.");
  const hora = validarHora(texto(fd, "hora"), c.trabajador.zonaHoraria);
  if (typeof hora === "string") return fallo(hora);

  const { error } = await c.ctx.supabase.from("eventos").insert({
    empresa_id: c.ctx.empresa.id,
    trabajador_id: c.trabajador.id,
    tipo: "correccion",
    origen: "panel",
    corrige_evento_id: Number(texto(fd, "evento_id")),
    motivo,
    hora_efectiva: hora.toISOString(),
  });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Corrección registrada. El registro original se conserva.");
}

export async function anularChecada(_: Estado, fd: FormData): Promise<Estado> {
  const c = await contextoTrabajador(fd);
  if (!c) return fallo("Trabajador no encontrado.");
  const motivo = texto(fd, "motivo");
  if (!motivo) return fallo("El motivo es obligatorio: queda en la bitácora.");
  const { error } = await c.ctx.supabase.from("eventos").insert({
    empresa_id: c.ctx.empresa.id,
    trabajador_id: c.trabajador.id,
    tipo: "anulacion",
    origen: "panel",
    corrige_evento_id: Number(texto(fd, "evento_id")),
    motivo,
  });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Checada anulada. El registro original se conserva.");
}

// --- Accesos -------------------------------------------------------------------------

export async function invitar(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const rol = texto(fd, "rol");
  const centro = texto(fd, "centro_trabajo_id");
  if (!["admin", "supervisor", "kiosco"].includes(rol)) return fallo("Rol inválido.");
  const { error } = await ctx.supabase.from("invitaciones").insert({
    empresa_id: ctx.empresa.id,
    email: texto(fd, "email").toLowerCase(),
    rol,
    centro_trabajo_id: rol === "kiosco" && centro ? centro : null,
  });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Invitación creada. Esa persona (o dispositivo) debe entrar con ese correo.");
}

export async function cancelarInvitacion(fd: FormData) {
  const ctx = await requierePanel();
  await ctx.supabase.from("invitaciones").delete().eq("id", texto(fd, "id")).eq("empresa_id", ctx.empresa.id);
  refrescar();
}

export async function quitarAcceso(fd: FormData) {
  const ctx = await requierePanel();
  await ctx.supabase.from("miembros").delete().eq("user_id", texto(fd, "user_id")).eq("empresa_id", ctx.empresa.id);
  refrescar();
}

// --- Integridad --------------------------------------------------------------------------

export async function verificarIntegridad(_: Estado): Promise<Estado> {
  const ctx = await requierePanel();
  const { data, error } = await ctx.supabase.rpc("verificar_cadena", { p_empresa: ctx.empresa.id });
  if (error) return fallo(traducir(error));
  return data === null
    ? ok("La bitácora está íntegra: ningún registro ha sido alterado.")
    : fallo(`ALERTA: la bitácora fue alterada a partir del registro n.º ${data}. Contacta a soporte.`);
}

// --- Acuerdo de registro electrónico (art. 132 XXXIV) -------------------------------------

/** Genera la siguiente versión del acuerdo con los datos actuales de la base y la firma como empleador. */
type ResultadoGeneracion = { ok: true; version: number } | { ok: false; error: string };

async function generarYFirmarPara(
  ctx: Awaited<ReturnType<typeof requierePanel>>,
  trabajadorId: string,
  evidencia: object,
): Promise<ResultadoGeneracion> {
  const datos = await datosActuales(ctx.supabase, trabajadorId);
  if (!datos || datos.empresaId !== ctx.empresa.id) return { ok: false, error: "Trabajador no encontrado." };
  const { data: ultima } = await ctx.supabase
    .from("acuerdos").select("version").eq("trabajador_id", trabajadorId)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  const version = (ultima?.version ?? 0) + 1;
  const hoy = aHoraLocal(new Date(), datos.zonaHoraria).slice(0, 10);
  const { data: acuerdo, error } = await ctx.supabase
    .from("acuerdos")
    .insert({
      empresa_id: ctx.empresa.id,
      trabajador_id: trabajadorId,
      version,
      contenido: generarTextoAcuerdo(datos.base(version, hoy)),
      dia_descanso: datos.diaDescanso,
      dias_descanso_adicionales: datos.diasDescansoAdicionales,
      jornada_pactada_min: datos.jornadaPactadaMin,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: traducir(error) };
  const { error: errFirma } = await ctx.supabase
    .from("firmas_acuerdo")
    .insert({ empresa_id: ctx.empresa.id, acuerdo_id: acuerdo.id, firmante: "empleador", evidencia });
  if (errFirma) return { ok: false, error: traducir(errFirma) };
  return { ok: true, version };
}

export async function generarYFirmarAcuerdo(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (fd.get("confirmo") !== "on") return fallo("Confirma que revisaste el texto del acuerdo.");
  const r = await generarYFirmarPara(ctx, texto(fd, "trabajador_id"), await evidenciaAccion());
  if (!r.ok) return fallo(r.error);
  refrescar();
  return ok(`Acuerdo v${r.version} firmado por la empresa. Falta la firma de la persona trabajadora.`);
}

/** Genera y firma (como empresa) el acuerdo de todos los trabajadores sin acuerdo o con acuerdo desactualizado. */
export async function generarAcuerdosPendientes(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  if (fd.get("confirmo") !== "on") return fallo("Confirma que revisaste el texto del acuerdo.");
  const estados = await estadosAcuerdosEmpresa(ctx.supabase, ctx.empresa.id);
  const objetivo = estados.filter((e) => e.clave === "sin_acuerdo" || e.clave === "desactualizado");
  if (!objetivo.length) return ok("Todos los trabajadores ya tienen un acuerdo al día.");
  const evidencia = { ...(await evidenciaAccion()), lote: true };
  const errores: string[] = [];
  for (const e of objetivo) {
    const r = await generarYFirmarPara(ctx, e.trabajadorId, evidencia);
    if (!r.ok) errores.push(`${e.nombre}: ${r.error}`);
  }
  refrescar();
  const hechos = objetivo.length - errores.length;
  return errores.length
    ? fallo(`Se firmaron ${hechos} de ${objetivo.length}. Errores: ${errores.join("; ")}`)
    : ok(`Se generaron y firmaron ${hechos} acuerdo(s). Ahora cada persona debe firmar el suyo (app, kiosco o papel).`);
}

/** Registra que la persona trabajadora firmó en papel el acuerdo pendiente. */
export async function registrarFirmaAutografa(_: Estado, fd: FormData): Promise<Estado> {
  const ctx = await requierePanel();
  const resguardo = texto(fd, "resguardo");
  const fecha = texto(fd, "fecha_firma");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fallo("Indica la fecha en que se firmó.");
  if (!resguardo) return fallo("Indica dónde se resguarda el original firmado.");
  if (fd.get("confirmo") !== "on") return fallo("Confirma que el papel firmado tiene el mismo folio.");
  const { error } = await ctx.supabase.from("firmas_acuerdo").insert({
    empresa_id: ctx.empresa.id,
    acuerdo_id: texto(fd, "acuerdo_id"),
    firmante: "trabajador",
    modalidad: "autografa",
    evidencia: { ...(await evidenciaAccion()), resguardo, fecha_firma: fecha },
  });
  if (error) return fallo(traducir(error));
  refrescar();
  return ok("Firma autógrafa registrada. El acuerdo queda vigente.");
}

/** IP y agente de usuario de la petición de la Server Action. */
async function evidenciaAccion() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null,
    agente: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}

// --- Verificación de archivos exportados ------------------------------------------------

export type ResultadoVerificacion = { encontrado: boolean; mensaje: string };

/** Busca una huella SHA-256 en el registro de exportaciones de la empresa. */
export async function buscarExportacion(hashHex: string): Promise<ResultadoVerificacion> {
  const ctx = await requierePanel();
  if (!/^[0-9a-f]{64}$/.test(hashHex)) return { encontrado: false, mensaje: "Huella inválida." };
  const { data } = await ctx.supabase
    .from("exportaciones")
    .select("id, formato, desde, hasta, generado_en, cadena_integra, trabajadores(nombre)")
    .eq("empresa_id", ctx.empresa.id)
    .eq("hash_archivo", `\\x${hashHex}`)
    .maybeSingle();
  if (!data) {
    return {
      encontrado: false,
      mensaje: "Este archivo NO coincide con ninguna exportación emitida por la empresa: fue modificado o no proviene de Checador.",
    };
  }
  const t = (Array.isArray(data.trabajadores) ? data.trabajadores[0] : data.trabajadores) as { nombre: string } | null;
  return {
    encontrado: true,
    mensaje: `Archivo auténtico e íntegro: exportación ${data.id} (${data.formato}) de ${t?.nombre ?? "todos los trabajadores"}, periodo ${data.desde} al ${data.hasta}, emitida el ${aHoraLocal(data.generado_en, ctx.empresa.zonaHoraria).replace("T", " ")}.${data.cadena_integra ? "" : " ATENCIÓN: al emitirla la bitácora ya presentaba una alteración."}`,
  };
}
