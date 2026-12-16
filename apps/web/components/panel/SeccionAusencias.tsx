import { aHoraLocal } from "@checador/jornada";
import { anularAusencia, registrarAusencia, registrarVacacionesPrevias } from "@/app/panel/ausencias-acciones";
import { diasLaborablesTexto, ETIQUETA_AUSENCIA, TIPOS_AUSENCIA, type Ausencia } from "@/lib/ausencias";
import { ausenciasDe, saldoDe, vacacionesPreviasDe } from "@/lib/ausenciasDatos";
import { fecha, fechaHora } from "@/lib/formato";
import type { ContextoPanel } from "@/lib/panel";
import { FormAccion } from "./FormAccion";

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** Estado de unas vacaciones frente a la confirmación de la persona (art. 784 fr. X LFT). */
function EstadoConfirmacion({ a, hoy, zona }: { a: Ausencia; hoy: string; zona: string }) {
  if (a.tipo !== "vacaciones" || a.anulada) return null;
  if (a.confirmacion?.respuesta === "confirma") {
    return <span className="etiqueta etiqueta-ok">✓ Confirmadas por la persona el {fechaHora(a.confirmacion.en, zona, true)}</span>;
  }
  if (a.confirmacion?.respuesta === "objeta") {
    return <span className="etiqueta">Objetadas: «{a.confirmacion.comentario}»</span>;
  }
  if (a.hasta < hoy) return <span className="etiqueta etiqueta-neutra">Por confirmar por la persona</span>;
  return <span className="etiqueta etiqueta-neutra">{a.desde > hoy ? "Programadas" : "En curso"}</span>;
}

