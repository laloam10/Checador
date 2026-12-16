"use client";

import { Isotipo } from "@/components/Marca";
import { useCallback, useEffect, useRef, useState } from "react";
import { QrKiosco, useQrKiosco } from "@/components/QrKiosco";
import { useVersionNueva } from "@/lib/useVersionNueva";
import { obtenerUbicacion } from "@/lib/ubicacionCliente";
import type { UbicacionCaptura } from "@/lib/ubicacion";
import { aHoraLocal } from "@checador/jornada";
import { ahoraServidor, registrarHoraServidor, sincronizarReloj, type TipoCaptura } from "@/lib/cola";
import {
  descartarRechazadosKiosco,
  encolarKiosco,
  enviarKiosco,
  leerPendientesKiosco,
  sincronizarColaKiosco,
  type PendienteKiosco,
} from "@/lib/colaKiosco";
import type { Reconstruccion, ResultadoSemana } from "@checador/jornada";
import { sumarDias } from "@/lib/fechas";
import { TablaSemana } from "./TablaSemana";
import { Teclado } from "./Teclado";
import { diaYFecha, fechaHora } from "@/lib/formato";
import { TextoAcuerdo } from "@/components/TextoAcuerdo";

type Paso =
  | { tipo: "numero" }
  | { tipo: "pin" }
  | { tipo: "verificando" }
  | {
      tipo: "acciones";
      nombre: string;
      estado: "fuera" | "trabajando" | "en_pausa";
      desde: string | null;
      acuerdo: AcuerdoPendiente | null;
      semanas: SemanaPorRevisar[];
      vacaciones: VacacionesPorConfirmar[];
    }
  | { tipo: "vacaciones"; nombre: string; vacaciones: VacacionesPorConfirmar[]; objetando: boolean; aviso?: string }
  | {
      tipo: "semana";
      nombre: string;
      semanas: SemanaPorRevisar[];
      datos: { semana: ResultadoSemana; reconstruccion: Reconstruccion } | null;
      objetando: boolean;
      aviso?: string;
    }
  | { tipo: "acuerdo"; nombre: string; acuerdo: AcuerdoPendiente }
  | { tipo: "acciones-sin-red" }
  | { tipo: "ayuda" }
  | { tipo: "listo"; titulo: string; detalle: string; aviso?: boolean; nombre?: string; hora?: string };

const ETIQUETA: Record<TipoCaptura, string> = {
  entrada: "Entrada",
  salida: "Salida",
  inicio_pausa: "Inicio de pausa",
  fin_pausa: "Fin de pausa",
};

