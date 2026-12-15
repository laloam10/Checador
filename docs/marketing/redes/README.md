# Publicaciones orgánicas de Checador (Instagram y Facebook de Jemba)

Primera tanda, preparada el 2026-12-15. Las piezas nuevas (`redes-*.png`, 4:5) se generan con
`node docs/marketing/anuncios/generar.cjs redes`. Las de anuncios se reutilizan desde `apps/web/public/anuncios/`.
Sin amenazas de multas ni promesas de «cumplimiento garantizado» (CLAUDE.md). Fundamento legal:
`docs/analisis-legal.md` §2 y §3.

**Fuente de verdad:** `publicaciones.json` (fecha, imágenes en `jpg/` y texto de cada publicación). Si cambias un
texto aquí, cámbialo también allá.

Publicación automática en Instagram: `scripts/instagram-publicar.mjs` (API de Instagram de Meta). Ensayo sin publicar:
`node scripts/instagram-publicar.mjs <id>`; publicar: `--publicar`. Cada publicación hecha queda en `publicadas.json`
y el script no la repite. El token es un secreto de red del entorno de Claude Code para `graph.facebook.com` (token de
usuario del sistema del portafolio de Jemba), nunca en el código, en Vercel ni en la app. Las imágenes se sirven
desde el repositorio público en GitHub fijadas a un commit; si el repositorio se vuelve privado, usar `IG_BASE_URL`.

A mano: Meta Business Suite → Planificador → Crear publicación, subir las imágenes en el orden indicado, pegar el
texto y programar.

| # | Fecha sugerida | Piezas (en orden) |
|---|---|---|
| 1 | mié 16 dic, 12:00 | Carrusel `redes-ley-1.png` … `redes-ley-5.png` |
| 2 | vie 18 dic, 12:00 | `redes-jornada-40.png` |
| 3 | lun 22 dic, 12:00 | Carrusel `2-carrusel-1.png` … `2-carrusel-4.png` (1:1) |
| 4 | lun 5 ene, 12:00 | `4-precio-4x5.png` |
| 5 | mié 7 ene, 12:00 | `5-prueba-4x5.png` |

Del 24 de diciembre al 1 de enero no se publica (poca atención de dueños de negocio).

## 1. Carrusel: lo que tu negocio debe saber

> El 1 de enero de 2027 entran en vigor las reglas de la Secretaría del Trabajo sobre el registro electrónico de jornada. Te lo resumimos en cuatro puntos:
>
> 1. Qué pide la ley: registrar de forma electrónica la entrada y la salida de cada persona, y entregar ese registro a la autoridad cuando lo pida (LFT, art. 132, fr. XXXIV).
> 2. Desde cuándo: 1 de enero de 2027. Quién está obligado y quién no lo definen esas reglas.
> 3. Lo más importante: si la persona trabajadora y quien la emplea acuerdan el registro, hace prueba plena.
> 4. Cómo lo resuelve Checador: acuerdo firmado, confirmación semanal de horas y registros que no se borran.
>
> Desde $180 al mes hasta 5 personas, más IVA. Conoce Checador en jemba.mx/productos/checador (enlace en el perfil).
>
> Contenido informativo; no es asesoría legal.
>
> #RegistroDeJornada #LeyFederalDelTrabajo #Pymes #RecursosHumanos #Jalisco

## 2. La jornada baja cada año

> La jornada máxima ordinaria baja cada 1 de enero: 48 horas en 2026, 46 en 2027, 44 en 2028, 42 en 2029 y 40 en 2030 (LFT, art. 59; transitorio segundo del decreto publicado en el DOF el 1 de mayo de 2026).
>
> ¿Tus horarios ya están listos para las 46 horas de 2027? Checador calcula jornada y tiempo extra con el límite de cada año, sin hojas de cálculo.
>
> Más información: jemba.mx/productos/checador (enlace en el perfil).
>
> #Jornada40Horas #LeyFederalDelTrabajo #Pymes #Nómina #RecursosHumanos

## 3. Carrusel: sin aparatos

> ¿Todavía con lista en papel o reloj checador? Con Checador tu personal checa desde su celular; quien no tiene, en una tableta de tu negocio con su número de empleado y su PIN. Nada que comprar ni instalar.
>
> Desde $180 al mes hasta 5 personas, más IVA. jemba.mx/productos/checador (enlace en el perfil).
>
> #RelojChecador #ControlDeAsistencia #Pymes #Restaurantes #Comercio

## 4. Precio

> 20 personas por $460 al mes, más IVA. En Checador pagas por persona, en tramos: hasta 5 personas son $180 y cada persona extra cuesta entre $9 y $20, sin brincos de plan. Nada que comprar ni instalar y 14 días de prueba sin tarjeta.
>
> jemba.mx/productos/checador (enlace en el perfil).
>
> #ControlDeAsistencia #Pymes #RegistroDeJornada #Nómina

## 5. Prueba en juicio

> Cada semana tu trabajador revisa sus horas en su celular y las confirma, o te dice qué está mal. Nada se borra: una corrección queda como registro nuevo junto al original.
>
> En un juicio laboral, al patrón le toca probar la jornada (LFT, art. 784, fr. VIII). Con Checador tienes registros que tu propio personal revisó.
>
> jemba.mx/productos/checador (enlace en el perfil).
>
> Contenido informativo; no es asesoría legal.
>
> #RegistroDeJornada #DerechoLaboral #Pymes #RecursosHumanos
