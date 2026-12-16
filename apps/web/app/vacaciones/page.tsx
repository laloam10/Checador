import { redirect } from "next/navigation";
import { aHoraLocal } from "@checador/jornada";
import { FormVacaciones } from "@/components/FormVacaciones";
import { Navegacion } from "@/components/Navegacion";
import { SinVinculo } from "@/components/SinVinculo";
import { diasLaborablesTexto, ETIQUETA_AUSENCIA } from "@/lib/ausencias";
import { ausenciasDe, saldoDe, vacacionesPreviasDe } from "@/lib/ausenciasDatos";
import { misTrabajadores } from "@/lib/datos";
import { fecha, fechaHora } from "@/lib/formato";
import { membresiaPanel } from "@/lib/panel";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/**
 * Vacaciones y ausencias de la propia persona: su saldo (art. 76 y 81 LFT), lo que su empresa
 * registró y la confirmación de las vacaciones ya terminadas (art. 784 fr. X).
 */
export default async function Vacaciones() {
  const supabase = await crearClienteServidor();
  const userId = await usuarioActual(supabase);
  if (!userId) redirect("/entrar");

  const trabajador = (await misTrabajadores(supabase, userId))[0];
  if (!trabajador) return <SinVinculo />;

  const hoy = aHoraLocal(new Date(), trabajador.zonaHoraria).slice(0, 10);
  const [esEmpleador, { data: fila }, ausencias, previas, { data: pendientesRpc }] = await Promise.all([
    membresiaPanel(supabase, userId).then(Boolean),
    supabase.from("trabajadores").select("fecha_ingreso").eq("id", trabajador.id).single(),
    ausenciasDe(supabase, trabajador.id),
    vacacionesPreviasDe(supabase, trabajador.id),
    supabase.rpc("vacaciones_por_confirmar", { p_trabajador: trabajador.id }),
  ]);
  const pendientes = (pendientesRpc ?? []) as { ausencia_id: string; texto: string }[];
  const textoPendiente = new Map(pendientes.map((p) => [p.ausencia_id, p.texto]));
  const saldo = fila ? saldoDe(fila.fecha_ingreso as string, hoy, ausencias, previas) : null;
  const zona = trabajador.zonaHoraria;

  return (
    <main>
      <Navegacion panel={esEmpleador} />
      <section className="registros">
        <h1>Mis vacaciones</h1>

        {pendientes.length > 0 && (
          <>
            <h2>Por confirmar</h2>
            <p className="ayuda">
              Tu empresa registró estas vacaciones. Si las disfrutaste, confírmalo; si algo no coincide (fechas o días), dilo y explica
              qué. Tu respuesta queda guardada con la fecha y no se puede cambiar.
            </p>
            {pendientes.map((p) => <FormVacaciones key={p.ausencia_id} ausenciaId={p.ausencia_id} texto={p.texto} />)}
          </>
        )}

        {saldo && (
          <div className="saldo-vacaciones">
            <p className="saldo-cifra"><strong>{dias(saldo.pendientes)}</strong> de vacaciones pendientes</p>
            <p className="ayuda">
              El {fecha(saldo.proximo.aniversario)} cumples {saldo.proximo.anioServicio === 1 ? "tu primer año" : `${saldo.proximo.anioServicio} años`} de
              servicio: te corresponderán {diasLaborablesTexto(saldo.proximo.dias)} (art. 76 de la Ley Federal del Trabajo).
              {saldo.anticipados > 0 && ` Ya tomaste ${dias(saldo.anticipados)} por adelantado de ese periodo.`}
            </p>
            <p className="ayuda">
              Tu empresa debe darte tus vacaciones dentro de los seis meses siguientes a cada aniversario (art. 81). Es un cálculo de guía
              con lo que tu empresa registró: si no coincide con lo que acordaron, platícalo con ella.
            </p>
          </div>
        )}

        <h2>Historial</h2>
        {ausencias.length > 0 ? (
          <ul className="bitacora lista-ausencias">
            {ausencias.map((a) => (
              <li key={a.id}>
                <div className="bitacora-fila">
                  <strong className={a.anulada ? "tachado" : ""}>{ETIQUETA_AUSENCIA[a.tipo]}</strong>
                  <span className={a.anulada ? "tachado" : ""}>
                    {a.desde === a.hasta ? fecha(a.desde) : `${fecha(a.desde)} al ${fecha(a.hasta)}`} · {diasLaborablesTexto(a.diasLaborables)}
                  </span>
                  {a.anulada && <span className="etiqueta">Anulada por tu empresa</span>}
                  {!a.anulada && a.tipo === "vacaciones" && (
                    a.confirmacion?.respuesta === "confirma" ? <span className="etiqueta etiqueta-ok">✓ Confirmaste el {fechaHora(a.confirmacion.en, zona, true)}</span>
                      : a.confirmacion?.respuesta === "objeta" ? <span className="etiqueta">Objetaste: «{a.confirmacion.comentario}»</span>
                      : textoPendiente.has(a.id) ? <span className="etiqueta etiqueta-neutra">Por confirmar</span>
                      : <span className="etiqueta etiqueta-neutra">{a.desde > hoy ? "Programadas" : "En curso"}</span>
                  )}
                </div>
                {a.nota && <span className="ajuste">Nota de tu empresa: {a.nota}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="ayuda">Tu empresa no ha registrado vacaciones ni ausencias.</p>
        )}
      </section>
    </main>
  );
}
