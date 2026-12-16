import Link from "next/link";
import { notFound } from "next/navigation";
import { aHoraLocal, pasoRotacion, senalesHorario, type SenalHorario } from "@checador/jornada";
import { AccionesChecada } from "@/components/panel/AccionesChecada";
import { FormAccion } from "@/components/panel/FormAccion";
import { hm, TablaSemana } from "@/components/TablaSemana";
import { lunesDe, semanaDeTrabajador, sumarDias, trabajadorPorId, type FilaEvento } from "@/lib/datos";
import { aHorario, horarioEfectivo, resumenHorario } from "@/lib/horarios";
import { horariosDeEmpresa } from "@/lib/horariosDatos";
import { requierePanel } from "@/lib/panel";
import { UbicacionChecada } from "@/components/UbicacionChecada";
import { llaveMapa, ubicacionesDe } from "@/lib/ubicacionesDatos";
import { ETIQUETA_QR } from "@/lib/qr";
import { qrDe } from "@/lib/qrDatos";
import { ETIQUETA_AUSENCIA } from "@/lib/ausencias";
import { ausenciasEnRango } from "@/lib/ausenciasDatos";
import { agregarChecada } from "../../../acciones";
import { fecha, fechaHora } from "@/lib/formato";

const ETIQUETA: Record<string, string> = {
  entrada: "Entrada",
  salida: "Salida",
  inicio_pausa: "Inicio de pausa",
  fin_pausa: "Fin de pausa",
};
const ORIGEN: Record<string, string> = { pwa: "celular", app: "app instalada", kiosco: "kiosco", panel: "panel", whatsapp: "WhatsApp" };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const partes = (f: string) => ({ d: Number(f.slice(8, 10)), m: MESES[Number(f.slice(5, 7)) - 1]!, a: f.slice(0, 4) });
/** "Lunes 26 de octubre". */
const nombreDia = (f: string) => `${DIAS[new Date(`${f}T12:00:00Z`).getUTCDay()]} ${partes(f).d} de ${partes(f).m}`;
/** "del 26 de octubre al 1 de noviembre de 2026". */
function nombreSemana(lunes: string) {
  const a = partes(lunes);
  const b = partes(sumarDias(lunes, 6));
  return a.m === b.m ? `del ${a.d} al ${b.d} de ${b.m} de ${b.a}` : `del ${a.d} de ${a.m} al ${b.d} de ${b.m} de ${b.a}`;
}

interface Captura extends FilaEvento {
  vigente: string; // hora efectiva tras correcciones
  anulada: FilaEvento | null;
  correcciones: FilaEvento[];
}

/** Agrupa cada checada con sus correcciones y anulaciones (en orden de registro). */
function agrupar(filas: FilaEvento[]): Captura[] {
  const raiz = new Map<number, number>();
  const capturas = new Map<number, Captura>();
  for (const f of [...filas].sort((a, b) => a.id - b.id)) {
    if (f.tipo === "correccion" || f.tipo === "anulacion") {
      let r = f.corrige_evento_id!;
      while (raiz.has(r)) r = raiz.get(r)!;
      raiz.set(f.id, r);
      const c = capturas.get(r);
      if (!c) continue;
      if (f.tipo === "anulacion") c.anulada = f;
      else {
        c.correcciones.push(f);
        c.vigente = f.hora_efectiva;
      }
    } else {
      capturas.set(f.id, { ...f, vigente: f.hora_efectiva, anulada: null, correcciones: [] });
    }
  }
  return [...capturas.values()].sort((a, b) => Date.parse(a.vigente) - Date.parse(b.vigente));
}

