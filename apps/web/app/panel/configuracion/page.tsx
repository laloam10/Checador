import Link from "next/link";
import { cambiarHorarioPredeterminado, eliminarHorario, eliminarRotacion, enviarReportePrueba, guardarEmpresa, guardarReporteCorreo } from "@/app/panel/acciones";
import { FormHorario } from "@/components/panel/FormHorario";
import { FormRotacion } from "@/components/panel/FormRotacion";
import { resumenHorario } from "@/lib/horarios";
import { horariosDeEmpresa, rotacionesDeEmpresa } from "@/lib/horariosDatos";
import { resumenRotacion, semanaDeRotacion } from "@/lib/rotaciones";
import { FormAccion } from "@/components/panel/FormAccion";
import { InterruptorAjuste } from "@/components/panel/InterruptorAjuste";
import { SeccionSuscripcion, type DatosSuscripcion } from "@/components/panel/SeccionSuscripcion";
import { configCobro } from "@/lib/cobro";
import { NuevoHorario } from "@/components/panel/NuevoHorario";
import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste, type Etiqueta } from "@/components/panel/ResumenAjuste";
import { aHoraLocal, lunesDeFecha } from "@checador/jornada";
import { fecha } from "@/lib/formato";
import { esGestor, requierePanel, ZONAS_MX } from "@/lib/panel";