interface SemanaPorRevisar {
  lunes: string;
  clase: "sin_respuesta" | "corregida";
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
const nombreSemana = (lunes: string) => `del ${fechaCorta(lunes)} al ${fechaCorta(sumarDias(lunes, 6))}`;

/** Vacaciones terminadas que la persona no ha confirmado (art. 784 fr. X LFT); el texto lo arma la base de datos. */
interface VacacionesPorConfirmar {
  id: string;
  texto: string;
}

interface AcuerdoPendiente {
  id: string;
  version: number;
  contenido: string;
  folio: string;
}

const INACTIVIDAD_MS = 20_000;
const LECTURA_MS = 4 * 60_000; // acuerdo, semana o vacaciones: tiempo para leer con calma
const CONFIRMACION_MS = 4_000;
// Ayuda «¿Cómo checo?»: tiempo para leerla; luego vuelve sola al teclado.
const AYUDA_MS = 60_000;
// Con versión nueva, el kiosco se recarga tras este tiempo en reposo.
const REPOSO_ACTUALIZAR_MS = 10_000;
// Sin nadie frente al kiosco, pasa a la pantalla de reposo (reloj grande y nombre del negocio).
const PANTALLA_REPOSO_MS = 45_000;
// Freno contra un ciclo de recargas si tras recargar siguiera viendo otra versión.
const ENTRE_RECARGAS_MS = 10 * 60_000;
const CLAVE_RECARGA = "checador:kiosco:recarga";

// El kiosco no se mueve: su ubicación se refresca cada 5 minutos y se usa la más reciente al checar.
const UBICACION_CADA_MS = 5 * 60_000;
const UBICACION_VIGENTE_MS = 15 * 60_000;

export function Kiosco({
  empresa,
  centro,
  zonaHoraria,
  ubicacion = false,
  qr = false,
  avisoPrivacidad = null,
}: {
  empresa: string;
  centro: string | null;
  zonaHoraria: string;
  /** Su centro registra la ubicación del kiosco al checar (nunca impide checar). */
  ubicacion?: boolean;
  /** Su centro muestra un QR que el personal lee desde la app del celular (migración 20261217000001_qr_centro.sql). */
  qr?: boolean;
  /** Aviso de privacidad de la empresa: se muestra como texto (un enlace sacaría a la tableta del kiosco). */
  avisoPrivacidad?: string | null;
}) {
  const [paso, setPaso] = useState<Paso>({ tipo: "numero" });
  const [numero, setNumero] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reloj, setReloj] = useState("");
  const [hoy, setHoy] = useState("");
  const [dormido, setDormido] = useState(false);
  const [enLinea, setEnLinea] = useState(true);
  const [pendientes, setPendientes] = useState<PendienteKiosco[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [comentario, setComentario] = useState("");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qrVigente = useQrKiosco(qr && enLinea);
  const ultimaUbicacion = useRef<{ u: UbicacionCaptura; en: number } | null>(null);

  useEffect(() => {
    if (!ubicacion) return;
    const tomar = () => obtenerUbicacion(10_000, 60_000).then((u) => (ultimaUbicacion.current = { u, en: Date.now() }));
    void tomar();
    const cada = setInterval(tomar, UBICACION_CADA_MS);
    return () => clearInterval(cada);
  }, [ubicacion]);

  /** La ubicación reciente del kiosco; si no hay, la pide sin hacer esperar más de 2 s. */
  async function ubicacionActual(): Promise<UbicacionCaptura | undefined> {
    if (!ubicacion) return undefined;
    const u = ultimaUbicacion.current;
    if (u && u.u.estado === "ok" && Date.now() - u.en < UBICACION_VIGENTE_MS) return u.u;
    return obtenerUbicacion(2000, UBICACION_VIGENTE_MS);
  }

  const reiniciar = useCallback(() => {
    setPaso({ tipo: "numero" });
    setNumero("");
    setPin("");
    setComentario("");
    setEnviando(false);
  }, []);

  const recargarCola = useCallback(async () => setPendientes(await leerPendientesKiosco()), []);

  const sincronizar = useCallback(async () => {
    await sincronizarColaKiosco();
    await recargarCola();
  }, [recargarCola]);

  // Reloj, red, sincronización periódica y pantalla siempre encendida.
  useEffect(() => {
    setEnLinea(navigator.onLine);
    void sincronizarReloj().then(sincronizar);
    const actualizarReloj = () => {
      const local = aHoraLocal(ahoraServidor(), zonaHoraria);
      setReloj(local.slice(11));
      setHoy(local.slice(0, 10));
    };
    actualizarReloj();
    const tick = setInterval(actualizarReloj, 1000);
    const periodico = setInterval(() => navigator.onLine && void sincronizar(), 60_000);
    const online = () => {
      setEnLinea(true);
      void sincronizar();
    };
    const offline = () => setEnLinea(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);

    let bloqueo: WakeLockSentinel | null = null;
    const pedirPantalla = () =>
      navigator.wakeLock?.request("screen").then((b) => (bloqueo = b)).catch(() => {});
    void pedirPantalla();
    const visible = () => document.visibilityState === "visible" && void pedirPantalla();
    document.addEventListener("visibilitychange", visible);

    return () => {
      clearInterval(tick);
      clearInterval(periodico);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visible);
      void bloqueo?.release();
    };
  }, [sincronizar, zonaHoraria]);

