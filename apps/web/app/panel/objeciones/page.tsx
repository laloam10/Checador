import Link from "next/link";
import { aHoraLocal } from "@checador/jornada";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";
import { esGestor, objecionesPendientes, requierePanel } from "@/lib/panel";
import { fechaConDia, fechaHora, rangoFechas } from "@/lib/formato";
import { sumarDias } from "@/lib/fechas";

interface EnvioDia {
  fecha: string;
  total: number;
  enviados: number;
  fallidos: number;
  detalle: string | null;
}

export default async function Objeciones() {
  const ctx = await requierePanel();
  const hace60Dias = new Date(Date.now() - 60 * 864e5).toISOString();
  const [objeciones, { data: empresa }, { data: envios }] = await Promise.all([
    objecionesPendientes(ctx),
    ctx.supabase.from("empresas").select("recordatorios_conformidad").eq("id", ctx.empresa.id).single(),
    ctx.supabase
      .from("recordatorios_conformidad")
      .select("enviado_en, estado, detalle")
      .eq("empresa_id", ctx.empresa.id)
      .gte("enviado_en", hace60Dias)
      .order("enviado_en", { ascending: false })
      .limit(1000),
  ]);
  const activos = empresa?.recordatorios_conformidad ?? true;

  // Un renglón por día de envío (normalmente, cada lunes).
  const porDia = new Map<string, EnvioDia>();
  for (const e of envios ?? []) {
    const fecha = aHoraLocal(e.enviado_en, ctx.empresa.zonaHoraria).slice(0, 10);
    const d = porDia.get(fecha) ?? { fecha, total: 0, enviados: 0, fallidos: 0, detalle: null };
    d.total++;
    if (e.estado === "enviado") d.enviados++;
    if (e.estado === "fallido") {
      d.fallidos++;
      d.detalle ??= e.detalle;
    }
    porDia.set(fecha, d);
  }
  const dias = [...porDia.values()].slice(0, 6);

  return (
    <>
      <h1>Objeciones por atender</h1>
      <p className="ayuda">
        Semanas en las que el trabajador indicó que sus registros no son correctos y aún no ha vuelto a confirmar. Revisa,
        corrige con motivo y pídele que confirme de nuevo desde su app.
      </p>
      {objeciones.length === 0 ? (
        <div className="estado-vacio">
          <span className="estado-vacio-icono" aria-hidden>✓</span>
          <div>
            <strong>No hay objeciones pendientes.</strong>
            <p>Cuando alguien indique que su semana no es correcta, aparecerá aquí para que la revises.</p>
          </div>
        </div>
      ) : (
        <ul className="ajustes renglones">
          {objeciones.map((o) => (
            <li key={`${o.trabajadorId}-${o.semana}`}>
              <Link className="renglon renglon-enlace" href={`/panel/trabajadores/${o.trabajadorId}/semana?semana=${o.semana}`}>
                <ResumenAjuste icono="💬" nivel={3} titulo={o.nombre}
                  detalle={<>
                    Semana {rangoFechas(o.semana, sumarDias(o.semana, 6))} · {fechaHora(o.respondidoEn, ctx.empresa.zonaHoraria)}
                    <span className="renglon-cita">“{o.comentario}”</span>
                  </>}
                  etiqueta={{ texto: "Por revisar", clase: "insignia-aviso" }} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 id="recordatorios">Recordatorios por correo</h2>
      <div className="linea-estado">
        <span className={`insignia-estado ${activos ? "insignia-ok" : "insignia-neutra"}`}>{activos ? "Activados" : "Desactivados"}</span>
        <span className="ayuda">Cada lunes a las 10:00 (centro de México), a quien tenga semanas por revisar.</span>
        {esGestor(ctx.rol) && <Link href="/panel/configuracion#recordatorios">Cambiar en Configuración</Link>}
      </div>
      {dias.length === 0 ? (
        <p className="vacio">Todavía no se ha enviado ningún recordatorio.</p>
      ) : (
        <ul className="ajustes renglones">
          {dias.map((d) => {
            const enProceso = d.total - d.enviados - d.fallidos;
            return (
              <li key={d.fecha} className="renglon">
                <ResumenAjuste icono="✉️" nivel={3} titulo={fechaConDia(d.fecha)}
                  detalle={<>
                    {d.total === 1 ? "1 persona" : `${d.total} personas`}
                    {d.enviados > 0 && <> · {d.enviados === 1 ? "1 entregado" : `${d.enviados} entregados`} al servicio de correo</>}
                    {enProceso > 0 && <> · {enProceso} en proceso</>}
                    {d.fallidos > 0 && d.detalle && <span className="renglon-cita texto-error">{d.detalle}</span>}
                  </>}
                  etiqueta={d.fallidos > 0 ? { texto: d.fallidos === 1 ? "1 no se pudo enviar" : `${d.fallidos} no se pudieron enviar`, clase: "insignia-error" } : null} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
