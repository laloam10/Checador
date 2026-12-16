# @checador/jornada

Motor de cálculo de jornada ordinaria y tiempo extraordinario conforme a la LFT (reforma DOF 01-05-2026). Es TypeScript puro y no depende de la base de datos ni de la interfaz.

```bash
npm test          # pruebas
npm run typecheck # revisión de tipos
```

## Uso

```ts
import { calcularSemana, pagoTiempoExtraCentavos } from "@checador/jornada";

const r = calcularSemana(
  "2027-01-04", // primer día de la semana
  [{ inicio: "2027-01-04T07:00", fin: "2027-01-04T17:00" }],
  { diaDescanso: 0 },
);
r.totales;     // { trabajadoMin, ordinariaMin, extraDobleMin, extraTripleMin }
r.alertas;     // incumplimientos con su fundamento legal
pagoTiempoExtraCentavos(r, 5000); // salario de $50.00/h
```

## Reglas implementadas

| Regla | Fundamento |
|---|---|
| Jornada semanal máxima de 48, 46, 44, 42 o 40 h según el año | Art. 59, transitorio 2.º |
| Jornada diaria de 8 h diurna, 7 h nocturna y 7.5 h mixta | Art. 61 |
| Clasificación diurna, nocturna o mixta (nocturna si tiene 3.5 h o más de periodo nocturno) | Art. 60 |
| Las pausas en que el trabajador no puede salir cuentan como jornada | Art. 64 |
| Tiempo extra al doble: tope semanal de 9, 9, 10, 11 o 12 h según el año; máximo 4 h diarias y 4 días | Art. 66, transitorio 4.º |
| Tiempo extra que excede el art. 66: al triple, hasta 4 h por semana | Art. 68, 2.º párr. |
| Alertas: más de 12 h en un día, triple por encima del máximo, 7 días sin descanso, trabajo en el descanso obligatorio o en uno adicional pactado, trabajo en domingo, pacto mayor al máximo semanal | Arts. 68, 69, 71, 73 y 59 |
| Calendario de días de descanso obligatorio (festivos) y alerta de salario doble si se trabajan | Arts. 74 y 75, 3.er párr.; LGIPE art. 22 |
| Días de vacaciones por año de servicio, fecha límite para concederlas y saldo | Arts. 76 y 81 (reforma DOF 27-12-2022) |

## Interpretaciones que debe validar un abogado

Son decisiones del motor que la ley no resuelve de forma literal:

1. **Distribución pactada (art. 58, 2.º párr.):** si se pacta, el límite diario es el pactado aunque supere el del art. 61; por ejemplo, 9.6 h de lunes a viernes para descansar el sábado. Sin pacto, aplica el art. 61.
2. **Exceso semanal:** si la jornada ordinaria acumulada supera el máximo del año, el excedente se vuelve tiempo extra **empezando por los últimos días de la semana**.
3. **Asignación de horas al doble:** en orden cronológico. Un 5.º día con tiempo extra va por completo al triple, aunque quede saldo del tope semanal.
4. **Semana que cruza de un año a otro:** se aplican la menor jornada y el menor tope de horas al doble de los dos años (art. 18, interpretación más favorable al trabajador).
5. **Turnos nocturnos:** se atribuyen al día en que inician. El tipo de jornada se clasifica con el turno completo, incluidas las pausas.
6. **Exceso sobre el límite legal:** se reporta al triple y genera alerta. La ley prohíbe ese exceso, pero las horas trabajadas deben pagarse igual.
7. **Más de un día de descanso:** el art. 69 exige un día por cada seis de trabajo. El empleador marca cuál es el **descanso semanal obligatorio**; trabajarlo genera la alerta del art. 73 (salario doble). Los **días adicionales pactados** (p. ej., el sábado en una semana de 5 días) son un beneficio del contrato: trabajarlos genera una alerta distinta que no afirma el pago doble, y sus horas cuentan para el máximo semanal como cualquier otra.
8. **Checada por WhatsApp:** el art. 132 fr. XXXIV exige un registro electrónico, sin fijar el medio. Se interpreta que un mensaje enviado desde el celular de la persona (activado una vez con un código de un solo uso que entrega el empleador, y pactado en el acuerdo de registro) es un medio válido. La hora del registro es la del servidor al recibir el mensaje; un mensaje que WhatsApp entrega con más de 5 minutos de retraso **no se registra** (se pide reenviarlo), para no asentar una hora que no corresponde. Ningún modelo de IA interviene en el registro. Límite conocido: quien tenga el teléfono desbloqueado puede checar por la persona, igual que quien conoce un PIN de kiosco; además, el código de activación prueba que quien tiene ese celular lo recibió del empleador, no que el celular sea suyo. Lo mitiga la conformidad semanal.
9. **Conformidad semanal por WhatsApp:** se interpreta que la manifestación de conformidad u objeción (art. 132 fr. XXXIV) puede darse por WhatsApp si la persona ve antes el resumen de la semana. Reglas: solo vale el botón que acompaña al resumen (escribir "conforme" no registra nada); si los registros cambian después de mostrados, el botón deja de valer y se muestran de nuevo; la objeción exige explicar qué no es correcto; no hay conformidad tácita. A diferencia de la app, quien responde no tiene cuenta de usuario: lo identifica su teléfono activado, que queda en la evidencia junto con el identificador del mensaje. Un abogado debe valorar si esa identificación basta como "prueba plena".
10. **Horario y jornada pactada:** si la persona tiene un horario, su jornada pactada por día (art. 58, 2.º párr.) se calcula de él: de la entrada a la salida, menos la comida solo si en su centro de trabajo se puede salir durante la pausa (si no se puede, la pausa es tiempo efectivo, art. 64). Las señales del horario (retardo, salida anticipada, fuera de horario, día no programado) son **informativas**: no cambian el cálculo de tiempo extra, que sigue midiéndose por duración (arts. 66 a 68), no bloquean ni corrigen checadas (art. 132 fr. XXXIV) y no deben usarse para descontar salario (art. 110; las sanciones solo caben conforme a un reglamento interior, art. 423 fr. X). Tampoco van en las exportaciones para la autoridad.
11. **Volver a entrar con PIN, huella o rostro en el propio teléfono:** el acuerdo describe el acceso a la aplicación "con el correo electrónico y un código de un solo uso". Se interpreta que bloquear la sesión al salir y desbloquearla con el PIN personal (el mismo del kiosco, con su límite de intentos) es una **protección del dispositivo**, no un método de registro nuevo: el primer acceso en cada teléfono sigue siendo con el código por correo y la sesión es la misma que se abrió con él. Por eso no se cambia el texto del acuerdo ni se piden firmas nuevas. Con la sesión bloqueada la base de datos impide checar, dar conformidad, firmar y cambiar el PIN. Lo mismo con la **huella o el rostro** (passkeys, WebAuthn): el teléfono verifica a la persona y Checador solo recibe una firma que comprueba con una llave pública; la huella o el rostro nunca salen del teléfono, por lo que se sostiene "No se recaban datos biométricos" (cláusula NOVENA). Un abogado debe confirmar que no hace falta mencionarlo en el acuerdo; si hiciera falta, cambiar la cláusula SEGUNDA deja desactualizados los acuerdos firmados. El aviso de privacidad sí debe mencionar la llave pública guardada.
12. **Ubicación al checar (opcional, por centro de trabajo):** el art. 132 fr. XXXIV no exige saber dónde se registra, y la ubicación es un dato personal (aviso de privacidad, finalidad y proporcionalidad). Se interpreta que es proporcional si: (a) solo se toma al momento de checar, nunca para seguir a la persona; (b) **nunca impide registrar**: sin permiso o sin señal la checada se registra igual, porque bloquearla haría que el registro no refleje la hora real trabajada; (c) se compara contra las coordenadas y el radio del centro como **señal informativa**, que no invalida checadas ni va en las exportaciones para la autoridad; (d) se guarda fuera de la bitácora inmutable, redondeada a ~11 m, y se **borra a los 90 días**; (e) el acuerdo de registro lo dice expresamente (cláusula NOVENA), por eso activarla o quitarla deja desactualizados los acuerdos de ese centro. Límites conocidos: el GPS de un teléfono se puede falsear y en interiores puede errar cientos de metros; es un indicio, no una prueba. La persona ve su propia ubicación en "Mis registros" (derecho de acceso a sus datos). Ver el punto en un mapa manda las coordenadas de esa checada a Google, solo cuando alguien toca "ver en mapa". Un abogado debe validar el texto de la cláusula, si basta el aviso de privacidad o hace falta un consentimiento separado, y el plazo de 90 días.

13. **Días de descanso obligatorio (arts. 74 y 75):** el calendario incluye las fracciones I a VIII y, de la fr. IX, solo la jornada electoral federal ordinaria (primer domingo de junio cada tres años desde 2024; no laborable en todo el país, LGIPE art. 22). Las elecciones locales que no coinciden con la federal dependen de la ley de cada entidad y **no se incluyen**. Trabajar un festivo genera una alerta de salario doble (art. 75), pero **no cambia el cálculo de horas**: lo trabajado cuenta para la jornada y el máximo semanal como cualquier otro día; la ley no dice que un festivo reduzca el máximo semanal. Los días que suelen darse de asueto sin estar en el art. 74 (12 de diciembre, Jueves y Viernes Santo, 2 de noviembre) no son descanso obligatorio. En el tablero y en el aviso de "no ha checado", un festivo no cuenta como día programado.