  // Versión nueva: el kiosco no tiene quien pulse "Actualizar", así que se recarga solo, pero
  // únicamente en reposo (pantalla del número, vacía, sin nada enviándose). Antes de recargar
  // termina de enviar la cola; lo que quede pendiente sigue guardado en este dispositivo
  // (IndexedDB) y se envía después de recargar sin duplicarse (identificador único por checada).
  const versionNueva = useVersionNueva();
  const enReposo = paso.tipo === "numero" && !numero && !enviando;
  const reposo = useRef(enReposo);
  useEffect(() => {
    reposo.current = enReposo;
  });
  useEffect(() => {
    if (!versionNueva || !enReposo) return;
    let cancelado = false;
    const t = setTimeout(async () => {
      if (!navigator.onLine) return;
      await sincronizarColaKiosco().catch(() => 0);
      if (cancelado || !reposo.current) return;
      const ultima = Number(sessionStorage.getItem(CLAVE_RECARGA) ?? 0);
      if (Date.now() - ultima < ENTRE_RECARGAS_MS) return;
      sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
      window.location.reload();
    }, REPOSO_ACTUALIZAR_MS);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [versionNueva, enReposo]);

  // Al confirmar, una vibración corta (dos si quedó guardada sin conexión), en tabletas que la tienen.
  useEffect(() => {
    if (paso.tipo !== "listo") return;
    try {
      navigator.vibrate?.(paso.aviso ? [70, 80, 70] : 60);
    } catch {
      // sin vibración
    }
  }, [paso]);

  // Pantalla de reposo: tras un rato sin uso en la pantalla del número. Cualquier toque o
  // tecla reinicia la espera; tocar la pantalla de reposo vuelve al teclado sin marcar nada.
  useEffect(() => {
    if (!enReposo || dormido) return;
    let t = setTimeout(() => setDormido(true), PANTALLA_REPOSO_MS);
    const actividad = () => {
      clearTimeout(t);
      t = setTimeout(() => setDormido(true), PANTALLA_REPOSO_MS);
    };
    window.addEventListener("pointerdown", actividad);
    window.addEventListener("keydown", actividad);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", actividad);
      window.removeEventListener("keydown", actividad);
    };
  }, [enReposo, dormido]);
  useEffect(() => {
    if (!dormido) return;
    setError(null);
    const despertar = () => setDormido(false);
    window.addEventListener("keydown", despertar);
    return () => window.removeEventListener("keydown", despertar);
  }, [dormido]);

  // Vuelve al inicio por inactividad (nadie debe ver el paso de otra persona).
  useEffect(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    if (paso.tipo === "numero" && !numero) return;
    const espera = paso.tipo === "listo" ? CONFIRMACION_MS : paso.tipo === "acuerdo" || paso.tipo === "semana" || paso.tipo === "vacaciones" ? LECTURA_MS : paso.tipo === "ayuda" ? AYUDA_MS : INACTIVIDAD_MS;
    temporizador.current = setTimeout(reiniciar, espera);
    return () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, [paso, numero, pin, comentario, reiniciar]);

