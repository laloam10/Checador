import { FormAccion } from "@/components/panel/FormAccion";
import { Plegable } from "@/components/panel/Plegable";
import { ResumenAjuste } from "@/components/panel/ResumenAjuste";
import { BotonUbicacionCentro } from "@/components/panel/UbicacionCentro";
import { esGestor, requierePanel, ZONAS_MX } from "@/lib/panel";
import { guardarCentro } from "../acciones";

interface Centro {
  id: string;
  nombre: string;
  direccion: string | null;
  zona_horaria: string;
  pausa_puede_salir: boolean;
  ubicacion_celular: boolean;
  ubicacion_kiosco: boolean;
  qr_kiosco: boolean;
  latitud: number | null;
  longitud: number | null;
  radio_m: number;
}

function CamposCentro({ c, zonaDefecto }: { c?: Centro; zonaDefecto: string }) {
  return (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="campos">
        <label>Nombre<input name="nombre" required defaultValue={c?.nombre ?? ""} /></label>
        <label>Dirección (opcional)<input name="direccion" defaultValue={c?.direccion ?? ""} /></label>
        <label>
          Zona horaria
          <select name="zona_horaria" defaultValue={c?.zona_horaria ?? zonaDefecto}>
            {ZONAS_MX.map((z) => <option key={z.zona} value={z.zona}>{z.etiqueta}</option>)}
          </select>
        </label>
      </div>
      <label className="casilla-linea">
        <input type="checkbox" name="pausa_puede_salir" defaultChecked={c?.pausa_puede_salir ?? true} />
        El personal puede salir del lugar durante la pausa de comida
      </label>
      <p className="ayuda">
        Si no puede salir, el tiempo de la pausa cuenta como jornada de trabajo (art. 64 LFT). Esto se aplica
        automáticamente a las checadas del celular y del kiosco.
      </p>
      <details className="mas-datos ubicacion-centro" open={Boolean(c?.ubicacion_celular || c?.ubicacion_kiosco)}>
        <summary>Ubicación al checar (opcional)</summary>
        <p className="ayuda">
          Registra dónde estaba el dispositivo al momento de checar y si estaba dentro del radio del centro. Nunca impide
          checar: sin permiso o sin señal, la checada se registra igual. Se borra a los 90 días. El GPS puede fallar en
          interiores y se puede falsear: tómalo como un indicio, no como prueba.
        </p>
        <label className="casilla-linea">
          <input type="checkbox" name="ubicacion_celular" defaultChecked={c?.ubicacion_celular ?? false} />
          En los celulares de las personas de este centro
        </label>
        <label className="casilla-linea">
          <input type="checkbox" name="ubicacion_kiosco" defaultChecked={c?.ubicacion_kiosco ?? false} />
          En el kiosco de este centro
        </label>
        <div className="campos">
          <label>Latitud<input name="latitud" type="number" step="0.00001" min="-90" max="90" inputMode="decimal" defaultValue={c?.latitud ?? ""} /></label>
          <label>Longitud<input name="longitud" type="number" step="0.00001" min="-180" max="180" inputMode="decimal" defaultValue={c?.longitud ?? ""} /></label>
          <label>Radio del centro (metros)<input name="radio_m" type="number" min="25" max="5000" step="5" defaultValue={c?.radio_m ?? 150} /></label>
        </div>
        <BotonUbicacionCentro />
        <p className="ayuda nota-aviso">
          Al activarla o quitarla, los acuerdos de registro de las personas de este centro quedan desactualizados: el
          acuerdo debe decir que se registra la ubicación, así que deben firmar una versión nueva. Actualiza también tu
          aviso de privacidad.
        </p>
      </details>
      <details className="mas-datos ubicacion-centro" open={Boolean(c?.qr_kiosco)}>
        <summary>QR en el kiosco (opcional)</summary>
        <p className="ayuda">
          El kiosco de este centro muestra un QR que cambia cada 30 segundos. Quien checa con su celular lo lee desde la
          app Checador y su checada queda marcada como verificada en el lugar. Es opcional para la persona: sin leerlo,
          la checada se registra igual. No usa GPS. Un compañero podría mandarle una foto del código en el momento, así
          que tómalo como un indicio, no como prueba.
        </p>
        <label className="casilla-linea">
          <input type="checkbox" name="qr_kiosco" defaultChecked={c?.qr_kiosco ?? false} />
          Mostrar el QR en el kiosco de este centro
        </label>
        <p className="ayuda nota-aviso">
          Necesitas un kiosco con sesión abierta en este centro (o un kiosco de toda la empresa, si solo tienes un centro).
          Al activarlo o quitarlo, los acuerdos de las personas de este centro que checan con celular quedan
          desactualizados: deben firmar una versión nueva.
        </p>
      </details>
    </>
  );
}