14. **QR del centro en el kiosco (opcional, por centro de trabajo):** la ley no exige verificar dónde se registra. El kiosco muestra un código que cambia cada 30 segundos (HMAC con un secreto por centro que nunca sale de la base); la persona lo lee con la app y la checada queda marcada como verificada. Se interpreta que es proporcional porque: (a) **nunca impide registrar**, igual que la ubicación (interpretación 12); (b) no recaba GPS ni imágenes: la cámara solo decodifica el código en el teléfono y se guarda únicamente el resultado (válido, vencido u otro centro); (c) solo se acepta en línea y dentro de los 2 minutos siguientes a la checada, con la hora del servidor, y se aceptan los códigos de hasta 90 segundos de antigüedad; (d) es una **señal informativa**: no invalida checadas ni va en las exportaciones para la autoridad; (e) aun así indica que la persona estaba en el centro, así que el acuerdo lo dice (cláusulas SEGUNDA y NOVENA, solo para quien checa con celular) y activarlo o quitarlo deja desactualizados esos acuerdos. Límite conocido: un compañero en el centro puede mandarle una foto del código en tiempo real; es un indicio, no una prueba. A diferencia de la ubicación, el resultado no se borra a los 90 días porque no contiene coordenadas. Un abogado debe validar el texto de las cláusulas y si conservar el resultado sin plazo es proporcional.

15. **Vacaciones (arts. 76 a 81):** (a) la tabla del art. 76 se lee como 12, 14, 16, 18 y 20 días en los años 1 a 5, y a partir del sexto 2 días más por cada 5 años (22 en los años 6 a 10, 24 en los 11 a 15...), que es la lectura común del texto reformado; (b) los "días laborables" son los que la persona trabaja normalmente según su horario: no cuentan su descanso semanal, sus descansos adicionales pactados ni los descansos obligatorios del art. 74; (c) los días tomados se aplican al periodo más antiguo con días pendientes, y lo tomado antes de cumplir el año es un **anticipo** del periodo siguiente (la ley no lo prevé; se muestra aparte); (d) el aniversario de quien ingresó un 29 de febrero es el 28 en años no bisiestos; (e) pasada la fecha del art. 81 (6 meses después del aniversario) los días pendientes **no se borran**: se señalan como fuera de plazo, porque la prescripción (art. 516) la decide un tribunal; (f) el art. 78 (12 días continuos) no se valida, solo se informa; (g) Checador **no calcula el pago ni la prima vacacional** (art. 80) ni lo proporcional al terminar la relación (art. 79); (h) la confirmación de la persona de que disfrutó sus vacaciones sirve como prueba del **disfrute** (art. 784 fr. X), no del pago; (i) los días "previos" que captura la empresa al empezar a usar Checador son su declaración, no un dato verificado. (j) En la exportación (CSV resumen y PDF) cada día de ausencia aparece marcado y **en cero horas**: el tiempo extra se sigue midiendo solo con el tiempo efectivamente trabajado (arts. 58 y 66 a 68), sin reducir ni ampliar el máximo semanal en una semana con ausencias; cómo se pagan esos días (salario, subsidio del IMSS, descuento por permiso sin goce) lo decide la nómina. Las ausencias distintas de vacaciones (incapacidad, permisos, licencias) no cambian ningún cálculo: solo explican un día sin checadas y quitan a la persona de los avisos de "no ha checado". No se ofrece marcar "falta injustificada" (art. 47 fr. X: su uso para rescindir exige aviso por escrito). Un abogado debe validar la tabla, la regla del anticipo y el texto de la confirmación.

## Fuera de alcance (por ahora)

- Descanso mínimo de media hora en jornada continua (art. 63): la ley no define a partir de cuántas horas aplica.
- Cálculo del monto de la prima dominical y del pago por trabajar en el día de descanso o en un festivo: solo se generan alertas.
- Pago y prima vacacional (art. 80), vacaciones proporcionales al terminar la relación (art. 79) y de trabajos discontinuos o de temporada (art. 77).
- Festivos de elecciones locales no concurrentes con la federal (art. 74 fr. IX).
- Fechas anteriores al 2026-05-01: el motor las rechaza.
