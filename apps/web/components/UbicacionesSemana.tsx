import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";
import { UbicacionChecada, type UbicacionFila } from "@/components/UbicacionChecada";
import { diaYFecha } from "@/lib/formato";

const ETIQUETA: Record<string, string> = { entrada: "Entrada", salida: "Salida", inicio_pausa: "Inicio de pausa", fin_pausa: "Fin de pausa" };

export interface ChecadaConUbicacion {
  id: number;
  tipo: string;
  /** Hora local del centro: YYYY-MM-DDTHH:mm */
  local: string;
}

/**
 * Ubicación de las checadas de la persona en Mis registros: a la vista solo el día en cuestión (hoy, o en una semana
 * pasada el último día con checadas); el resto de la semana, plegado y agrupado por día.
 */
export function UbicacionesSemana({ checadas, ubicaciones, hoy, semanaActual, llaveMapa }: {
  checadas: ChecadaConUbicacion[];
  ubicaciones: Map<number, UbicacionFila>;
  hoy: string;
  /** La semana mostrada incluye hoy. */
  semanaActual: boolean;
  llaveMapa: string | null;
}) {
  const porDia = new Map<string, ChecadaConUbicacion[]>();
  for (const c of [...checadas].sort((a, b) => a.local.localeCompare(b.local))) {
    const dia = c.local.slice(0, 10);
    porDia.set(dia, [...(porDia.get(dia) ?? []), c]);
  }
  const dias = [...porDia.keys()];
  // El día en cuestión: hoy si la semana lo incluye (aunque aún no tenga checadas); si no, el último con checadas.
  const foco = semanaActual || dias.length === 0 ? hoy : dias.at(-1)!;
  const anteriores = dias.filter((d) => d !== foco).reverse();
  const delFoco = porDia.get(foco) ?? [];
  const otras = anteriores.flatMap((d) => porDia.get(d)!);
  const fuera = otras.filter((c) => ubicaciones.get(c.id)?.estado === "ok" && ubicaciones.get(c.id)?.dentro === false).length;

  return (
    <section className="ubicaciones" aria-labelledby="titulo-ubicaciones">
      <h2 id="titulo-ubicaciones">Ubicación de tus checadas</h2>
      <p className="ayuda">Solo al momento de checar, para ver si fue en tu centro de trabajo. No cambia tus horas y se borra a los 90 días.</p>

      <div className="ubic-tarjeta">
        <div className="ubic-cabecera">
          <strong>{foco === hoy ? "Hoy" : "Último día con checadas"}</strong>
          <span>{diaYFecha(foco)}</span>
        </div>
        {delFoco.length ? (
          <Lista checadas={delFoco} ubicaciones={ubicaciones} llaveMapa={llaveMapa} />
        ) : (
          <p className="ubic-vacio">Hoy aún no tienes checadas con ubicación.</p>
        )}
      </div>

      {anteriores.length > 0 && (
        <ul className="ajustes ubic-anteriores">
          <li>
            <Plegable className="ajuste" id="ubicacion-semana" abierto={false} resumen={
              <ResumenAjuste nivel={3} icono="📍" titulo={foco === hoy ? "Días anteriores de la semana" : "Resto de la semana"}
                detalle={`${otras.length} ${otras.length === 1 ? "checada" : "checadas"} en ${anteriores.length} ${anteriores.length === 1 ? "día" : "días"}`}
                etiqueta={fuera ? { texto: `${fuera} fuera del centro`, clase: "insignia-aviso" } : null} />
            }>
              <div className="ajuste-cuerpo">
                {anteriores.map((d) => (
                  <div key={d} className="ubic-dia">
                    <h4>{diaYFecha(d)}</h4>
                    <Lista checadas={porDia.get(d)!} ubicaciones={ubicaciones} llaveMapa={llaveMapa} />
                  </div>
                ))}
              </div>
            </Plegable>
          </li>
        </ul>
      )}
    </section>
  );
}

function Lista({ checadas, ubicaciones, llaveMapa }: {
  checadas: ChecadaConUbicacion[];
  ubicaciones: Map<number, UbicacionFila>;
  llaveMapa: string | null;
}) {
  return (
    <ul className="ubic-lista">
      {checadas.map((c) => (
        <li key={c.id}>
          <span className="ubic-hora">{c.local.slice(11, 16)}</span>
          <span className="ubic-tipo">{ETIQUETA[c.tipo] ?? c.tipo}</span>
          <span className="ubic-estado"><UbicacionChecada u={ubicaciones.get(c.id)!} llaveMapa={llaveMapa} /></span>
        </li>
      ))}
    </ul>
  );
}
