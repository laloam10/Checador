import { guardarRotacion } from "@/app/panel/acciones";
import { FormAccion } from "@/components/panel/FormAccion";
import type { HorarioFila } from "@/lib/horarios";
import { MAX_PASOS_ROTACION, type RotacionFila } from "@/lib/rotaciones";

/**
 * Formulario para crear o editar una rotación semanal: nombre, el horario de cada semana en orden
 * y la semana en que empieza la primera. El descanso semanal no rota (art. 69 LFT).
 */
export function FormRotacion({ r, horarios, lunesActual }: { r?: RotacionFila; horarios: HorarioFila[]; lunesActual: string }) {
  return (
    <FormAccion accion={guardarRotacion} boton={r ? "Guardar cambios" : "Crear rotación"} limpiar={!r} className="form-panel form-rotacion">
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className="campos">
        <label>Nombre<input name="nombre" required maxLength={60} defaultValue={r?.nombre ?? ""} placeholder="Ej.: Tres turnos" /></label>
        <label>
          Empieza la semana del
          <input name="inicio" type="date" required defaultValue={r?.inicio ?? lunesActual} />
          <span className="ayuda">Esa semana toca el horario de la semana 1. Se toma el lunes de la semana que elijas.</span>
        </label>
      </div>
      <ol className="pasos-rotacion">
        {Array.from({ length: MAX_PASOS_ROTACION }, (_, i) => (
          <li key={i}>
            <label>
              <span>Semana {i + 1}{i >= 2 && <span className="opcional"> (opcional)</span>}</span>
              <select name={`horario_${i + 1}`} defaultValue={r?.horarios[i] ?? ""} required={i < 2}>
                <option value="">{i < 2 ? "Elige un horario" : "—"}</option>
                {horarios.map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ol>
      <p className="ayuda">
        Después de la última semana vuelve a empezar. El día de descanso de cada persona no cambia: se configura en su ficha.
      </p>
    </FormAccion>
  );
}
