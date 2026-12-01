import { redirect } from "next/navigation";
import { AccesoAlSalir } from "@/components/AccesoAlSalir";
import { FormPin } from "@/components/FormPin";
import { HuellaAcceso, type PasskeyFila } from "@/components/HuellaAcceso";
import { Navegacion } from "@/components/Navegacion";
import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";
import { SinVinculo } from "@/components/SinVinculo";
import { misTrabajadores } from "@/lib/datos";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

export const metadata = { title: "Checador · Acceso" };

export default async function PaginaAcceso() {
  const supabase = await crearClienteServidor();
  const userId = await usuarioActual(supabase);
  if (!userId) redirect("/entrar?siguiente=/acceso");
  const trabajador = (await misTrabajadores(supabase, userId))[0];
  if (!trabajador) return <SinVinculo />;
  const [{ data }, { data: lista }] = await Promise.all([
    supabase.rpc("mi_acceso"),
    supabase.from("passkeys").select("id, nombre, creada_en, usada_en").eq("user_id", userId).order("creada_en"),
  ]);
  const acceso = (data ?? {}) as { al_salir?: "codigo" | "pin" | "passkey"; tiene_pin?: boolean; tiene_passkey?: boolean };
  const passkeys: PasskeyFila[] = (lista ?? []).map((p) => ({
    id: p.id as string,
    nombre: p.nombre as string,
    creadaEn: p.creada_en as string,
    usadaEn: (p.usada_en as string | null) ?? null,
  }));

  const modo = acceso.al_salir ?? "codigo";
  const AL_SALIR = {
    codigo: "Pedir el código de mi correo",
    pin: "Volver a entrar con mi PIN",
    passkey: "Volver a entrar con mi huella o rostro",
  } as const;

  return (
    <main>
      <Navegacion />
      <h1>Acceso</h1>
      <p className="ayuda">
        La primera vez en cada teléfono siempre se entra con el código que llega a tu correo. Después eliges qué pasa al
        salir.
      </p>
      <ul className="ajustes">
        <li>
          <Plegable className="ajuste" id="al-salir" abierto resumen={
            <ResumenAjuste icono="🚪" titulo="Al salir de Checador" detalle={AL_SALIR[modo]} />
          }>
            <div className="ajuste-cuerpo">
              <AccesoAlSalir modo={modo} tienePin={Boolean(acceso.tiene_pin)} tienePasskey={Boolean(acceso.tiene_passkey)} />
            </div>
          </Plegable>
        </li>
        <li>
          <Plegable className="ajuste" id="huella" abierto={false} resumen={
            <ResumenAjuste icono="👆" titulo="Huella o rostro"
              detalle={passkeys.length === 0 ? "Aún no registras ninguna en este teléfono" : passkeys.length === 1 ? "1 registrada" : `${passkeys.length} registradas`}
              etiqueta={passkeys.length > 0 ? { texto: "Lista", clase: "insignia-ok" } : null} />
          }>
            <div className="ajuste-cuerpo">
              <HuellaAcceso passkeys={passkeys} />
            </div>
          </Plegable>
        </li>
        <li>
          <Plegable className="ajuste" id="pin" abierto={false} resumen={
            <ResumenAjuste icono="🔢" titulo="Mi PIN"
              detalle={acceso.tiene_pin ? "Para el kiosco y para volver a entrar" : "Aún no tienes PIN"}
              etiqueta={acceso.tiene_pin ? { texto: "Asignado", clase: "insignia-ok" } : null} />
          }>
            <div className="ajuste-cuerpo">
              <p className="ayuda">
                Con tu número de empleado y este PIN checas en el kiosco de tu centro de trabajo y, si lo elegiste en «Al
                salir», vuelves a entrar en este teléfono. No lo compartas: quien lo conozca puede checar por ti.
              </p>
              <FormPin trabajadorId={trabajador.id} />
            </div>
          </Plegable>
        </li>
      </ul>
    </main>
  );
}
