-- =============================================================================
-- Checador: correo de bienvenida al propietario
--
-- Al registrar una empresa, su propietario recibe un correo con los primeros pasos (horarios,
-- personal, acuerdos y kiosco), un botón para descargar la guía rápida en PDF y cómo entrar al
-- panel. Es un correo de servicio, no publicidad: uno por empresa y propietario.
--
-- Usa el mismo mecanismo que los avisos a los clientes (migración 20261208000001): pg_net,
-- Resend, los secretos de Vault y la bitácora correos_clientes, con el tipo nuevo 'bienvenida'.
-- La revisión de cada hora (revisar_correos_clientes) anota si Resend lo aceptó.
--
-- Cuándo: pg_cron cada 5 minutos revisa las empresas creadas en las últimas 24 horas. Por eso
-- las empresas que ya existían antes de esta migración (de más de un día) no lo reciben.
-- Si Resend lo rechaza, se reintenta en la siguiente vuelta, hasta 3 intentos.
-- Sin Vault, pg_net o los secretos (Supabase local, CI) no se envía nada.
-- =============================================================================

alter table public.correos_clientes drop constraint correos_clientes_tipo_check;
alter table public.correos_clientes add constraint correos_clientes_tipo_check
  check (tipo in ('borrado', 'cambio', 'bienvenida'));

-- -----------------------------------------------------------------------------
-- Texto del correo
-- -----------------------------------------------------------------------------
-- La afirmación sobre el acuerdo es la misma de la guía rápida: el registro electrónico hace
-- prueba plena si se acredita que fue acordado (LFT, art. 132, fr. XXXIV; docs/analisis-legal.md).
create function public._correo_bienvenida(p_razon_social text, p_correo text, p_remitente text, p_url_app text)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_guia  text := p_url_app || '/manual/guia-rapida-checador.pdf';
  v_panel text := p_url_app || '/panel';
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

-- -----------------------------------------------------------------------------
-- A quién: propietarios de empresas creadas en las últimas 24 horas, sin bienvenida enviada
-- (o en camino) y con menos de 3 intentos.
-- -----------------------------------------------------------------------------
create function public.bienvenidas_por_enviar(p_ahora timestamptz default now())
returns table (empresa_id uuid, razon_social text, correo text)
language sql stable set search_path = '' as $$
  select e.id, e.razon_social, p.correo
    from public.empresas e
    cross join lateral public._propietarios(e.id) p
   where e.creado_en > p_ahora - interval '1 day'
     and e.creado_en <= p_ahora
     and not exists (select 1 from public.correos_clientes c
                      where c.tipo = 'bienvenida' and c.empresa_id = e.id and c.correo = p.correo
                        and c.estado is distinct from 'fallido')
     and (select count(*) from public.correos_clientes c
           where c.tipo = 'bienvenida' and c.empresa_id = e.id and c.correo = p.correo) < 3
$$;

create function public.enviar_bienvenidas(p_ahora timestamptz default now()) returns integer
language plpgsql set search_path = '' as $$
declare
  v_sec     jsonb := public._resend_secretos();
  v_correos jsonb := '[]';
  v_filas   jsonb := '[]';
  v_total   integer := 0;
  v_sol     bigint;
  r         record;
begin
  if v_sec is null then
    return 0;
  end if;
  for r in select * from public.bienvenidas_por_enviar(p_ahora) loop
    v_correos := v_correos || jsonb_build_array(public._correo_bienvenida(
      r.razon_social, r.correo, v_sec ->> 'remitente', v_sec ->> 'url_app'));
    v_filas := v_filas || jsonb_build_array(jsonb_build_object('empresa_id', r.empresa_id, 'correo', r.correo));
    -- Resend acepta hasta 100 correos por petición en /emails/batch.
    if jsonb_array_length(v_correos) = 100 then
      v_sol := public._resend_enviar(v_sec, v_correos);
      insert into public.correos_clientes (tipo, empresa_id, correo, solicitud_id)
      select 'bienvenida', x.empresa_id, x.correo, v_sol from jsonb_to_recordset(v_filas) as x(empresa_id uuid, correo text);
      v_total := v_total + 100;
      v_correos := '[]';
      v_filas := '[]';
    end if;
  end loop;
  if jsonb_array_length(v_correos) > 0 then
    v_sol := public._resend_enviar(v_sec, v_correos);
    insert into public.correos_clientes (tipo, empresa_id, correo, solicitud_id)
    select 'bienvenida', x.empresa_id, x.correo, v_sol from jsonb_to_recordset(v_filas) as x(empresa_id uuid, correo text);
    v_total := v_total + jsonb_array_length(v_correos);
  end if;
  return v_total;
end;
$$;

-- Nadie de la API ejecuta estas funciones: las llama pg_cron.
revoke execute on function
  public._correo_bienvenida(text, text, text, text),
  public.bienvenidas_por_enviar(timestamptz),
  public.enviar_bienvenidas(timestamptz)
from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Programación: cada 5 minutos. La revisión de entregas ya corre cada hora (20261208000001).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('checador-bienvenidas', '*/5 * * * *', 'select public.enviar_bienvenidas()');
  end if;
end;
$$;
