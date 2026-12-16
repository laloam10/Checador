import Link from "next/link";
import { aHoraLocal } from "@checador/jornada";
import { FormAccion } from "@/components/panel/FormAccion";
import { calcularAlta, PrimerosPasos } from "@/components/panel/PrimerosPasos";
import { estadosAcuerdosEmpresa } from "@/lib/acuerdosDatos";
import { lunesDe, sumarDias } from "@/lib/datos";
import { ETIQUETA_CORTA_AUSENCIA } from "@/lib/ausencias";
import { horarioDeHoy, objecionesPendientes, presentesAhora, requierePanel, type ContextoPanel } from "@/lib/panel";
import { verificarIntegridad } from "./acciones";
import { fechaConDia, rangoFechas } from "@/lib/formato";
import { GraficaHoras } from "@/components/panel/GraficaHoras";
import { TarjetaReporte } from "@/components/panel/TarjetaReporte";
import { horasDeLaSemana } from "@/lib/horasSemana";

interface SemanaPasada {
  lunes: string;
  trabajaron: number;
  conformes: number;
  objetadas: number;
}

/** Quiénes checaron la semana pasada y cuántos respondieron (última respuesta por persona), contado en la base. */
async function semanaPasada(ctx: ContextoPanel, lunes: string): Promise<SemanaPasada> {
  const { data, error } = await ctx.supabase
    .rpc("conformidad_semana", { p_empresa: ctx.empresa.id, p_lunes: lunes })
    .single<{ trabajaron: number; conformes: number; objetadas: number }>();
  if (error) throw error;
  return { lunes, trabajaron: data.trabajaron, conformes: data.conformes, objetadas: data.objetadas };
}

const fechaLarga = (zona: string) =>
  new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: zona }).format(new Date());

