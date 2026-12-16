-- La bienvenida menciona el reporte por correo (20261218000001_reporte_correo.sql), que viene
-- apagado por omisión: sin esta línea casi nadie lo descubre. Misma función que
-- 20261215000001_correo_bienvenida.sql más ese párrafo; conserva sus permisos.

create or replace function public._correo_bienvenida(p_razon_social text, p_correo text, p_remitente text, p_url_app text)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_guia  text := p_url_app || '/manual/guia-rapida-checador.pdf';
  v_panel text := p_url_app || '/panel';
  v_avisos text := p_url_app || '/panel/configuracion#avisos';
  v_sitio text := regexp_replace(p_url_app, '^https?://', '');
  v_li    text := '<li style="margin:0 0 10px">';
  v_html  text;
  v_texto text;
begin
  v_html := '<p style="margin:0 0 12px;font-size:17px;font-weight:700">Te damos la bienvenida a Checador</p>'
    || format('<p style="margin:0 0 12px"><strong>%s</strong> ya está registrada. Estos son los pasos para que tu personal empiece a registrar su jornada:</p>',
              public._html(p_razon_social))
    || '<ol style="margin:0 0 4px;padding-left:20px">'
    || v_li || '<strong>Define tus horarios</strong> en Configuración → Horarios. Sirven para ver retardos; no descuentan nada.</li>'
    || v_li || '<strong>Da de alta a tu personal</strong> en Trabajadores, una persona a la vez o varias desde Excel. '
            || 'Con correo checan desde su celular; con número de empleado y PIN, en un kiosco.</li>'
    || v_li || '<strong>Firma los acuerdos de registro</strong> desde el primer día, también en Trabajadores. '
            || 'Sin acuerdo firmado, los registros no hacen prueba plena (Ley Federal del Trabajo, artículo 132, fracción XXXIV).</li>'
    || '<li style="margin:0"><strong>Si alguien no tiene celular</strong>, prepara un kiosco en una tableta desde Accesos.</li>'
    || '</ol>'
    || format('<p style="margin:16px 0 12px"><strong>¿Quieres un resumen por correo?</strong> En '
              '<a href="%s" style="color:#24560c;font-weight:600">Configuración → Avisos</a> puedes recibir cada lunes, o el día 1 '
              'de cada mes, quién no checó, las objeciones de tu personal y las vacaciones sin confirmar. Viene apagado.</p>',
              public._html(v_avisos))
    || public._correo_boton(v_guia, 'Descargar la guía rápida (PDF)')
    || '<p style="margin:0 0 12px">La guía trae estos pasos con más detalle, lo que hace tu personal y las preguntas frecuentes. '
    || 'También la encuentras al pie del panel.</p>'
    || format('<p style="margin:0">Para entrar al panel abre <a href="%s" style="color:#24560c;font-weight:600">%s</a> con este mismo correo; te llegará un código.</p>',
              public._html(v_panel), public._html(v_sitio));

  v_texto := E'Te damos la bienvenida a Checador\n\n'
    || format(E'%s ya está registrada. Estos son los pasos para que tu personal empiece a registrar su jornada:\n\n', p_razon_social)
    || E'1. Define tus horarios en Configuración → Horarios. Sirven para ver retardos; no descuentan nada.\n'
    || E'2. Da de alta a tu personal en Trabajadores, una persona a la vez o varias desde Excel. Con correo checan desde su celular; con número de empleado y PIN, en un kiosco.\n'
    || E'3. Firma los acuerdos de registro desde el primer día, también en Trabajadores. Sin acuerdo firmado, los registros no hacen prueba plena (Ley Federal del Trabajo, artículo 132, fracción XXXIV).\n'
    || E'4. Si alguien no tiene celular, prepara un kiosco en una tableta desde Accesos.\n\n'
    || format('¿Quieres un resumen por correo? En Configuración → Avisos (%s) puedes recibir cada lunes, o el día 1 de cada mes, '
              'quién no checó, las objeciones de tu personal y las vacaciones sin confirmar. Viene apagado.', v_avisos)
    || E'\n\n'
    || format(E'Guía rápida en PDF: %s\n', v_guia)
    || E'La guía trae estos pasos con más detalle, lo que hace tu personal y las preguntas frecuentes. También la encuentras al pie del panel.\n\n'
    || format('Para entrar al panel abre %s con este mismo correo; te llegará un código.', v_panel);

  return jsonb_build_object(
    'from', p_remitente,
    'to', jsonb_build_array(p_correo),
    'subject', 'Te damos la bienvenida a Checador: tus primeros pasos',
    'html', public._correo_marco(v_html,
      format('Recibes este correo porque registraste %s en Checador con esta dirección.', public._html(p_razon_social))),
    'text', v_texto);
end;
$$;