export async function SeccionAusencias({ ctx, trabajadorId, fechaIngreso, activo, gestor }: {
  ctx: ContextoPanel;
  trabajadorId: string;
  fechaIngreso: string;
  activo: boolean;
  gestor: boolean;
}) {
  const zona = ctx.empresa.zonaHoraria;
  const hoy = aHoraLocal(new Date(), zona).slice(0, 10);
  const [ausencias, previas] = await Promise.all([ausenciasDe(ctx.supabase, trabajadorId), vacacionesPreviasDe(ctx.supabase, trabajadorId)]);
  const saldo = saldoDe(fechaIngreso, hoy, ausencias, previas);
  const ganados = saldo.periodos.filter((p) => p.ganado);
  const fueraDePlazo = ganados.filter((p) => p.fueraDePlazo);

  return (
    <section>
      <h2 id="vacaciones">Vacaciones y ausencias</h2>

      <div className="saldo-vacaciones">
        <p className="saldo-cifra"><strong>{dias(saldo.pendientes)}</strong> de vacaciones pendientes</p>
        <p className="ayuda">
          El {fecha(saldo.proximo.aniversario)} cumple {saldo.proximo.anioServicio === 1 ? "su primer año" : `${saldo.proximo.anioServicio} años`} de
          servicio: le corresponderán {diasLaborablesTexto(saldo.proximo.dias)} (art. 76 LFT).
          {saldo.anticipados > 0 && ` Ya tomó ${dias(saldo.anticipados)} por adelantado de ese periodo.`}
        </p>
        {fueraDePlazo.map((p) => (
          <p key={p.anioServicio} className="mensaje mensaje-aviso">
            Del año {p.anioServicio} de servicio quedan {dias(p.pendientes)} que debieron concederse antes del {fecha(p.limite)} (art. 81
            LFT). No se pierden por pasar la fecha: concédelas cuanto antes.
          </p>
        ))}
        {ganados.length > 0 && (
          <table className="tabla tabla-compacta">
            <thead>
              <tr><th>Año</th><th>Cumplido el</th><th>Corresponden</th><th>Tomados</th><th>Pendientes</th><th>Conceder antes del</th></tr>
            </thead>
            <tbody>
              {ganados.map((p) => (
                <tr key={p.anioServicio}>
                  <td>{p.anioServicio}</td>
                  <td>{fecha(p.aniversario)}</td>
                  <td>{p.dias}</td>
                  <td>{p.tomados}</td>
                  <td>{p.pendientes}</td>
                  <td className={p.fueraDePlazo ? "texto-error" : undefined}>{fecha(p.limite)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="ayuda">
          Días laborables: sin su descanso semanal ni los descansos obligatorios. Checador no calcula el pago ni la prima vacacional
          (mínimo 25 %, art. 80). Es una guía; revísala con tu contador.
        </p>
      </div>

      {ausencias.length > 0 ? (
        <ul className="bitacora lista-ausencias">
          {ausencias.map((a) => (
            <li key={a.id}>
              <div className="bitacora-fila">
                <strong className={a.anulada ? "tachado" : ""}>{ETIQUETA_AUSENCIA[a.tipo]}</strong>
                <span className={a.anulada ? "tachado" : ""}>
                  {a.desde === a.hasta ? fecha(a.desde) : `${fecha(a.desde)} al ${fecha(a.hasta)}`} · {diasLaborablesTexto(a.diasLaborables)}
                </span>
                {a.anulada && <span className="etiqueta">Anulada</span>}
                <EstadoConfirmacion a={a} hoy={hoy} zona={zona} />
              </div>
              {a.nota && <span className="ajuste">Nota: {a.nota}</span>}
              {a.anulada && <span className="ajuste">Anulada el {fechaHora(a.anulada.en, zona, true)}: {a.anulada.motivo}</span>}
              {gestor && activo && !a.anulada && (
                <details className="mas-datos">
                  <summary>Anular</summary>
                  <FormAccion accion={anularAusencia} boton="Anular esta ausencia" peligro>
                    <input type="hidden" name="trabajador_id" value={trabajadorId} />
                    <input type="hidden" name="ausencia_id" value={a.id} />
                    <label>Motivo<input name="motivo" required minLength={5} maxLength={500} placeholder="Por ejemplo: se capturó con las fechas equivocadas." /></label>
                    <p className="ayuda">No se borra: queda tachada en el historial, con el motivo. Después puedes registrarla de nuevo.</p>
                  </FormAccion>
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ayuda">Sin ausencias registradas.</p>
      )}

      {gestor && activo && (
        <div className="form-panel panel-grupos">
          <section className="grupo-campos" aria-labelledby="titulo-ausencia">
            <div className="grupo-titulo">
              <h3 id="titulo-ausencia">Registrar una ausencia</h3>
              <p>
                Explica los días sin checadas y quita a la persona del aviso de «no ha checado». Las vacaciones se descuentan de su
                saldo; al terminar, la persona confirma desde su app o el kiosco que las disfrutó.
              </p>
            </div>
            <div className="grupo-cuerpo">
              <FormAccion accion={registrarAusencia} boton="Registrar" limpiar>
                <input type="hidden" name="trabajador_id" value={trabajadorId} />
                <div className="campos">
                  <label>
                    Tipo
                    <select name="tipo" required defaultValue="vacaciones">
                      {TIPOS_AUSENCIA.map((t) => <option key={t} value={t}>{ETIQUETA_AUSENCIA[t]}</option>)}
                    </select>
                  </label>
                  <label>Desde<input type="date" name="desde" required min={fechaIngreso} /></label>
                  <label>Hasta (incluido)<input type="date" name="hasta" required min={fechaIngreso} /></label>
                </div>
                <label>Nota (opcional)<input name="nota" maxLength={500} placeholder="Por ejemplo: folio de la incapacidad del IMSS." /></label>
              </FormAccion>
            </div>
          </section>
          {ganados.length > 0 && (
            <section className="grupo-campos" aria-labelledby="titulo-previas">
              <div className="grupo-titulo">
                <h3 id="titulo-previas">Vacaciones que ya disfrutó antes de usar Checador</h3>
                <p>
                  Para que el saldo empiece bien. Captura cuántos días ya tomó de cada año de servicio. Para corregir, captura la
                  diferencia en negativo.
                </p>
              </div>
              <div className="grupo-cuerpo">
                <FormAccion accion={registrarVacacionesPrevias} boton="Guardar" limpiar>
                  <input type="hidden" name="trabajador_id" value={trabajadorId} />
                  <div className="campos">
                    <label>
                      Año de servicio
                      <select name="anio_servicio" required>
                        {ganados.map((p) => <option key={p.anioServicio} value={p.anioServicio}>Año {p.anioServicio} (cumplido el {fecha(p.aniversario)})</option>)}
                      </select>
                    </label>
                    <label>Días ya disfrutados<input name="dias" type="number" required min={-60} max={60} step={1} /></label>
                  </div>
                  <label>Nota (opcional)<input name="nota" maxLength={500} /></label>
                </FormAccion>
                {previas.length > 0 && (
                  <ul className="ayuda">
                    {previas.map((p, i) => (
                      <li key={i}>Año {p.anioServicio}: {p.dias > 0 ? "+" : ""}{p.dias} {p.nota ? `(${p.nota})` : ""} · {fechaHora(p.creadoEn, zona, true)}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