export default async function Centros() {
  const ctx = await requierePanel();
  const [{ data: centros }, { data: personal }] = await Promise.all([
    ctx.supabase
      .from("centros_trabajo")
      .select("id, nombre, direccion, zona_horaria, pausa_puede_salir, ubicacion_celular, ubicacion_kiosco, qr_kiosco, latitud, longitud, radio_m")
      .eq("empresa_id", ctx.empresa.id)
      .order("nombre"),
    ctx.supabase.from("trabajadores").select("centro_trabajo_id").eq("empresa_id", ctx.empresa.id).is("fecha_baja", null),
  ]);
  const gestor = esGestor(ctx.rol);
  const lista = (centros ?? []) as Centro[];
  const personas = new Map<string, number>();
  for (const t of personal ?? []) personas.set(t.centro_trabajo_id, (personas.get(t.centro_trabajo_id) ?? 0) + 1);
  const zona = (z: string) => ZONAS_MX.find((x) => x.zona === z)?.etiqueta ?? z;

  const zonaCorta = (z: string) => zona(z).split(" (")[0];

  return (
    <>
      <h1>Centros de trabajo</h1>
      <p className="ayuda">
        Cada sucursal o lugar de trabajo, con su zona horaria y la regla de la pausa de comida, que se aplica sola a
        todas las checadas de ese centro.
      </p>
      {gestor && (
        <Plegable className="alta-persona" id="nuevo-centro" abierto={lista.length === 0} resumen={<><span aria-hidden>＋</span> Agregar centro</>}>
          <div className="alta-cuerpo">
            <h2>Nuevo centro de trabajo</h2>
            <FormAccion accion={guardarCentro} boton="Crear centro">
              <CamposCentro zonaDefecto={ctx.empresa.zonaHoraria} />
            </FormAccion>
          </div>
        </Plegable>
      )}
      {lista.length > 0 && (
        <ul className="ajustes">
          {lista.map((c) => {
            const n = personas.get(c.id) ?? 0;
            const ubicacion = c.ubicacion_celular || c.ubicacion_kiosco
              ? `Ubicación: ${[c.ubicacion_celular && "celular", c.ubicacion_kiosco && "kiosco"].filter(Boolean).join(" y ")} · radio ${c.radio_m} m`
              : null;
            return (
              <li key={c.id}>
                <Plegable className="ajuste" id={`centro-${c.id}`} abierto={false} resumen={
                  <ResumenAjuste icono="📍" titulo={c.nombre}
                    detalle={[
                      n === 1 ? "1 persona" : `${n} personas`,
                      c.pausa_puede_salir ? "pausa: puede salir" : "pausa: cuenta como jornada (art. 64)",
                      zonaCorta(c.zona_horaria),
                      c.direccion,
                    ].filter(Boolean).join(" · ")}
                    etiqueta={ubicacion || c.qr_kiosco
                      ? { texto: [ubicacion, c.qr_kiosco && "QR en el kiosco"].filter(Boolean).join(" · "), clase: "insignia-aviso" }
                      : null} />
                }>
                  <div className="ajuste-cuerpo">
                    {gestor ? (
                      <FormAccion accion={guardarCentro} boton="Guardar">
                        <CamposCentro c={c} zonaDefecto={ctx.empresa.zonaHoraria} />
                      </FormAccion>
                    ) : (
                      <p className="ayuda">Solo el propietario o un administrador pueden cambiar los centros.</p>
                    )}
                  </div>
                </Plegable>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