  async function identificar() {
    setError(null);
    setPaso({ tipo: "verificando" });
    const inicio = Date.now();
    let r: Response;
    try {
      r = await fetch("/api/kiosco/identificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, pin }),
      });
    } catch {
      // Sin conexión: no se puede verificar ahora; se ofrecen todas las acciones y se verifica al reconectar.
      setPaso({ tipo: "acciones-sin-red" });
      return;
    }
    const c = (await r.json().catch(() => ({}))) as {
      nombre?: string;
      estado?: "fuera" | "trabajando" | "en_pausa";
      desde?: string | null;
      acuerdoPendiente?: AcuerdoPendiente | null;
      semanasPorRevisar?: SemanaPorRevisar[];
      vacacionesPorConfirmar?: VacacionesPorConfirmar[];
      error?: string;
      horaServidor?: string;
    };
    if (c.horaServidor) registrarHoraServidor(c.horaServidor, inicio, Date.now());
    if (r.status === 401) {
      window.location.href = "/entrar?siguiente=/kiosco";
      return;
    }
    if (!r.ok) {
      setError(c.error ?? "No se pudo verificar.");
      setNumero("");
      setPin("");
      setPaso({ tipo: "numero" });
      return;
    }
    setPaso({
      tipo: "acciones",
      nombre: c.nombre ?? "",
      estado: c.estado ?? "fuera",
      desde: c.desde ?? null,
      acuerdo: c.acuerdoPendiente ?? null,
      semanas: c.semanasPorRevisar ?? [],
      vacaciones: c.vacacionesPorConfirmar ?? [],
    });
  }

  /** Confirma u objeta el primer periodo de la lista; si quedan más, muestra el siguiente. */
  async function responderVacaciones(nombre: string, vacaciones: VacacionesPorConfirmar[], respuesta: "confirma" | "objeta") {
    if (enviando) return;
    setEnviando(true);
    const v = vacaciones[0]!;
    try {
      const r = await fetch("/api/kiosco/vacaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, pin, ausenciaId: v.id, respuesta, comentario }),
      });
      const c = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        setError(c.error ?? "No se pudo registrar tu respuesta.");
        reiniciar();
        return;
      }
      const hecho = respuesta === "confirma" ? "Vacaciones confirmadas." : "Tu respuesta se envió a tu empresa.";
      const restantes = vacaciones.slice(1);
      setComentario("");
      if (restantes.length) {
        setPaso({ tipo: "vacaciones", nombre, vacaciones: restantes, objetando: false, aviso: hecho });
        return;
      }
      setPaso({ tipo: "listo", titulo: respuesta === "confirma" ? "Vacaciones confirmadas" : "Respuesta enviada", detalle: nombre });
      setNumero("");
      setPin("");
    } catch {
      setError("Sin conexión: tu respuesta no se envió. Intenta de nuevo con internet.");
      reiniciar();
    } finally {
      setEnviando(false);
    }
  }

  /** Muestra la primera semana pendiente de la lista, calculada en el servidor. */
  async function abrirSemana(nombre: string, semanas: SemanaPorRevisar[], aviso?: string) {
    setError(null);
    setComentario("");
    setPaso({ tipo: "semana", nombre, semanas, datos: null, objetando: false, aviso });
    try {
      const r = await fetch("/api/kiosco/semana", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, pin, lunes: semanas[0]!.lunes }),
      });
      const c = (await r.json().catch(() => ({}))) as {
        error?: string;
        semana?: ResultadoSemana;
        reconstruccion?: Reconstruccion;
      };
      if (!r.ok || !c.semana || !c.reconstruccion) {
        setError(c.error ?? "No se pudo cargar la semana.");
        reiniciar();
        return;
      }
      setPaso({ tipo: "semana", nombre, semanas, datos: { semana: c.semana, reconstruccion: c.reconstruccion }, objetando: false, aviso });
    } catch {
      setError("Sin conexión: tus semanas solo se pueden revisar con internet.");
      reiniciar();
    }
  }

  async function responderSemana(nombre: string, semanas: SemanaPorRevisar[], respuesta: "conforme" | "objeta") {
    if (enviando) return;
    setEnviando(true);
    const lunes = semanas[0]!.lunes;
    try {
      const r = await fetch("/api/kiosco/conformidad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, pin, lunes, respuesta, comentario }),
      });
      const c = (await r.json().catch(() => ({}))) as { error?: string; comprobante?: { cadena_secuencia?: number } };
      if (!r.ok) {
        setError(c.error ?? "No se pudo registrar tu respuesta.");
        reiniciar();
        return;
      }
      const hecho = `${respuesta === "conforme" ? "Confirmaste" : "Objetaste"} la semana ${nombreSemana(lunes)} (registro n.º ${c.comprobante?.cadena_secuencia ?? "—"}).`;
      const restantes = semanas.slice(1);
      setEnviando(false);
      if (restantes.length) {
        await abrirSemana(nombre, restantes, hecho);
        return;
      }
      setPaso({
        tipo: "listo",
        titulo: respuesta === "conforme" ? "Semana confirmada" : "Objeción enviada",
        detalle: `${nombre} · ${nombreSemana(lunes)} · registro n.º ${c.comprobante?.cadena_secuencia ?? "—"}`,
      });
      setNumero("");
      setPin("");
      setComentario("");
    } catch {
      setError("Sin conexión: tu respuesta no se envió. Intenta de nuevo con internet.");
      reiniciar();
    } finally {
      setEnviando(false);
    }
  }

  async function checar(tipo: TipoCaptura) {
    if (enviando) return;
    setEnviando(true);
    const hora = ahoraServidor();
    const u = await ubicacionActual();
    const datos = { idCliente: crypto.randomUUID(), numero, pin, tipo, ...(u ? { ubicacion: u } : {}) };
    const r = await enviarKiosco(datos);
    if (r.tipo === "ok") {
      const h = r.horaEfectiva ? aHoraLocal(r.horaEfectiva, zonaHoraria).slice(11) : aHoraLocal(hora, zonaHoraria).slice(11);
      setPaso({ tipo: "listo", titulo: `${ETIQUETA[tipo]} registrada`, detalle: `${r.nombre} · ${h}`, nombre: r.nombre, hora: h });
    } else if (r.tipo === "sin-red" || r.tipo === "sesion") {
      await encolarKiosco({ ...datos, horaDispositivo: hora.toISOString() });
      await recargarCola();
      setPaso({
        tipo: "listo",
        titulo: `${ETIQUETA[tipo]} guardada sin conexión`,
        detalle: "Se enviará sola al volver la conexión",
        hora: aHoraLocal(hora, zonaHoraria).slice(11),
        aviso: true,
      });
      if (r.tipo === "sesion") window.location.href = "/entrar?siguiente=/kiosco";
    } else {
      setError(r.mensaje);
      reiniciar();
      return;
    }
    setNumero("");
    setPin("");
    setEnviando(false);
  }

  async function firmarAcuerdo(acuerdo: AcuerdoPendiente, nombre: string) {
    if (enviando) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/kiosco/firmar-acuerdo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, pin, acuerdoId: acuerdo.id, acepto: true }),
      });
      const c = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        setError(c.error ?? "No se pudo registrar la firma.");
        reiniciar();
        return;
      }
      setPaso({ tipo: "listo", titulo: "Acuerdo firmado", detalle: `${nombre} · versión ${acuerdo.version} · folio ${acuerdo.folio}` });
      setNumero("");
      setPin("");
    } catch {
      setError("Sin conexión: el acuerdo solo se puede firmar con internet.");
      reiniciar();
    } finally {
      setEnviando(false);
    }
  }

  const rechazados = pendientes.filter((p) => p.rechazo);
  const porEnviar = pendientes.length - rechazados.length;

  // Se mueve unos píxeles cada minuto para no marcar la pantalla de la tableta (siempre encendida).
  const minuto = Number(reloj.slice(3, 5)) || 0;
  const deriva = { x: ((minuto * 37) % 41) - 20, y: ((minuto * 53) % 41) - 20 };

  return (
    <main className="kiosco">
      {dormido && (
        <div className="kiosco-reposo" onClick={() => setDormido(false)} aria-label="Toca la pantalla para checar" role="button" tabIndex={-1}>
          <div className={qrVigente ? "reposo-contenido con-qr" : "reposo-contenido"} style={{ transform: `translate(${deriva.x}px, ${deriva.y}px)` }}>
            <p className="reposo-empresa"><Isotipo tamano={30} />{empresa}</p>
            {centro && <p className="reposo-centro">{centro}</p>}
            <p className="reposo-reloj">{reloj.slice(0, 5) || "--:--"}</p>
            {hoy && <p className="reposo-fecha">{diaYFecha(hoy)}</p>}
            <p className="reposo-toca"><span className="reposo-punto" aria-hidden />Toca la pantalla para checar</p>
            {qrVigente && <QrKiosco qr={qrVigente} />}
          </div>
          {(!enLinea || porEnviar > 0 || rechazados.length > 0) && (
            <p className="reposo-estado">
              {!enLinea
                ? "Sin conexión: las checadas se guardan y se envían al volver la red"
                : porEnviar > 0
                  ? `${porEnviar} checada(s) por enviar`
                  : `${rechazados.length} checada(s) sin conexión rechazadas: el supervisor debe revisarlas`}
            </p>
          )}
        </div>
      )}
      <header className="kiosco-cabecera">
        <Isotipo tamano={26} />
        <span>
          {empresa}
          {centro ? ` · ${centro}` : ""}
        </span>
        {!enLinea && <span className="etiqueta">sin conexión</span>}
      </header>

      {/* En la confirmación la hora grande es la de la checada: no se repite el reloj. */}
      {paso.tipo !== "listo" && <div className="reloj">{reloj || "--:--:--"}</div>}

      {error && <p className="mensaje mensaje-error">{error}</p>}

      {paso.tipo === "numero" && (
        <section className="kiosco-paso">
          <h1>Número de empleado</h1>
          <output className="pantalla-numero" aria-label="Número capturado">{numero || " "}</output>
          <Teclado valor={numero} max={10} min={1} onCambio={(v) => { setError(null); setNumero(v); }}
            onOk={() => setPaso({ tipo: "pin" })} />
          <button className="enlace" onClick={() => { setNumero(""); setPaso({ tipo: "ayuda" }); }}>¿Cómo checo?</button>
          {qrVigente && !numero && <QrKiosco qr={qrVigente} compacto />}
        </section>
      )}

      {/* La misma ayuda que la hoja impresa del kiosco (public/manual/hoja-kiosco.pdf), en pantalla:
          un enlace al PDF sacaría a la tableta del kiosco y la siguiente persona lo encontraría abierto. */}
      {paso.tipo === "ayuda" && (
        <section className="kiosco-paso kiosco-ayuda">
          <h1>Cómo checar aquí</h1>
          <p className="ayuda">Necesitas tu número de empleado y tu PIN.</p>
          <ol className="kiosco-ayuda-pasos">
            <li><span><strong>Tu número de empleado.</strong> Tecléalo y toca OK.</span></li>
            <li><span><strong>Tu PIN.</strong> Tecléalo y toca OK. Que nadie lo vea.</span></li>
            <li><span><strong>Revisa tu nombre y elige</strong> entrada, pausa o salida: solo aparece lo que te toca. Abajo ves tus pendientes, si tienes.</span></li>
            <li><span><strong>Listo.</strong> Espera la palomita ✓. La pantalla vuelve sola al inicio.</span></li>
          </ol>
          <ul className="kiosco-ayuda-dudas">
            <li><strong>¿Aparece «Firmar mi acuerdo»?</strong> Tócalo, léelo con calma (tienes {LECTURA_MS / 60_000} minutos) y, si estás de acuerdo, fírmalo con tu PIN. Si tienes dudas, pregunta antes de firmar.</li>
            <li><strong>¿Aparece «Revisar mis horas»?</strong> Revisa la tabla y elige «Mis horas son correctas» o «Algo no es correcto». Es voluntario.</li>
            <li><strong>¿Aparece «Confirmar mis vacaciones»?</strong> Si las disfrutaste en las fechas que dice, elige «Sí, las disfruté». Si no, «No es correcto» y explica qué.</li>
            {/* 5 intentos y 15 minutos: supabase/migrations/20261106000001_kiosco_pin.sql */}
            <li><strong>¿PIN incorrecto?</strong> Después de 5 intentos tu PIN se bloquea 15 minutos. Si lo olvidaste, pide uno nuevo a tu supervisor.</li>
            <li><strong>¿Sin internet?</strong> Checa normal: tu registro se guarda con la hora y se envía cuando vuelva la conexión.</li>
            <li><strong>¿Olvidaste checar?</strong> Avisa a tu supervisor para que lo registre. Nunca cheques por otra persona.</li>
          </ul>
          <button className="principal" onClick={reiniciar}>Volver a checar</button>
        </section>
      )}

      {(paso.tipo === "pin" || paso.tipo === "verificando") && (
        <section className="kiosco-paso">
          <h1>PIN</h1>
          <output className="pantalla-numero" aria-label="PIN capturado">{"•".repeat(pin.length) || " "}</output>
          <Teclado valor={pin} max={6} min={4} onCambio={setPin} onOk={identificar}
            deshabilitado={paso.tipo === "verificando"} />
          <button className="enlace" onClick={reiniciar}>Cancelar</button>
        </section>
      )}

      {paso.tipo === "acciones" && (
        <section className="kiosco-paso">
          <div className="kiosco-persona">
            <span className="kiosco-iniciales" aria-hidden>
              {paso.nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase()}
            </span>
            <h1>Hola, {paso.nombre.split(" ")[0]}</h1>
            <p className={`estado kiosco-estado-${paso.estado}`}>
              {paso.estado === "fuera" && "Fuera de turno"}
              {paso.estado === "trabajando" && `Trabajando desde las ${paso.desde}`}
              {paso.estado === "en_pausa" && "En pausa"}
            </p>
          </div>
          <div className="acciones">
            {paso.estado === "fuera" && (
              <button className="principal" disabled={enviando} onClick={() => checar("entrada")}>Registrar entrada</button>
            )}
            {paso.estado === "trabajando" && (
              <>
                <button className="secundario" disabled={enviando} onClick={() => checar("inicio_pausa")}>Iniciar pausa</button>
                <button className="principal salida" disabled={enviando} onClick={() => checar("salida")}>Registrar salida</button>
              </>
            )}
            {paso.estado === "en_pausa" && (
              <button className="principal" disabled={enviando} onClick={() => checar("fin_pausa")}>Terminar pausa</button>
            )}
            {(paso.acuerdo || paso.semanas.length > 0 || paso.vacaciones.length > 0) && (
              <ul className="kiosco-pendientes" aria-label="Tus pendientes">
                {paso.acuerdo && (
                  <li>
                    <button aria-label="Tienes un acuerdo por firmar"
                      onClick={() => setPaso({ tipo: "acuerdo", nombre: paso.nombre, acuerdo: paso.acuerdo! })}>
                      <span className="kiosco-pendiente-icono" aria-hidden>📄</span>
                      <span className="kiosco-pendiente-texto">
                        <strong>Firmar mi acuerdo</strong>
                        <small>Tu empresa ya lo firmó; léelo y fírmalo con tu PIN</small>
                      </span>
                    </button>
                  </li>
                )}
                {paso.semanas.length > 0 && (
                  <li>
                    <button aria-label={`Revisar mis horas (${paso.semanas.length} ${paso.semanas.length === 1 ? "semana" : "semanas"})`}
                      onClick={() => abrirSemana(paso.nombre, paso.semanas)}>
                      <span className="kiosco-pendiente-icono" aria-hidden>📅</span>
                      <span className="kiosco-pendiente-texto">
                        <strong>Revisar mis horas</strong>
                        <small>{paso.semanas.length === 1 ? "1 semana por revisar" : `${paso.semanas.length} semanas por revisar`}</small>
                      </span>
                    </button>
                  </li>
                )}
                {paso.vacaciones.length > 0 && (
                  <li>
                    <button aria-label="Confirmar mis vacaciones"
                      onClick={() => { setComentario(""); setPaso({ tipo: "vacaciones", nombre: paso.nombre, vacaciones: paso.vacaciones, objetando: false }); }}>
                      <span className="kiosco-pendiente-icono" aria-hidden>🏖️</span>
                      <span className="kiosco-pendiente-texto">
                        <strong>Confirmar mis vacaciones</strong>
                        <small>{paso.vacaciones.length === 1 ? "Dinos si las disfrutaste" : `${paso.vacaciones.length} periodos por confirmar`}</small>
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            )}
            <button className="enlace" onClick={reiniciar}>Cancelar</button>
          </div>
        </section>
      )}

      {paso.tipo === "acuerdo" && (
        <section className="kiosco-paso">
          <h1>Acuerdo de registro de jornada</h1>
          <p className="ayuda">Versión {paso.acuerdo.version} · folio {paso.acuerdo.folio}. Léelo con calma.</p>
          <TextoAcuerdo texto={paso.acuerdo.contenido} />
          <div className="acciones">
            <button className="principal" disabled={enviando} onClick={() => firmarAcuerdo(paso.acuerdo, paso.nombre)}>
              Leí el acuerdo y lo firmo con mi PIN
            </button>
            <button className="enlace" onClick={reiniciar}>Ahora no</button>
          </div>
        </section>
      )}

      {paso.tipo === "semana" && (
        <section className="kiosco-paso kiosco-semana">
          {paso.aviso && <p className="mensaje mensaje-ok">{paso.aviso}</p>}
          <h1>Semana {nombreSemana(paso.semanas[0]!.lunes)}</h1>
          <p className="ayuda">
            {paso.nombre}
            {paso.semanas.length > 1 && ` · te quedan ${paso.semanas.length} semanas por revisar`}
          </p>
          {paso.semanas[0]!.clase === "corregida" && (
            <p className="aviso">Tu empleador hizo cambios después de tu objeción. Revisa si ahora es correcta.</p>
          )}
          {!paso.datos ? (
            <p className="vacio">Cargando…</p>
          ) : (
            <>
              <TablaSemana lunes={paso.semanas[0]!.lunes} semana={paso.datos.semana} reconstruccion={paso.datos.reconstruccion} />
              {paso.objetando ? (
                <div className="acciones">
                  <label>
                    ¿Qué no es correcto?
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={comentario}
                      onChange={(e) => setComentario(e.target.value)}
                      placeholder="Por ejemplo: el jueves salí a las 18:00, no a las 17:00."
                    />
                  </label>
                  <button className="principal" disabled={enviando || !comentario.trim()}
                    onClick={() => responderSemana(paso.nombre, paso.semanas, "objeta")}>
                    Enviar objeción
                  </button>
                  <button className="enlace" onClick={() => setPaso({ ...paso, objetando: false })}>Volver</button>
                </div>
              ) : (
                <div className="acciones">
                  <button className="principal" disabled={enviando}
                    onClick={() => responderSemana(paso.nombre, paso.semanas, "conforme")}>
                    Mis horas son correctas
                  </button>
                  <button className="secundario" disabled={enviando} onClick={() => setPaso({ ...paso, objetando: true })}>
                    Algo no es correcto
                  </button>
                  <p className="ayuda">Tu respuesta queda firmada con tu PIN. Es voluntaria: si no respondes, no se considera que estés de acuerdo.</p>
                  <button className="enlace" onClick={reiniciar}>Ahora no</button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {paso.tipo === "vacaciones" && (
        <section className="kiosco-paso">
          {paso.aviso && <p className="mensaje mensaje-ok">{paso.aviso}</p>}
          <h1>Mis vacaciones</h1>
          <p className="ayuda">
            {paso.nombre}
            {paso.vacaciones.length > 1 && ` · te quedan ${paso.vacaciones.length} periodos por confirmar`}
          </p>
          <p className="texto-confirmacion">«{paso.vacaciones[0]!.texto}»</p>
          {paso.objetando ? (
            <div className="acciones">
              <label>
                ¿Qué no es correcto?
                <textarea rows={3} maxLength={2000} value={comentario} onChange={(e) => setComentario(e.target.value)}
                  placeholder="Por ejemplo: el lunes sí trabajé; regresé antes." />
              </label>
              <button className="principal" disabled={enviando || !comentario.trim()}
                onClick={() => responderVacaciones(paso.nombre, paso.vacaciones, "objeta")}>
                Enviar
              </button>
              <button className="enlace" onClick={() => setPaso({ ...paso, objetando: false })}>Volver</button>
            </div>
          ) : (
            <div className="acciones">
              <button className="principal" disabled={enviando} onClick={() => responderVacaciones(paso.nombre, paso.vacaciones, "confirma")}>
                Sí, las disfruté
              </button>
              <button className="secundario" disabled={enviando} onClick={() => setPaso({ ...paso, objetando: true })}>
                No es correcto
              </button>
              <p className="ayuda">Tu respuesta queda firmada con tu PIN y no se puede cambiar.</p>
              <button className="enlace" onClick={reiniciar}>Ahora no</button>
            </div>
          )}
        </section>
      )}

      {paso.tipo === "acciones-sin-red" && (
        <section className="kiosco-paso">
          <h1>Sin conexión</h1>
          <p className="aviso">Tu PIN se verificará cuando vuelva la conexión. Elige lo que vas a registrar:</p>
          <div className="acciones acciones-2">
            {(Object.keys(ETIQUETA) as TipoCaptura[]).map((t) => (
              <button key={t} className={t === "entrada" ? "principal" : "secundario"} disabled={enviando} onClick={() => checar(t)}>
                {ETIQUETA[t]}
              </button>
            ))}
          </div>
          <button className="enlace" onClick={reiniciar}>Cancelar</button>
        </section>
      )}

      {paso.tipo === "listo" && (
        <section className={`kiosco-paso kiosco-listo ${paso.aviso ? "listo-aviso" : ""}`} role="status"
          style={{ "--confirmacion": `${CONFIRMACION_MS}ms` } as React.CSSProperties}>
          <svg className="listo-icono" viewBox="0 0 96 96" aria-hidden>
            <circle className="listo-aro" cx="48" cy="48" r="42" />
            {paso.aviso
              ? <path className="listo-trazo" d="M48 26v24l14 9" />
              : <path className="listo-trazo" d="M29 49l13 13 26-28" />}
          </svg>
          <h1>{paso.titulo}</h1>
          {paso.nombre && <p className="listo-nombre">{paso.nombre}</p>}
          {paso.hora && <p className="listo-hora">{paso.hora}</p>}
          {!paso.nombre && <p className="listo-detalle">{paso.detalle}</p>}
          <button type="button" className="listo-siguiente" onClick={reiniciar}>Siguiente persona</button>
          <span className="listo-cuenta" aria-hidden />
        </section>
      )}

      <footer className="kiosco-pie">
        {ubicacion && <span>Este kiosco registra su ubicación al checar.</span>}
        {avisoPrivacidad && <span>Aviso de privacidad de {empresa}: {avisoPrivacidad.replace(/^https:\/\//, "")}</span>}
        {porEnviar > 0 && <span>{porEnviar} checada(s) pendientes de enviar</span>}
        {rechazados.length > 0 && (
          <details>
            <summary>{rechazados.length} checada(s) sin conexión rechazadas</summary>
            <ul>
              {rechazados.map((p) => (
                <li key={p.idCliente}>
                  N.º {p.numero} · {ETIQUETA[p.tipo]} {fechaHora(p.horaDispositivo, zonaHoraria)}: {p.rechazo}
                </li>
              ))}
            </ul>
            <p>El supervisor debe capturarlas desde el panel con su motivo.</p>
            <button className="enlace" onClick={() => descartarRechazadosKiosco().then(recargarCola)}>Quitar de la lista</button>
          </details>
        )}
      </footer>
    </main>
  );
}
