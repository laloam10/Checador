import { redirect } from "next/navigation";
import { Checador } from "@/components/Checador";
import { AvisoPrivacidadEmpresa } from "@/components/AvisoPrivacidadEmpresa";
import { Navegacion } from "@/components/Navegacion";
import { SinVinculo } from "@/components/SinVinculo";
import { Pendientes } from "@/components/Pendientes";
import { aHoraLocal } from "@checador/jornada";
import { cargarEventos, misTrabajadores } from "@/lib/datos";
import { horarioEfectivo } from "@/lib/horarios";
import { horariosDeEmpresa } from "@/lib/horariosDatos";
import { miKiosco } from "@/lib/kiosco";
import { ABRIR_PDF, MANUAL } from "@/lib/manual";
import { membresiaPanel } from "@/lib/panel";
import { crearClienteServidor, usuarioActual } from "@/lib/supabase/server";

export default async function Inicio() {
  const supabase = await crearClienteServidor();
  const userId = await usuarioActual(supabase);
  if (!userId) redirect("/entrar");

  const trabajadores = await misTrabajadores(supabase, userId);
  const trabajador = trabajadores[0];
  if (!trabajador) {
    // No es trabajador: puede ser empleador o un kiosco.
    if (await membresiaPanel(supabase, userId)) redirect("/panel");
    if (await miKiosco(supabase, userId)) redirect("/kiosco");
    return <SinVinculo />;
  }

  const [esEmpleador, { data: pendiente }, { horarios, predeterminado }, { data: asignado }, { data: acceso }, { data: vacaciones }] = await Promise.all([
    membresiaPanel(supabase, userId).then(Boolean),
    supabase.rpc("acuerdo_pendiente", { p_trabajador: trabajador.id }).maybeSingle<{ version: number }>(),
    horariosDeEmpresa(supabase, trabajador.empresaId),
    supabase.from("trabajadores").select("horario_id, sin_horario_fijo, rotacion_pactada").eq("id", trabajador.id).single(),
    supabase.rpc("mi_acceso"),
    supabase.rpc("vacaciones_por_confirmar", { p_trabajador: trabajador.id }),
  ]);
  // Su horario de hoy, para que sepa qué espera su empresa (transparencia; no impide checar).
  const hoy = aHoraLocal(new Date(), trabajador.zonaHoraria).slice(0, 10);
  const horario = asignado ? horarioEfectivo(asignado, horarios, predeterminado, hoy) : null;
  const tramoHoy = horario?.dias[String(new Date(`${hoy}T12:00:00Z`).getUTCDay())];

  // Últimas 36 h: suficiente para saber si hay un turno abierto (incluido uno nocturno).
  const ahora = new Date();
  const eventos = await cargarEventos(
    supabase,
    trabajador.id,
    new Date(ahora.getTime() - 36 * 3600_000),
    new Date(ahora.getTime() + 3600_000),
  );

  return (
    <main>
      <Navegacion panel={esEmpleador} />
      <Checador
        trabajador={{
          id: trabajador.id,
          nombre: trabajador.nombre,
          empresa: trabajador.empresa,
          centro: trabajador.centro,
          zonaHoraria: trabajador.zonaHoraria,
        }}
        eventos={eventos}
        pedirUbicacion={trabajador.ubicacionCelular}
        qrCentro={trabajador.qrCentro}
        horarioHoy={horario && (
          <p className="horario-trabajador">
            {tramoHoy
              ? <>Tu horario de hoy: <strong>{tramoHoy.entrada} a {tramoHoy.salida}</strong>{tramoHoy.pausa_inicio && <> · <span className="sin-corte">comida {tramoHoy.pausa_inicio}–{tramoHoy.pausa_fin}</span></>}</>
              : "Hoy no tienes turno en tu horario."}
          </p>
        )}
        pendientes={
          <Pendientes
            acuerdo={pendiente?.version ?? null}
            vacaciones={((vacaciones ?? []) as { desde: string; hasta: string }[]).map((v) => ({ desde: v.desde, hasta: v.hasta }))}
            sugerirAcceso={(acceso as { al_salir?: string } | null)?.al_salir === "codigo"}
          />
        }
      />
      <AvisoPrivacidadEmpresa empresa={trabajador.empresa} url={trabajador.avisoPrivacidad} />
      {/* La hoja del trabajador, no la guía rápida: esa es para la empresa (alta, acuerdos y precios). */}
      <p className="ayuda-trabajador">
        ¿Dudas? <a href={MANUAL.trabajador} {...ABRIR_PDF}>Cómo checar con tu celular</a> (PDF)
      </p>
    </main>
  );
}