const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/** "3 h 20 min" entre dos horas locales "YYYY-MM-DDTHH:mm". */
function duracion(desde: string, hasta: string): string {
  const min = Math.max(0, Math.round((Date.parse(`${hasta}:00Z`) - Date.parse(`${desde}:00Z`)) / 60000));
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`;
}

const porcentaje = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export default async function Tablero({ searchParams }: { searchParams: Promise<{ horas?: string }> }) {
  const { horas: verHoras } = await searchParams;
  const ctx = await requierePanel();
  const zona = ctx.empresa.zonaHoraria;
  const ahora = aHoraLocal(new Date(), zona);
  const hoy = ahora.slice(0, 10);
  const lunesPasado = sumarDias(lunesDe(hoy), -7);
  const lunesHoras = verHoras === "pasada" ? lunesPasado : lunesDe(hoy);
  const [presentes, objeciones, estados, semana, hoyHorario, horas, { data: ajustes }] = await Promise.all([
    presentesAhora(ctx),
    objecionesPendientes(ctx),
    estadosAcuerdosEmpresa(ctx.supabase, ctx.empresa.id),
    semanaPasada(ctx, lunesPasado),
    horarioDeHoy(ctx),
    horasDeLaSemana(ctx, lunesHoras),
    ctx.supabase.from("empresas").select("reporte_correo").eq("id", ctx.empresa.id).maybeSingle(),
  ]);
  const alta = await calcularAlta(ctx, estados);

  const activos = estados.length;
  const vigentes = estados.filter((e) => e.clave === "vigente").length;
  const trabajando = presentes.filter((p) => p.estado !== "en_pausa").length;
  const enPausa = presentes.length - trabajando;
  const sinRespuesta = semana.trabajaron - semana.conformes - semana.objetadas;

  // Lo que requiere una acción del empleador, de lo más urgente a lo menos.
  const pendientes: { urgente?: boolean; titulo: string; detalle: string; href: string; accion: string }[] = [];
  if (objeciones.length) {
    pendientes.push({
      urgente: true,
      titulo: `${objeciones.length} ${objeciones.length === 1 ? "objeción" : "objeciones"} por atender`,
      detalle: `${[...new Set(objeciones.map((o) => o.nombre))].slice(0, 3).join(", ")} ${objeciones.length === 1 ? "indicó" : "indicaron"} que sus registros no son correctos.`,
      href: "/panel/objeciones",
      accion: "Revisar",
    });
  }
  if (alta.completa && sinRespuesta > 0) {
    pendientes.push({
      titulo: `${sinRespuesta} ${sinRespuesta === 1 ? "persona no ha" : "personas no han"} revisado la semana pasada`,
      detalle: "Una semana sin respuesta no cuenta como conformidad. Recuérdales revisarla en su app.",
      href: "/panel/objeciones#recordatorios",
      accion: "Recordatorios",
    });
  }

  return (
    <>
      <div className="tablero-cabecera">
        <h1>Tablero</h1>
        <p>{fechaLarga(zona)}</p>
      </div>

      <div className="indicadores">
        <div className="indicador">
          <span className="indicador-titulo">En turno ahora</span>
          <span className="indicador-valor">
            {trabajando} <small>de {activos}</small>
          </span>
          <span className="indicador-detalle">
            {enPausa ? `y ${enPausa} en pausa` : presentes.length ? "nadie en pausa" : "nadie ha checado entrada"}
          </span>
        </div>
        <Link href={vigentes < activos ? "/panel/trabajadores?filtro=acuerdo" : "/panel/trabajadores"} className="indicador">
          <span className="indicador-titulo">Acuerdos vigentes</span>
          <span className="indicador-valor">
            {vigentes} <small>de {activos}</small>
          </span>
          <div className={`progreso ${vigentes < activos ? "progreso-aviso" : ""}`}>
            <span style={{ width: `${porcentaje(vigentes, activos)}%` }} />
          </div>
          <span className="indicador-detalle">
            {activos === 0 ? "Aún no hay personal" : vigentes < activos ? `${activos - vigentes} sin acuerdo vigente` : `${vigentes} de ${activos} con acuerdo de registro vigente`}
          </span>
        </Link>
        <div className="indicador">
          <span className="indicador-titulo">Semana pasada</span>
          <span className="indicador-valor">
            {semana.conformes} <small>de {semana.trabajaron}</small>
          </span>
          <div className="progreso">
            <span style={{ width: `${porcentaje(semana.conformes, semana.trabajaron)}%` }} />
          </div>
          <span className="indicador-detalle">
            {semana.trabajaron === 0
              ? `Nadie checó del ${fechaCorta(lunesPasado)} al ${fechaCorta(sumarDias(lunesPasado, 6))}`
              : [
                  "confirmaron",
                  semana.objetadas ? `${semana.objetadas} objetaron` : null,
                  sinRespuesta ? `${sinRespuesta} sin respuesta` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </span>
        </div>
        <Link href="/panel/objeciones" className={`indicador ${objeciones.length ? "indicador-alerta" : ""}`}>
          <span className="indicador-titulo">Objeciones</span>
          <span className="indicador-valor">{objeciones.length}</span>
          <span className="indicador-detalle">{objeciones.length ? "objeciones por atender" : "ninguna por atender"}</span>
        </Link>
      </div>

      {pendientes.length > 0 && (
        <ul className="atencion" aria-label="Requiere tu atención">
          {pendientes.map((p) => (
            <li key={p.titulo} className={p.urgente ? "urgente" : ""}>
              <div>
                <strong>{p.titulo}</strong>
                <p className="ayuda">{p.detalle}</p>
              </div>
              <Link href={p.href} className="boton">{p.accion}</Link>
            </li>
          ))}
        </ul>
      )}
      <PrimerosPasos alta={alta} />
      {/* El reporte viene apagado: se sugiere a quien puede activarlo, ya terminada el alta. */}
      {alta.completa && ctx.rol !== "supervisor" && ajustes?.reporte_correo === "ninguno" && <TarjetaReporte empresaId={ctx.empresa.id} />}

      <section className="tarjeta-grafica" aria-labelledby="titulo-horas">
        <div className="grafica-cabecera">
          <div>
            <h2 id="titulo-horas">Horas de la semana</h2>
            <p className="ayuda">
              {rangoFechas(lunesHoras, sumarDias(lunesHoras, 6))}
              {horas.personas.length > 0 && ` · ${horas.personas.length} ${horas.personas.length === 1 ? "persona" : "personas"} con horas`}
              {horas.sinHoras > 0 && ` · ${horas.sinHoras} sin horas`}
            </p>
          </div>
          <nav className="filtro-segmentado" aria-label="Semana">
            <Link href="/panel" className={verHoras !== "pasada" ? "activo" : ""} aria-current={verHoras !== "pasada" ? "true" : undefined} scroll={false}>Esta semana</Link>
            <Link href="/panel?horas=pasada" className={verHoras === "pasada" ? "activo" : ""} aria-current={verHoras === "pasada" ? "true" : undefined} scroll={false}>Semana pasada</Link>
          </nav>
        </div>
        {horas.personas.length ? (
          <GraficaHoras personas={horas.personas} maximoMin={horas.maximoMin} lunes={lunesHoras} />
        ) : (
          <p className="vacio">Aún no hay horas registradas en esta semana.</p>
        )}
      </section>
      {alta.completa && pendientes.length === 0 && (
        <p className="todo-en-orden"><span aria-hidden>✓</span> Todo en orden: no hay nada pendiente por atender.</p>
      )}

      <div className="seccion-cabecera">
        <h2>En turno ahora</h2>
        {presentes.length > 0 && <span>{presentes.length} {presentes.length === 1 ? "persona" : "personas"}</span>}
      </div>
      {presentes.length === 0 ? (
        <p className="vacio">Nadie está en turno en este momento.</p>
      ) : (
        <ul className="en-turno">
          {presentes.map((p) => (
            <li key={p.trabajadorId}>
              <span className={`punto ${p.estado === "en_pausa" ? "pausa" : ""}`} aria-hidden />
              <div>
                <Link href={`/panel/trabajadores/${p.trabajadorId}/semana`}>{p.nombre}</Link>{" "}
                <span className={`insignia-estado ${p.estado === "en_pausa" ? "insignia-aviso" : "insignia-ok"}`}>
                  {p.estado === "en_pausa" ? "En pausa" : "Trabajando"}
                </span>
              </div>
              <div className="tiempo">
                {p.desde ? (
                  <>
                    desde {p.desde.startsWith(hoy) ? p.desde.slice(11) : `${fechaConDia(p.desde.slice(0, 10)).slice(0, -5)}, ${p.desde.slice(11)}`}
                    <small>{duracion(p.desde, ahora)} en turno</small>
                  </>
                ) : (
                  "—"
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {(hoyHorario.conHorario > 0 || hoyHorario.ausentes.length > 0) && (
        <>
          <div className="seccion-cabecera">
            <h2>Frente al horario de hoy</h2>
            <Link href="/panel/configuracion#horarios">Horarios</Link>
          </div>
          {hoyHorario.festivo && (
            <p className="vacio">
              Hoy es día de descanso obligatorio ({hoyHorario.festivo}, art. 74 LFT): no se marca a nadie sin entrada. Si
              alguien trabaja, le corresponde salario doble además del de ese día (art. 75).
            </p>
          )}
          {hoyHorario.ausentes.length > 0 && (
            <p className="ayuda ausentes-hoy">
              <strong>Ausentes hoy:</strong>{" "}
              {hoyHorario.ausentes.map((p, i) => (
                <span key={p.trabajadorId}>
                  {i > 0 && ", "}
                  <Link href={`/panel/trabajadores/${p.trabajadorId}#vacaciones`}>{p.nombre}</Link> ({ETIQUETA_CORTA_AUSENCIA[p.tipo]})
                </span>
              ))}
            </p>
          )}
          {hoyHorario.tarde.length === 0 && hoyHorario.sinEntrada.length === 0 ? (
            !hoyHorario.festivo && hoyHorario.conHorario > 0 && (
              <p className="vacio">Nadie ha llegado tarde y todos los turnos que ya empezaron tienen entrada.</p>
            )
          ) : (
            <ul className="en-turno horario-hoy">
              {hoyHorario.sinEntrada.map((p) => (
                <li key={`s-${p.trabajadorId}`}>
                  <span className="punto pausa" aria-hidden />
                  <div>
                    <Link href={`/panel/trabajadores/${p.trabajadorId}/semana`}>{p.nombre}</Link>{" "}
                    <span className="insignia-estado insignia-aviso">Sin checar entrada</span>
                  </div>
                  <div className="tiempo">entra a las {p.programada}</div>
                </li>
              ))}
              {hoyHorario.tarde.map((p) => (
                <li key={`t-${p.trabajadorId}`}>
                  <span className="punto pausa" aria-hidden />
                  <div>
                    <Link href={`/panel/trabajadores/${p.trabajadorId}/semana`}>{p.nombre}</Link>{" "}
                    <span className="insignia-estado insignia-neutra">{p.minutos} min tarde</span>
                  </div>
                  <div className="tiempo">entró a las {p.entrada}</div>
                </li>
              ))}
            </ul>
          )}
          <p className="ayuda">
            Es informativo: una entrada sin checar puede ser una falta, un permiso o una checada olvidada. Revísalo con la
            persona antes de actuar; Checador no descuenta nada. Para recibirlo por correo, activa el aviso en{" "}
            <Link href="/panel/configuracion#avisos">Configuración → Avisos</Link>.
          </p>
        </>
      )}

      <section className="form-panel integridad">
        <div>
          <h2>Integridad de la bitácora</h2>
          <p className="ayuda">
            Comprueba que ningún registro haya sido alterado directamente en la base de datos (cadena de hashes SHA-256).
            Hazlo antes de entregar información a una autoridad.
          </p>
        </div>
        <FormAccion accion={verificarIntegridad} boton="Verificar ahora"><></></FormAccion>
      </section>
    </>
  );
}
