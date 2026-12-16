import { aHoraLocal } from "@checador/jornada";
import { FormExportar } from "@/components/panel/FormExportar";
import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";
import { VerificarArchivo } from "@/components/panel/VerificarArchivo";
import { lunesDe, sumarDias } from "@/lib/fechas";
import { requierePanel } from "@/lib/panel";
import { fechaHora, rangoFechas } from "@/lib/formato";

const FORMATO: Record<string, string> = { pdf: "PDF", csv_bitacora: "CSV bitácora", csv_resumen: "CSV resumen" };

export default async function Exportar({ searchParams }: { searchParams: Promise<{ trabajador?: string; desde?: string; hasta?: string }> }) {
  const ctx = await requierePanel();
  const { trabajador, desde, hasta } = await searchParams;
  // El reporte por correo enlaza aquí con el periodo ya elegido.
  const fechaValida = (f?: string) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f)) ? f : null);
  const desdeUrl = fechaValida(desde);
  const hastaUrl = fechaValida(hasta);
  const periodoUrl = desdeUrl && hastaUrl && desdeUrl <= hastaUrl ? { desde: desdeUrl, hasta: hastaUrl } : null;
  const [{ data: trabajadores }, { data: exportaciones }] = await Promise.all([
    ctx.supabase.from("trabajadores").select("id, nombre, fecha_baja").eq("empresa_id", ctx.empresa.id).order("nombre"),
    ctx.supabase
      .from("exportaciones")
      .select("id, formato, desde, hasta, generado_en, hash_archivo, cadena_integra, trabajadores(nombre)")
      .eq("empresa_id", ctx.empresa.id)
      .order("generado_en", { ascending: false })
      .limit(20),
  ]);
  const hoy = aHoraLocal(new Date(), ctx.empresa.zonaHoraria).slice(0, 10);
  const lista = (trabajadores ?? []).map((t) => ({ id: t.id, nombre: t.nombre, baja: Boolean(t.fecha_baja) }));
  const inicial = trabajador === "todos" || lista.some((t) => t.id === trabajador) ? trabajador! : (lista[0]?.id ?? "todos");

  const recientes = exportaciones ?? [];
  const renglon = (x: (typeof recientes)[number]) => (
            <li key={x.id} className="renglon">
              <ResumenAjuste icono="📄" nivel={3}
                titulo={((Array.isArray(x.trabajadores) ? x.trabajadores[0] : x.trabajadores) as { nombre: string } | null)?.nombre ?? "Todo el personal"}
                detalle={<>
                  {rangoFechas(x.desde, x.hasta)} · {FORMATO[x.formato]} · emitida {fechaHora(x.generado_en, ctx.empresa.zonaHoraria)}
                  <span className="comprobante renglon-huella">Huella {String(x.hash_archivo).replace(/^\\x/, "").slice(0, 16)}…</span>
                </>}
                etiqueta={x.cadena_integra ? null : { texto: "Bitácora alterada al emitir", clase: "insignia-error" }} />
            </li>
  );

  return (
    <>
      <h1>Exportar para inspección o juicio</h1>
      <p className="ayuda">
        Cada archivo queda registrado con su huella digital (SHA-256), quién lo emitió y el estado de la bitácora en ese
        momento. Así puedes demostrar después que un archivo entregado no fue modificado.
      </p>
      <section className="form-exportar-seccion">
        <h2>Generar archivo</h2>
        <FormExportar trabajadores={lista} inicial={inicial}
          desde={periodoUrl?.desde ?? sumarDias(lunesDe(hoy), -28)} hasta={periodoUrl?.hasta ?? sumarDias(lunesDe(hoy), -1)} />
      </section>

      <Plegable className="ajuste ajuste-suelto" id="verificar" abierto={false} resumen={
        <ResumenAjuste icono="🔍" titulo="Verificar un archivo"
          detalle="Comprueba que un PDF o CSV emitido por Checador no fue modificado" />
      }>
        <div className="ajuste-cuerpo">
          <p className="ayuda">
            ¿Te entregaron o reenviaron un archivo emitido por Checador? Compruébalo aquí: si alguien cambió un solo
            dato, la huella no coincidirá. El archivo no se sube; la huella se calcula en tu navegador.
          </p>
          <VerificarArchivo />
        </div>
      </Plegable>

      <h2>Exportaciones recientes</h2>
      {recientes.length === 0 ? (
        <p className="vacio">Aún no hay exportaciones.</p>
      ) : (
        <>
          <ul className="ajustes renglones">{recientes.slice(0, 5).map(renglon)}</ul>
          {recientes.length > 5 && (
            <details className="mas-datos ver-mas">
              <summary>Ver {recientes.length - 5 === 1 ? "1 exportación más" : `${recientes.length - 5} exportaciones más`}</summary>
              <ul className="ajustes renglones">{recientes.slice(5).map(renglon)}</ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
