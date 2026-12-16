import Link from "next/link";
import { redirect } from "next/navigation";
import { aHoraLocal } from "@checador/jornada";
import { FormConformidad } from "@/components/FormConformidad";
import { TablaSemana } from "@/components/TablaSemana";
import { Navegacion } from "@/components/Navegacion";
import { UbicacionesSemana } from "@/components/UbicacionesSemana";
import { SinVinculo } from "@/components/SinVinculo";
import { lunesDe, misTrabajadores, semanaDeTrabajador, sumarDias } from "@/lib/datos";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";
import { llaveMapa, ubicacionesDe } from "@/lib/ubicacionesDatos";
import { diaYFecha, fecha, fechaHora, rangoFechas } from "@/lib/formato";
import { ETIQUETA_AUSENCIA } from "@/lib/ausencias";
import { ausenciasEnRango } from "@/lib/ausenciasDatos";

const ETIQUETA: Record<string, string> = { entrada: "Entrada", salida: "Salida", inicio_pausa: "Inicio de pausa", fin_pausa: "Fin de pausa" };


export default async function Registros({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const supabase = await crearClienteServidor();
  const userId = await usuarioActual(supabase);
  if (!userId) redirect("/entrar");

  const trabajador = (await misTrabajadores(supabase, userId))[0];
  if (!trabajador) return <SinVinculo />;

  const hoy = aHoraLocal(new Date(), trabajador.zonaHoraria).slice(0, 10);
  const { semana: param } = await searchParams;
  const lunes = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? lunesDe(param) : lunesDe(hoy);
  const domingo = sumarDias(lunes, 6);
  const cerrada = domingo < hoy;

  const [{ semana, reconstruccion, filas }, { data: conformidad }, { data: porRevisar }, ausencias] = await Promise.all([
    semanaDeTrabajador(supabase, trabajador, lunes),
    supabase
      .from("conformidades")
      .select("respuesta, comentario, respondido_en, cadena_secuencia, cadena_hash")
      .eq("trabajador_id", trabajador.id)
      .eq("periodo_inicio", lunes)
      .order("respondido_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Semanas terminadas que aún no revisa (misma regla que el kiosco, WhatsApp y los avisos).
    supabase.rpc("mis_semanas_por_revisar", { p_trabajador: trabajador.id }),
    ausenciasEnRango(supabase, trabajador.empresaId, lunes, domingo, trabajador.id),
  ]);
  const otrasPorRevisar = ((porRevisar ?? []) as { lunes: string; clase: string }[])
    .filter((p) => p.lunes !== lunes)
    .sort((a, b) => b.lunes.localeCompare(a.lunes));

  // Su propia ubicación al checar (si su centro la registra): es su dato y debe poder verlo.
  const checadas = filas.filter((f) => ETIQUETA[f.tipo] && aHoraLocal(f.hora_efectiva, trabajador.zonaHoraria).slice(0, 10) >= lunes
    && aHoraLocal(f.hora_efectiva, trabajador.zonaHoraria).slice(0, 10) <= domingo);
  const ubicaciones = await ubicacionesDe(supabase, checadas.map((f) => f.id));
  const conUbicacion = checadas.filter((f) => ubicaciones.has(f.id));
  const mapa = llaveMapa();

  return (
    <main>
      <Navegacion />
      <section className="registros">
        <div className="semana-nav">
          <Link href={`/registros?semana=${sumarDias(lunes, -7)}`}>← Anterior</Link>
          <strong>
            {rangoFechas(lunes, domingo)}
          </strong>
          {lunes < lunesDe(hoy) ? <Link href={`/registros?semana=${sumarDias(lunes, 7)}`}>Siguiente →</Link> : <span />}
        </div>

        {ausencias.length > 0 && (
          <p className="mensaje mensaje-info ausencias-semana">
            {ausencias.map((a, i) => (
              <span key={i}>
                {i > 0 && " · "}
                <strong>{ETIQUETA_AUSENCIA[a.tipo]}</strong> {a.desde === a.hasta ? `el ${fecha(a.desde)}` : `del ${fecha(a.desde)} al ${fecha(a.hasta)}`}
              </span>
            ))}{" "}
            <Link href="/vacaciones">Ver mis vacaciones</Link>
          </p>
        )}
        <TablaSemana lunes={lunes} semana={semana} reconstruccion={reconstruccion} />

        {conUbicacion.length > 0 && (
          <UbicacionesSemana
            checadas={conUbicacion.map((f) => ({ id: f.id, tipo: f.tipo, local: aHoraLocal(f.hora_efectiva, trabajador.zonaHoraria) }))}
            ubicaciones={ubicaciones}
            hoy={hoy}
            semanaActual={lunes === lunesDe(hoy)}
            llaveMapa={mapa}
          />
        )}

        <h2>Tu conformidad</h2>
        {otrasPorRevisar.length > 0 && (
          <div className="semanas-pendientes">
            <p>
              <strong>
                {otrasPorRevisar.length === 1 ? "Tienes 1 semana por revisar" : `Tienes ${otrasPorRevisar.length} semanas por revisar`}
              </strong>
              {" "}Revisa tus horas y confirma o di qué no es correcto. Es voluntario.
            </p>
            <ul>
              {otrasPorRevisar.map((p) => (
                <li key={p.lunes}>
                  <Link href={`/registros?semana=${p.lunes}`}>
                    <span className="semanas-pendientes-fechas">{rangoFechas(p.lunes, sumarDias(p.lunes, 6))}</span>
                    <small>{p.clase === "corregida" ? "Tu empresa corrigió lo que objetaste" : "Sin revisar"}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {conformidad ? (
          <div className={`mensaje ${conformidad.respuesta === "conforme" ? "mensaje-ok" : "mensaje-aviso"}`}>
            <p>
              {conformidad.respuesta === "conforme" ? "Diste tu conformidad" : "Objetaste esta semana"} el{" "}
              {fechaHora(conformidad.respondido_en, trabajador.zonaHoraria)}.
            </p>
            {conformidad.comentario && <p>“{conformidad.comentario}”</p>}
            <p className="comprobante">
              Comprobante: registro n.º {conformidad.cadena_secuencia} · {String(conformidad.cadena_hash).slice(2, 18)}…
            </p>
          </div>
        ) : null}
        {cerrada && (!conformidad || conformidad.respuesta === "objeta") ? (
          <FormConformidad trabajadorId={trabajador.id} semana={lunes} />
        ) : !cerrada ? (
          <p className="vacio">Podrás revisar y confirmar esta semana a partir del {diaYFecha(sumarDias(lunes, 7))}.</p>
        ) : null}
        <p className="ayuda enlace-vacaciones"><Link href="/vacaciones">Mis vacaciones y ausencias ›</Link></p>
      </section>
    </main>
  );
}