export default async function Configuracion({ searchParams }: { searchParams: Promise<{ pago?: string }> }) {
  const { pago } = await searchParams;
  const ctx = await requierePanel();
  const gestor = esGestor(ctx.rol);
  const { data: empresa } = await ctx.supabase
    .from("empresas")
    .select("razon_social, rfc, zona_horaria, recordatorios_conformidad, aviso_sin_entrada, reporte_correo, aviso_privacidad_url")
    .eq("id", ctx.empresa.id)
    .single();
  const recordatorios = empresa?.recordatorios_conformidad ?? true;
  const avisoSinEntrada = empresa?.aviso_sin_entrada ?? false;
  const reporteCorreo = (empresa?.reporte_correo ?? "ninguno") as "ninguno" | "semanal" | "mensual";
  const activosAvisos = [avisoSinEntrada && "entradas sin checar", reporteCorreo !== "ninguno" && `reporte ${reporteCorreo}`].filter(Boolean);
  const [{ horarios, predeterminado }, rotaciones, { data: personal }, { data: suscripcion }, { data: situacion }] = await Promise.all([
    horariosDeEmpresa(ctx.supabase, ctx.empresa.id),
    rotacionesDeEmpresa(ctx.supabase, ctx.empresa.id),
    ctx.supabase.from("trabajadores").select("horario_id, rotacion_id, sin_horario_fijo").eq("empresa_id", ctx.empresa.id).is("fecha_baja", null),
    // Solo propietarios y administradores la ven (RLS).
    ctx.supabase.from("suscripciones").select("estado, prueba_hasta, periodo_fin, pago_vencido_desde, ciclo, suscripcion_externa, licencia").eq("empresa_id", ctx.empresa.id).maybeSingle<DatosSuscripcion>(),
    ctx.supabase.rpc("situacion_cobro", { p_empresa: ctx.empresa.id }),
  ]);
  // Cuántas personas activas usa cada horario (las que no tienen uno propio usan el de la empresa;
  // las de una rotación cuentan en la rotación).
  const usan = (id: string) =>
    (personal ?? []).filter((t) => !t.sin_horario_fijo && !t.rotacion_id && (t.horario_id ?? predeterminado) === id).length;
  const usanRotacion = (id: string) => (personal ?? []).filter((t) => t.rotacion_id === id).length;
  const personas = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);
  const hoyEmpresa = aHoraLocal(new Date(), ctx.empresa.zonaHoraria).slice(0, 10);
  const lunesActual = lunesDeFecha(hoyEmpresa);
  const nombreHorario = (id: string) => horarios.find((h) => h.id === id)?.nombre ?? "(horario borrado)";
  const enRotacion = (id: string) => rotaciones.find((r) => r.horarios.includes(id));
  const zona = ZONAS_MX.find((z) => z.zona === empresa?.zona_horaria)?.etiqueta ?? empresa?.zona_horaria;

  const cobroActivo = (situacion as { cobro_activo?: boolean } | null)?.cobro_activo !== false;
  const dia = (iso: string) => fecha(aHoraLocal(iso, ctx.empresa.zonaHoraria).slice(0, 10));
  const deEmpresa = horarios.find((h) => h.id === predeterminado);
  const zonaCorta = (zona ?? "").split(" (")[0];

  // Resumen de la suscripción en una línea (el detalle está en SeccionSuscripcion).
  let resumenSuscripcion = "";
  let etiquetaSuscripcion: Etiqueta | null = null;
  if (suscripcion) {
    const contratada = Boolean(suscripcion.suscripcion_externa) && suscripcion.estado !== "cancelada";
    if (suscripcion.licencia === "interna") {
      resumenSuscripcion = "Sin costo y sin límite de personas";
      etiquetaSuscripcion = { texto: "Licencia interna", clase: "insignia-ok" };
    } else if (!cobroActivo && !contratada) resumenSuscripcion = "Sin costo por ahora";
    else if (suscripcion.estado === "prueba") {
      const vencida = Date.parse(suscripcion.prueba_hasta) <= Date.now();
      resumenSuscripcion = vencida ? `La prueba terminó el ${dia(suscripcion.prueba_hasta)}` : `Prueba gratis hasta el ${dia(suscripcion.prueba_hasta)}`;
      etiquetaSuscripcion = contratada ? { texto: "Tarjeta registrada", clase: "insignia-ok" } : vencida ? { texto: "Agrega una tarjeta", clase: "insignia-error" } : null;
    } else if (suscripcion.estado === "activa") {
      resumenSuscripcion = `Activa · pago ${suscripcion.ciclo}${suscripcion.periodo_fin ? ` · próximo cobro ${dia(suscripcion.periodo_fin)}` : ""}`;
    } else if (suscripcion.estado === "pago_vencido") {
      resumenSuscripcion = "No pudimos cobrar con tu tarjeta";
      etiquetaSuscripcion = { texto: "Pago pendiente", clase: "insignia-error" };
    } else {
      resumenSuscripcion = "Cancelada";
      etiquetaSuscripcion = { texto: "Cancelada", clase: "insignia-gris" };
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Configuración</h1>
      </div>
      {!gestor && (
        <p className="mensaje mensaje-aviso">Solo el propietario o un administrador pueden cambiar la configuración.</p>
      )}

      <ul className="ajustes">
        <li>
          <Plegable className="ajuste" id="empresa" abierto={false} resumen={
            <ResumenAjuste icono="🏢" titulo="Empresa"
              detalle={[empresa?.razon_social, empresa?.rfc ? `RFC ${empresa.rfc}` : null, zonaCorta].filter(Boolean).join(" · ")}
              etiqueta={!empresa?.aviso_privacidad_url ? { texto: "Falta tu aviso de privacidad", clase: "insignia-aviso" } : null} />
          }>
            <div className="ajuste-cuerpo">
              <div className="form-panel panel-grupos">
                <section className="grupo-campos">
                  <div className="grupo-titulo">
                    <h3>Datos de la empresa</h3>
                    <p>
                      Aparecen en el acuerdo de registro de cada persona. La zona horaria se usa en el tablero; cada centro tiene la
                      suya en <Link href="/panel/centros">Centros</Link>, y esa es la que cuenta para las checadas.
                    </p>
                  </div>
                  <div className="grupo-cuerpo">
                    {gestor ? (
                      <FormAccion accion={guardarEmpresa} boton="Guardar datos" className="form-plano">
                        <div className="campos campos-2">
                          <label className="campo-2">
                            Razón social o nombre del negocio
                            <input name="razon_social" required defaultValue={empresa?.razon_social ?? ""} />
                          </label>
                          <label>
                            <span className="etiqueta-campo">RFC<span className="opcional"> (opcional)</span></span>
                            <input name="rfc" maxLength={13} autoCapitalize="characters" defaultValue={empresa?.rfc ?? ""} />
                          </label>
                          <label>
                            Zona horaria de la empresa
                            <select name="zona_horaria" defaultValue={empresa?.zona_horaria ?? "America/Mexico_City"}>
                              {ZONAS_MX.map((z) => <option key={z.zona} value={z.zona}>{z.etiqueta}</option>)}
                            </select>
                          </label>
                          <label className="campo-2">
                            <span className="etiqueta-campo">Enlace a tu aviso de privacidad<span className="opcional"> (opcional)</span></span>
                            <input name="aviso_privacidad_url" type="url" inputMode="url" placeholder="https://tuempresa.mx/aviso-de-privacidad"
                              defaultValue={empresa?.aviso_privacidad_url ?? ""} />
                            <small className="ayuda">
                              Tu empresa es responsable de los datos de tu personal y debe darle su aviso de privacidad. Checador muestra
                              este enlace en la aplicación y en el kiosco.
                            </small>
                          </label>
                        </div>
                        <p className="ayuda nota-aviso">
                          <strong>Antes de cambiar la razón social o el RFC:</strong> al cambiarlos, los acuerdos de todo tu personal
                          quedan <strong>desactualizados</strong> y habrá que firmar una versión nueva (la anterior sigue vigente
                          mientras tanto). Hazlo solo si el dato estaba mal o cambió de verdad.
                        </p>
                      </FormAccion>
                    ) : (
                      <dl className="resumen">
                        <dt>Razón social</dt><dd>{empresa?.razon_social}</dd>
                        <dt>RFC</dt><dd>{empresa?.rfc ?? "—"}</dd>
                        <dt>Aviso de privacidad</dt><dd>{empresa?.aviso_privacidad_url ? <a href={empresa.aviso_privacidad_url} target="_blank" rel="noopener">{empresa.aviso_privacidad_url}</a> : "—"}</dd>
                        <dt>Zona horaria</dt><dd>{zona}</dd>
                      </dl>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </Plegable>
        </li>
        <li>
          <Plegable className="ajuste" id="horarios" abierto={false} resumen={
            <ResumenAjuste icono="🕘" titulo="Horarios"
              detalle={horarios.length === 0
                ? "Sin horarios. Son opcionales: sirven para ver retardos y salidas anticipadas"
                : `${horarios.length === 1 ? "1 horario" : `${horarios.length} horarios`} · ${deEmpresa ? `de la empresa: ${deEmpresa.nombre}` : "sin horario de la empresa"}${rotaciones.length ? ` · ${rotaciones.length === 1 ? "1 rotación" : `${rotaciones.length} rotaciones`}` : ""}`}
              etiqueta={null} />
          }>
            <div className="ajuste-cuerpo">
              <div className="form-panel panel-grupos">
                <section className="grupo-campos">
                  <div className="grupo-titulo">
                    <h3>Horario normal de trabajo</h3>
                    <p>
                      Para ver quién llega tarde, sale antes o trabaja fuera de horario. Es informativo: no impide checar ni descuenta
                      nada, y el tiempo extra se sigue calculando por horas trabajadas. Si una persona tiene horario, su{" "}
                      <strong>jornada pactada por día</strong> sale de él.
                    </p>
                  </div>
                  <div className="grupo-cuerpo">
                    {horarios.length > 0 ? (
                      <ul className="horarios">
                        {horarios.map((h) => (
                          <li key={h.id}>
                            <details>
                              <summary>
                                <span className="horario-nombre">
                                  <strong>{h.nombre}</strong>
                                  {h.id === predeterminado && <span className="insignia-estado insignia-ok">De la empresa</span>}
                                </span>
                                <span className="horario-resumen">{resumenHorario(h.dias)}</span>
                                <span className="horario-meta">
                                  Tolerancia {h.tolerancia_min} min · {usan(h.id) === 1 ? "1 persona" : `${usan(h.id)} personas`}
                                </span>
                              </summary>
                              {gestor && (
                                <div className="horario-edicion">
                                  <FormHorario h={h} />
                                  {usan(h.id) > 0 && (
                                    <p className="mensaje mensaje-aviso">
                                      Al cambiar las horas de este horario se recalcula la jornada pactada de {usan(h.id) === 1 ? "1 persona" : `${usan(h.id)} personas`};
                                      si cambia, sus acuerdos de registro quedan <strong>desactualizados</strong> y habrá que firmar una versión nueva.
                                    </p>
                                  )}
                                  {enRotacion(h.id) ? (
                                    <p className="ayuda">Es parte de la rotación «{enRotacion(h.id)!.nombre}»: quítalo de ella para poder borrarlo.</p>
                                  ) : (
                                    <FormAccion accion={eliminarHorario} boton="Borrar horario" peligro className="form-linea">
                                      <input type="hidden" name="id" value={h.id} />
                                      <label>Escribe BORRAR para confirmar<input name="confirmar" autoComplete="off" /></label>
                                    </FormAccion>
                                  )}
                                </div>
                              )}
                            </details>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="vacio">Tu empresa aún no tiene horarios.</p>
                    )}
                    {gestor && horarios.length > 0 && (
                      <FormAccion accion={cambiarHorarioPredeterminado} boton="Guardar" className="form-linea">
                        <label>
                          Horario de la empresa (para quien no tiene uno propio)
                          <select name="horario_predeterminado" defaultValue={predeterminado ?? ""}>
                            <option value="">Ninguno</option>
                            {horarios.map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
                          </select>
                        </label>
                      </FormAccion>
                    )}
                    {gestor && (
                      <NuevoHorario abiertoAlInicio={horarios.length === 0}>
                        <FormHorario />
                      </NuevoHorario>
                    )}
                  </div>
                </section>
                {(horarios.length >= 2 || rotaciones.length > 0) && (
                  <section className="grupo-campos" id="rotaciones">
                    <div className="grupo-titulo">
                      <h3>Rotación semanal</h3>
                      <p>
                        Para quien cambia de turno cada semana (por ejemplo, matutino, vespertino y nocturno). Cada semana su jornada
                        pactada y sus señales salen del horario que le toca. Su día de descanso no rota. Asígnala en la ficha de cada persona.
                      </p>
                    </div>
                    <div className="grupo-cuerpo">
                      {rotaciones.length > 0 ? (
                        <ul className="horarios">
                          {rotaciones.map((r) => {
                            const actual = semanaDeRotacion(r, hoyEmpresa);
                            return (
                              <li key={r.id}>
                                <details>
                                  <summary>
                                    <span className="horario-nombre"><strong>{r.nombre}</strong></span>
                                    <span className="horario-resumen">{resumenRotacion(r, nombreHorario)}</span>
                                    <span className="horario-meta">
                                      Esta semana: {nombreHorario(actual.horarioId)} (semana {actual.paso} de {r.horarios.length}) · {personas(usanRotacion(r.id))}
                                    </span>
                                  </summary>
                                  {gestor && (
                                    <div className="horario-edicion">
                                      <FormRotacion r={r} horarios={horarios} lunesActual={lunesActual} />
                                      {usanRotacion(r.id) > 0 && (
                                        <p className="mensaje mensaje-aviso">
                                          Al cambiar los horarios, su orden o la semana de inicio se recalcula la jornada pactada de {personas(usanRotacion(r.id))}{" "}
                                          <strong>también en las semanas pasadas</strong>: sus reportes y exportaciones de esas semanas pueden cambiar (las
                                          semanas que ya confirmaron conservan su resumen). Si necesitas los periodos cerrados tal como están hoy,{" "}
                                          <Link href="/panel/exportar">expórtalos</Link> antes de guardar. Si cambia el texto de sus acuerdos de registro,
                                          quedan <strong>desactualizados</strong> y habrá que firmar una versión nueva.
                                        </p>
                                      )}
                                      <FormAccion accion={eliminarRotacion} boton="Borrar rotación" peligro className="form-linea">
                                        <input type="hidden" name="id" value={r.id} />
                                        <label>Escribe BORRAR para confirmar<input name="confirmar" autoComplete="off" /></label>
                                      </FormAccion>
                                    </div>
                                  )}
                                </details>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="vacio">Sin rotaciones.</p>
                      )}
                      {gestor && horarios.length >= 2 && (
                        <NuevoHorario abiertoAlInicio={false} titulo="Nueva rotación" boton="+ Nueva rotación">
                          <FormRotacion horarios={horarios} lunesActual={lunesActual} />
                        </NuevoHorario>
                      )}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </Plegable>
        </li>
        <li>
          <Plegable className="ajuste" id="recordatorios" abierto={false} resumen={
            <ResumenAjuste icono="✉️" titulo="Recordatorios"
              detalle="Correo de los lunes a quien tiene semanas por revisar"
              etiqueta={recordatorios ? { texto: "Activados", clase: "insignia-ok" } : { texto: "Desactivados", clase: "insignia-gris" }} />
          }>
            <div className="ajuste-cuerpo">
              <div className="form-panel panel-grupos">
                <section className="grupo-campos">
                  <div className="grupo-titulo">
                    <h3>Recordatorios de conformidad</h3>
                    <p>
                      Cada lunes a las 10:00 (centro de México), un correo a quien tenga semanas sin revisar o semanas que objetó y ya
                      corregiste. Máximo uno por persona a la semana. Responder sigue siendo voluntario.
                    </p>
                  </div>
                  <div className="grupo-cuerpo">
                    {gestor ? (
                      <InterruptorAjuste ajuste="recordatorios" inicial={recordatorios} />
                    ) : (
                      <p>
                        Los recordatorios están <strong>{recordatorios ? "activados" : "desactivados"}</strong>.
                      </p>
                    )}
                    <p className="ayuda">
                      Revisa las últimas 8 semanas. Solo lo recibe quien tiene correo; quien checa en el kiosco ve sus semanas
                      pendientes ahí, al identificarse con su PIN. Este interruptor también controla el aviso «semana por revisar» en
                      el teléfono. El resultado de cada envío está en <Link href="/panel/objeciones#recordatorios">Objeciones</Link>.
                    </p>
                  </div>
                </section>
              </div>
            </div>
          </Plegable>
        </li>
        <li>
          <Plegable className="ajuste" id="avisos" abierto={false} resumen={
            <ResumenAjuste icono="⏰" titulo="Avisos"
              detalle="Correo cuando alguien no ha checado su entrada y reporte semanal o mensual"
              etiqueta={activosAvisos.length
                ? { texto: `Activado: ${activosAvisos.join(" y ")}`, clase: "insignia-ok" }
                : { texto: "Desactivado", clase: "insignia-gris" }} />
          }>
            <div className="ajuste-cuerpo">
              <div className="form-panel panel-grupos">
                <section className="grupo-campos">
                  <div className="grupo-titulo">
                    <h3>Entradas sin checar</h3>
                    <p>
                      Un correo a los propietarios y administradores cuando alguien con horario no ha checado su entrada 15 minutos
                      después de su hora (o al terminar la tolerancia de su horario, si es mayor). Una vez por persona al día.
                    </p>
                  </div>
                  <div className="grupo-cuerpo">
                    {gestor ? (
                      <InterruptorAjuste ajuste="sin_entrada" inicial={avisoSinEntrada} />
                    ) : (
                      <p>
                        El aviso está <strong>{avisoSinEntrada ? "activado" : "desactivado"}</strong>.
                      </p>
                    )}
                    <p className="ayuda">
                      Es informativo: puede ser una falta, un permiso, una checada olvidada o una checada sin conexión que aún no se
                      sincroniza. No se manda en días de descanso obligatorio (art. 74 LFT), en el día de descanso de la persona ni a
                      quien no tiene horario fijo. Checador no descuenta nada.
                    </p>
                  </div>
                </section>
                <section className="grupo-campos">
                  <div className="grupo-titulo">
                    <h3>Reporte por correo</h3>
                    <p>
                      Un resumen para los propietarios y administradores: checadas, quién no checó, festivos trabajados, semanas
                      revisadas por el personal, objeciones y acuerdos pendientes, con un botón a la exportación de horas del periodo.
                    </p>
                  </div>
                  <div className="grupo-cuerpo">
                    {gestor ? (
                      <>
                        <FormAccion accion={guardarReporteCorreo} boton="Guardar">
                          <label>
                            Recibir el reporte
                            <select name="reporte_correo" defaultValue={reporteCorreo}>
                              <option value="ninguno">No recibirlo</option>
                              <option value="semanal">Cada lunes, con la semana anterior (lunes a domingo)</option>
                              <option value="mensual">El día 1 de cada mes, con el mes anterior</option>
                            </select>
                          </label>
                        </FormAccion>
                        <FormAccion accion={enviarReportePrueba} boton="Enviarme uno de prueba">
                          <p className="ayuda">Llega solo a tu correo, con el último periodo cerrado. No cuenta como el reporte del periodo.</p>
                        </FormAccion>
                      </>
                    ) : (
                      <p>
                        El reporte está <strong>{reporteCorreo === "ninguno" ? "desactivado" : reporteCorreo === "semanal" ? "activado cada semana" : "activado cada mes"}</strong>.
                      </p>
                    )}
                    <p className="ayuda">
                      Llega a partir de las 8:00 (hora de la empresa). Las horas y horas extra no van en el correo: las calcula la
                      exportación al momento, para que coincidan con la bitácora. Es informativo y no sustituye la revisión de la nómina.
                    </p>
                  </div>
                </section>
              </div>
            </div>
          </Plegable>
        </li>
        {suscripcion && (
          <li>
            <Plegable className="ajuste" id="suscripcion" abierto={Boolean(pago)} resumen={
              <ResumenAjuste icono="💳" titulo="Suscripción" detalle={resumenSuscripcion} etiqueta={etiquetaSuscripcion} />
            }>
              <div className="ajuste-cuerpo">
                <SeccionSuscripcion
                  suscripcion={suscripcion}
                  personas={personal?.length ?? 0}
                  zonaHoraria={ctx.empresa.zonaHoraria}
                  cobroDisponible={configCobro() !== null}
                  cobroActivo={(situacion as { cobro_activo?: boolean } | null)?.cobro_activo !== false}
                  aviso={pago === "listo" || pago === "cancelado" ? pago : undefined}
                />
              </div>
            </Plegable>
          </li>
        )}
      </ul>
    </>
  );
}