export default async function SemanaPanel({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ semana?: string }>;
}) {
  const [{ id }, { semana: param }] = await Promise.all([params, searchParams]);
  const ctx = await requierePanel();
  const trabajador = await trabajadorPorId(ctx.supabase, id);
  if (!trabajador || trabajador.empresaId !== ctx.empresa.id) notFound();

  const zona = trabajador.zonaHoraria;
  const ahoraLocal = aHoraLocal(new Date(), zona);
  const lunes = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? lunesDe(param) : lunesDe(ahoraLocal.slice(0, 10));
  const domingo = sumarDias(lunes, 6);

  const [{ semana, reconstruccion, filas }, { data: conformidades }, { horarios, predeterminado }, { data: asignado }] = await Promise.all([
    semanaDeTrabajador(ctx.supabase, trabajador, lunes),
    ctx.supabase
      .from("conformidades")
      .select("respuesta, comentario, respondido_en")
      .eq("trabajador_id", trabajador.id)
      .eq("periodo_inicio", lunes)
      .order("respondido_en", { ascending: false }),
    horariosDeEmpresa(ctx.supabase, ctx.empresa.id),
    ctx.supabase.from("trabajadores").select("horario_id, sin_horario_fijo, rotacion_pactada").eq("id", trabajador.id).single(),
  ]);
  // Señales de horario: informativas (no cambian cálculos ni van en exportaciones).
  const horario = asignado ? horarioEfectivo(asignado, horarios, predeterminado, lunes) : null;
  const rotacion = asignado?.sin_horario_fijo ? null : (asignado?.rotacion_pactada as { inicio: string; horarios: string[] } | null | undefined) ?? null;
  const senalesPorDia = new Map<string, SenalHorario[]>();
  if (horario) {
    for (const x of senalesHorario(reconstruccion.turnos, aHorario(horario))) senalesPorDia.set(x.fecha, [...(senalesPorDia.get(x.fecha) ?? []), x]);
  }
  const capturas = agrupar(filas).filter((c) => {
    const f = aHoraLocal(c.vigente, zona).slice(0, 10);
    return f >= lunes && f <= domingo;
  });
  // Ubicaciones de las checadas (solo existen si el centro las activó; se borran a los 90 días).
  const [ubicaciones, verificacionesQr, ausencias] = await Promise.all([
    ubicacionesDe(ctx.supabase, capturas.map((c) => c.id)),
    qrDe(ctx.supabase, capturas.map((c) => c.id)),
    ausenciasEnRango(ctx.supabase, ctx.empresa.id, lunes, domingo, trabajador.id),
  ]);
  const mapa = llaveMapa();
  const ultima = conformidades?.[0];
  const local = (iso: string) => fechaHora(iso, zona);
  const hoy = ahoraLocal.slice(0, 10);
  const cerrada = domingo < hoy;
  const estado = ultima
    ? ultima.respuesta === "conforme"
      ? { clase: "insignia-ok", texto: "Conforme" }
      : { clase: "insignia-error", texto: "Objetada" }
    : cerrada
      ? { clase: "insignia-aviso", texto: "Sin respuesta" }
      : { clase: "insignia-neutra", texto: "Semana en curso" };
  const t = semana.totales;
  const extra = t.extraDobleMin + t.extraTripleMin;

  // Bitácora agrupada por día (hora local del centro).
  const porDia = new Map<string, Captura[]>();
  for (const c of capturas) {
    const f = aHoraLocal(c.vigente, zona).slice(0, 10);
    porDia.set(f, [...(porDia.get(f) ?? []), c]);
  }

  return (
    <>
      <p className="migas"><Link href={`/panel/trabajadores/${trabajador.id}`}>← Ficha de {trabajador.nombre}</Link></p>
      <div className="semana-cabecera">
        <div>
          <h1>{trabajador.nombre}</h1>
          <p className="ayuda">
            Semana {nombreSemana(lunes)} · {trabajador.centro}{" "}
            <span className={`insignia-estado ${estado.clase}`}>{estado.texto}</span>
          </p>
          <p className="ayuda">
            {horario ? <>{rotacion && <>Rotación semanal, semana {pasoRotacion(rotacion, lunes) + 1} de {rotacion.horarios.length} · </>}Horario <strong>{horario.nombre}</strong>: {resumenHorario(horario.dias)} · tolerancia {horario.tolerancia_min} min</> : "Sin horario asignado."}
          </p>
        </div>
        <nav className="semana-botones" aria-label="Cambiar de semana">
          <Link className="boton-chico" href={`?semana=${sumarDias(lunes, -7)}`}>← Anterior</Link>
          {lunes !== lunesDe(hoy) && <Link className="boton-chico" href="?">Esta semana</Link>}
          {lunes < lunesDe(hoy) && <Link className="boton-chico" href={`?semana=${sumarDias(lunes, 7)}`}>Siguiente →</Link>}
        </nav>
      </div>

      {ultima && (
        <div className={`mensaje ${ultima.respuesta === "conforme" ? "mensaje-ok" : "mensaje-error"}`}>
          {ultima.respuesta === "conforme"
            ? `El trabajador dio su conformidad el ${local(ultima.respondido_en)}.`
            : `El trabajador OBJETÓ esta semana el ${local(ultima.respondido_en)}: “${ultima.comentario}”. Corrige lo necesario; el trabajador podrá revisarla y confirmar de nuevo.`}
        </div>
      )}

      <div className="indicadores indicadores-3">
        <div className="indicador">
          <span className="indicador-titulo">Trabajado</span>
          <span className="indicador-valor">{hm(t.trabajadoMin)}</span>
          <span className="indicador-detalle">horas en la semana</span>
        </div>
        <div className="indicador">
          <span className="indicador-titulo">Jornada ordinaria</span>
          <span className="indicador-valor">{hm(t.ordinariaMin)} <small>de {hm(semana.jornadaSemanalMaxMin)}</small></span>
          <div className={`progreso ${t.ordinariaMin >= semana.jornadaSemanalMaxMin ? "progreso-aviso" : ""}`}>
            <span style={{ width: `${Math.min(100, (t.ordinariaMin / semana.jornadaSemanalMaxMin) * 100)}%` }} />
          </div>
          <span className="indicador-detalle">máximo legal de la semana</span>
        </div>
        <div className={`indicador ${extra ? "indicador-aviso" : ""}`}>
          <span className="indicador-titulo">Tiempo extra</span>
          <span className="indicador-valor">{hm(extra)}</span>
          <span className="indicador-detalle">{hm(t.extraDobleMin)} al doble · {hm(t.extraTripleMin)} al triple</span>
        </div>
      </div>

      {ausencias.length > 0 && (
        <p className="mensaje mensaje-info ausencias-semana">
          {ausencias.map((a, i) => (
            <span key={i}>
              {i > 0 && " · "}
              <strong>{ETIQUETA_AUSENCIA[a.tipo]}</strong> {a.desde === a.hasta ? `el ${fecha(a.desde)}` : `del ${fecha(a.desde)} al ${fecha(a.hasta)}`}
            </span>
          ))}{" "}
          <Link href={`/panel/trabajadores/${trabajador.id}#vacaciones`}>Ver ausencias</Link>
        </p>
      )}
      <TablaSemana lunes={lunes} semana={semana} reconstruccion={reconstruccion} vista="empleador" />

      <h2>Bitácora de la semana</h2>
      <p className="ayuda">
        Nada se borra: las correcciones y anulaciones quedan registradas con su motivo y el registro original se conserva.
      </p>
      {capturas.length === 0 ? (
        <p className="vacio">Sin checadas esta semana.</p>
      ) : (
        <div className="bitacora-dias">
          {[...porDia.entries()].map(([dia, lista]) => (
            <section key={dia} className="bitacora-dia">
              <h3>{nombreDia(dia)}</h3>
              {senalesPorDia.get(dia) && (
                <div className="senales" aria-label="Frente a su horario">
                  {senalesPorDia.get(dia)!.map((x) => (
                    <span key={x.codigo} className={`senal ${x.codigo === "FUERA_DE_HORARIO" ? "senal-neutra" : ""}`} title={x.mensaje}>
                      {x.codigo === "RETARDO" ? `${x.minutos} min tarde`
                        : x.codigo === "SALIDA_ANTICIPADA" ? `salió ${x.minutos} min antes`
                        : x.codigo === "FUERA_DE_HORARIO" ? `${x.minutos} min fuera de horario`
                        : "día no programado"}
                    </span>
                  ))}
                </div>
              )}
              <ul className="bitacora">
                {lista.map((c) => (
                  <li key={c.id}>
                    <div className="bitacora-fila">
                      <span className={`bitacora-hora ${c.anulada ? "tachado" : ""}`}>{aHoraLocal(c.vigente, zona).slice(11)}</span>
                      <span className={c.anulada ? "tachado" : ""}>{ETIQUETA[c.tipo]}</span>
                      <span className="etiqueta etiqueta-origen">{ORIGEN[c.origen]}</span>
                      {c.diferido && <span className="etiqueta">sin conexión</span>}
                      {ubicaciones.get(c.id) && <UbicacionChecada u={ubicaciones.get(c.id)!} llaveMapa={mapa} />}
                      {verificacionesQr.get(c.id) && (
                        <span className={`etiqueta ${verificacionesQr.get(c.id) === "valido" ? "etiqueta-ok" : ""}`}
                          title="Verificación con el QR del kiosco del centro (indicio, no prueba)">
                          {verificacionesQr.get(c.id) === "valido" ? "✓ " : ""}{ETIQUETA_QR[verificacionesQr.get(c.id)!]}
                        </span>
                      )}
                    </div>
                    {c.origen === "panel" && c.motivo && <span className="ajuste">Capturada por el empleador: {c.motivo}</span>}
                    {c.correcciones.map((k) => (
                      <span key={k.id} className="ajuste">
                        Corregida a {local(k.hora_efectiva)} el {local(k.hora_servidor)}: {k.motivo}
                        {k === c.correcciones[0] && ` (original: ${local(c.hora_efectiva)})`}
                      </span>
                    ))}
                    {c.anulada && <span className="ajuste">Anulada el {local(c.anulada.hora_servidor)}: {c.anulada.motivo}</span>}
                    {!c.anulada && (
                      <AccionesChecada
                        trabajadorId={trabajador.id}
                        eventoId={c.id}
                        descripcion={`${ETIQUETA[c.tipo]} · ${local(c.vigente)}`}
                        hora={aHoraLocal(c.vigente, zona)}
                        maximo={ahoraLocal}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <h2>Agregar checada faltante</h2>
      <FormAccion accion={agregarChecada} boton="Agregar a la bitácora" limpiar>
        <input type="hidden" name="trabajador_id" value={trabajador.id} />
        <div className="campos">
          <label>
            Tipo
            <select name="tipo" defaultValue="salida">
              {Object.entries(ETIQUETA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Fecha y hora<input type="datetime-local" name="hora" required max={ahoraLocal} /></label>
          <label>Motivo<input name="motivo" required placeholder="Ej.: olvidó checar su salida" /></label>
        </div>
        <label className="casilla-linea">
          <input type="checkbox" name="puede_salir" defaultChecked /> Si es una pausa: el trabajador podía salir del lugar
        </label>
      </FormAccion>
    </>
  );
}
