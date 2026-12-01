import { redirect } from "next/navigation";
import { FormFirmaAcuerdo } from "@/components/FormFirmaAcuerdo";
import { AvisoPrivacidadEmpresa } from "@/components/AvisoPrivacidadEmpresa";
import { Navegacion } from "@/components/Navegacion";
import { SinVinculo } from "@/components/SinVinculo";
import { folio } from "@/lib/acuerdo";
import { acuerdosDe, firmaDe, MODALIDAD } from "@/lib/acuerdosDatos";
import { misTrabajadores } from "@/lib/datos";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";
import { fechaHora } from "@/lib/formato";
import { TextoAcuerdo } from "@/components/TextoAcuerdo";
import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";

export default async function MiAcuerdo() {
  const supabase = await crearClienteServidor();
  const userId = await usuarioActual(supabase);
  if (!userId) redirect("/entrar?siguiente=/acuerdo");
  const trabajador = (await misTrabajadores(supabase, userId))[0];
  if (!trabajador) return <SinVinculo />;

  const lista = await acuerdosDe(supabase, trabajador.id);
  const vigente = lista.find((a) => firmaDe(a, "empleador") && firmaDe(a, "trabajador")) ?? null;
  const pendiente = lista.find((a) => firmaDe(a, "empleador") && !firmaDe(a, "trabajador") && a.version > (vigente?.version ?? 0)) ?? null;
  const mostrar = pendiente ?? vigente;
  const zona = trabajador.zonaHoraria;

  return (
    <main>
      <Navegacion />
      <h1>Acuerdo de registro de jornada</h1>
      {!mostrar && <p className="vacio">Tu empleador aún no te ha enviado un acuerdo para firmar.</p>}
      {pendiente && (
        <p className="mensaje mensaje-aviso">
          Tu empleador firmó la versión {pendiente.version} y espera tu firma. Léela con calma antes de firmar.
        </p>
      )}
      {!pendiente && vigente && (
        <ul className="ajustes">
          <li>
            <Plegable className="ajuste" id="texto" abierto={false} resumen={
              <ResumenAjuste icono="📄" titulo={`Acuerdo vigente · versión ${vigente.version}`}
                detalle={`Folio ${folio(vigente.contenido_hash)} · tu firma: ${MODALIDAD[firmaDe(vigente, "trabajador")!.modalidad]}, ${fechaHora(firmaDe(vigente, "trabajador")!.firmado_en, zona, true)}`}
                etiqueta={{ texto: "Firmado por ambas partes", clase: "insignia-ok" }} />
            }>
              <div className="ajuste-cuerpo">
                                <TextoAcuerdo texto={vigente.contenido} className="texto-completo" />
              </div>
            </Plegable>
          </li>
        </ul>
      )}
      {pendiente && <TextoAcuerdo texto={pendiente.contenido} className="texto-completo" />}
      {pendiente && <FormFirmaAcuerdo acuerdoId={pendiente.id} folio={folio(pendiente.contenido_hash)} />}
      <AvisoPrivacidadEmpresa empresa={trabajador.empresa} url={trabajador.avisoPrivacidad} />
    </main>
  );
}
