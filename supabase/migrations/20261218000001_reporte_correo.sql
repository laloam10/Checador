-- =============================================================================
-- Reporte periódico por correo para el propietario y los administradores.
--
-- Cada empresa elige si lo recibe y cada cuándo: semanal (el lunes, con la semana de lunes a
-- domingo que terminó) o mensual (el día 1, con el mes anterior). Apagado por defecto.
--
-- El correo lleva solo lo que la base puede contar sin el motor de jornada: personas, checadas,
-- ajustes del empleador, quién no checó, festivos trabajados, conformidades y pendientes. Las
-- horas, extras y alertas las calcula la app (@checador/jornada): el correo enlaza a la
-- exportación del periodo, que las calcula al momento y queda registrada con su huella.
--
-- Es informativo: no sustituye la revisión de la nómina ni es un dictamen de cumplimiento.
-- =============================================================================

alter table public.empresas add column reporte_correo text not null default 'ninguno'
  check (reporte_correo in ('ninguno', 'semanal', 'mensual'));

alter table public.correos_clientes drop constraint correos_clientes_tipo_check;
alter table public.correos_clientes add constraint correos_clientes_tipo_check
  check (tipo in ('borrado', 'cambio', 'bienvenida', 'sin_entrada', 'reporte'));

-- Un reporte por empresa y periodo (evita duplicados si el programador corre de más).
create table public.reportes_correo (
  id           bigint generated always as identity primary key,
  empresa_id   uuid not null references public.empresas (id),
  periodo      text not null check (periodo in ('semanal', 'mensual')),
  desde        date not null,
  hasta        date not null check (hasta >= desde),
  enviado_en   timestamptz not null default now(),
  solicitud_id bigint,
  unique (empresa_id, periodo, desde)
);
alter table public.reportes_correo enable row level security;
revoke all on public.reportes_correo from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Periodo que toca enviar. Semanal: lunes a miércoles desde las 8:00 (hora de la empresa), con
-- la semana anterior. Mensual: días 1 a 3 desde las 8:00, con el mes anterior. Pasado ese margen
-- ya no se manda: quien lo activa a media semana o a medio mes recibe el siguiente, no uno viejo.
-- -----------------------------------------------------------------------------
create function public._reporte_periodo(p_periodo text, p_local timestamp, p_forzar boolean default false)
returns table (desde date, hasta date)
language sql immutable parallel safe set search_path = '' as $$
  select x.desde, x.hasta
    from (
      select case p_periodo
               when 'semanal' then date_trunc('week', p_local)::date - 7
               when 'mensual' then (date_trunc('month', p_local) - interval '1 month')::date
             end as desde,
             case p_periodo
               when 'semanal' then date_trunc('week', p_local)::date - 1
               when 'mensual' then date_trunc('month', p_local)::date - 1
             end as hasta,
             case p_periodo
               when 'semanal' then p_local - date_trunc('week', p_local)
               when 'mensual' then p_local - date_trunc('month', p_local)
             end as transcurrido
    ) x
   where x.desde is not null
     and (p_forzar or (x.transcurrido >= interval '8 hours' and x.transcurrido < interval '3 days'))
$$;

-- -----------------------------------------------------------------------------
-- Lo que se cuenta del periodo (fechas en la hora local del centro de cada persona).
-- -----------------------------------------------------------------------------
create function public._reporte_datos(p_empresa uuid, p_desde date, p_hasta date) returns jsonb
language sql stable set search_path = '' as $$
  with personas as (
    -- Activas en algún día del periodo.
    select t.id, t.nombre, t.fecha_ingreso, t.fecha_baja, c.zona_horaria
      from public.trabajadores t
      join public.centros_trabajo c on c.empresa_id = t.empresa_id and c.id = t.centro_trabajo_id
     where t.empresa_id = p_empresa and t.fecha_ingreso <= p_hasta and (t.fecha_baja is null or t.fecha_baja >= p_desde)
  ), checadas as (
    -- Capturas del periodo que no se anularon (una corrección mueve la hora, no quita la checada).
    select e.id, e.trabajador_id, e.tipo, e.origen, (e.hora_efectiva at time zone p.zona_horaria)::date as fecha
      from public.eventos e join personas p on p.id = e.trabajador_id
     where e.empresa_id = p_empresa
       and e.tipo in ('entrada', 'salida', 'inicio_pausa', 'fin_pausa')
       and e.hora_efectiva >= (p_desde - 1)::timestamp at time zone 'UTC'
       and e.hora_efectiva < (p_hasta + 2)::timestamp at time zone 'UTC'
       and (e.hora_efectiva at time zone p.zona_horaria)::date between p_desde and p_hasta
       and not exists (select 1 from public.eventos a where a.corrige_evento_id = e.id and a.tipo = 'anulacion')
  ), ajustes as (
    -- Lo que hizo el empleador en el periodo: capturas por el panel, correcciones y anulaciones.
    select e.tipo, e.origen
      from public.eventos e join personas p on p.id = e.trabajador_id
     where e.empresa_id = p_empresa
       and (e.origen = 'panel' or e.tipo in ('correccion', 'anulacion'))
       and (e.hora_servidor at time zone p.zona_horaria)::date between p_desde and p_hasta
  ), sin_checadas as (
    select p.nombre from personas p where not exists (select 1 from checadas k where k.trabajador_id = p.id)
  ), festivos as (
    select d::date as fecha, public.descanso_obligatorio(d::date) as motivo
      from generate_series(p_desde, p_hasta, interval '1 day') d
     where public.descanso_obligatorio(d::date) is not null
  ), semanas as (
    -- Semanas de lunes a domingo completas dentro del periodo, por persona activa en ellas.
    select p.id as trabajador_id, l::date as lunes
      from generate_series(date_trunc('week', p_desde::timestamp) , p_hasta::timestamp, interval '7 days') l
      join personas p on p.fecha_ingreso <= l::date + 6 and (p.fecha_baja is null or p.fecha_baja >= l::date)
     where l::date >= p_desde and l::date + 6 <= p_hasta
  ), ultimas as (
    -- Última respuesta de cada persona a cada semana (toda la empresa, no solo el periodo).
    select distinct on (c.trabajador_id, c.periodo_inicio) c.trabajador_id, c.periodo_inicio, c.respuesta
      from public.conformidades c
     where c.empresa_id = p_empresa
     order by c.trabajador_id, c.periodo_inicio, c.respondido_en desc
  ), sin_acuerdo as (
    -- Personas en activo sin un acuerdo firmado por ambas partes (art. 132 fr. XXXIV: registro acordado).
    select p.nombre from personas p
     where p.fecha_baja is null
       and not exists (
         select 1 from public.acuerdos a
          where a.trabajador_id = p.id
            and exists (select 1 from public.firmas_acuerdo f where f.acuerdo_id = a.id and f.firmante = 'trabajador')
            and exists (select 1 from public.firmas_acuerdo f where f.acuerdo_id = a.id and f.firmante = 'empleador'))
  )
  select jsonb_build_object(
    'personas', (select count(*) from personas),
    'checadas', (select count(*) from checadas),
    'por_origen', (select coalesce(jsonb_object_agg(o, n), '{}') from
                    (select case when origen::text in ('pwa', 'app') then 'celular' else origen::text end as o, count(*) as n
                       from checadas group by 1) x),
    'ajustes', (select count(*) from ajustes),
    'sin_checadas', (select count(*) from sin_checadas),
    'sin_checadas_nombres', (select coalesce(jsonb_agg(nombre order by nombre), '[]')
                               from (select nombre from sin_checadas order by nombre limit 10) x),
    'festivos', (select coalesce(jsonb_agg(jsonb_build_object(
                   'fecha', f.fecha, 'motivo', f.motivo,
                   'nombres', (select coalesce(jsonb_agg(distinct p.nombre), '[]')
                                 from checadas k join personas p on p.id = k.trabajador_id
                                where k.fecha = f.fecha and k.tipo = 'entrada'))
                   order by f.fecha), '[]') from festivos f),
    'semanas_esperadas', (select count(*) from semanas),
    'semanas_respondidas', (select count(*) from semanas s
                              where exists (select 1 from ultimas u where u.trabajador_id = s.trabajador_id
                                                                       and u.periodo_inicio = s.lunes)),
    'objeciones_pendientes', (select count(*) from ultimas where respuesta = 'objeta'),
    'sin_acuerdo', (select count(*) from sin_acuerdo),
    'sin_acuerdo_nombres', (select coalesce(jsonb_agg(nombre order by nombre), '[]')
                              from (select nombre from sin_acuerdo order by nombre limit 10) x))
$$;

-- -----------------------------------------------------------------------------
-- Texto del correo.
-- -----------------------------------------------------------------------------
create function public._reporte_titulo(p_periodo text, p_desde date, p_hasta date) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_periodo
    when 'mensual' then format('Reporte de %s %s',
      (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
             'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from p_desde)::int],
      extract(year from p_desde))
    else 'Reporte semanal: ' || public._semana_texto(p_desde)
  end
$$;

create function public._correo_reporte(p_razon_social text, p_correo text, p_periodo text, p_desde date,
                                       p_hasta date, p_datos jsonb, p_remitente text, p_url_app text)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_titulo   text := public._reporte_titulo(p_periodo, p_desde, p_hasta);
  v_exportar text := format('%s/panel/exportar?trabajador=todos&desde=%s&hasta=%s', p_url_app, p_desde, p_hasta);
  v_ajuste   text := p_url_app || '/panel/configuracion#avisos';
  v_origen   jsonb := p_datos -> 'por_origen';
  v_filas    text[] := '{}';
  v_avisos   text[] := '{}';
  v_html     text := '';
  v_texto    text := '';
  v_n        bigint;
  f          jsonb;
  x          text;
begin
  -- Cifras del periodo.
  v_filas := v_filas || format('Personas activas: %s', p_datos ->> 'personas');
  v_filas := v_filas || format('Checadas registradas: %s%s', p_datos ->> 'checadas',
    coalesce(' (' || nullif(concat_ws(', ',
      case when (v_origen ->> 'celular')::int > 0 then (v_origen ->> 'celular') || ' por celular' end,
      case when (v_origen ->> 'kiosco')::int > 0 then (v_origen ->> 'kiosco') || ' en kiosco' end,
      case when (v_origen ->> 'whatsapp')::int > 0 then (v_origen ->> 'whatsapp') || ' por WhatsApp' end,
      case when (v_origen ->> 'panel')::int > 0 then (v_origen ->> 'panel') || ' capturadas en el panel' end), '') || ')', ''));
  v_filas := v_filas || format('Capturas, correcciones o anulaciones del empleador: %s', p_datos ->> 'ajustes');
  if (p_datos ->> 'semanas_esperadas')::int > 0 then
    v_filas := v_filas || format('Semanas revisadas por el personal: %s de %s',
      p_datos ->> 'semanas_respondidas', p_datos ->> 'semanas_esperadas');
  end if;

  -- Lo que conviene revisar.
  v_n := (p_datos ->> 'sin_checadas')::bigint;
  if v_n > 0 then
    v_avisos := v_avisos || format('%s sin ninguna checada en el periodo: %s%s',
      case when v_n = 1 then '1 persona' else v_n || ' personas' end,
      (select string_agg(n, ', ') from jsonb_array_elements_text(p_datos -> 'sin_checadas_nombres') n),
      case when v_n > 10 then ' y otras' else '' end);
  end if;
  for f in select * from jsonb_array_elements(p_datos -> 'festivos') loop
    if jsonb_array_length(f -> 'nombres') > 0 then
      v_avisos := v_avisos || format(
        'El %s fue día de descanso obligatorio (%s) y checaron entrada: %s. Les corresponde salario doble por el '
        || 'servicio prestado, además del salario del día (LFT arts. 74 y 75).',
        public._fecha_texto((f ->> 'fecha')::date), regexp_replace(f ->> 'motivo', ' \((.*)\)$', ', \1'),
        (select string_agg(n, ', ') from jsonb_array_elements_text(f -> 'nombres') n));
    end if;
  end loop;
  v_n := (p_datos ->> 'objeciones_pendientes')::bigint;
  if v_n > 0 then
    v_avisos := v_avisos || case when v_n = 1 then '1 objeción de una semana sin resolver: revísala en Objeciones.'
                                 else v_n || ' objeciones de semanas sin resolver: revísalas en Objeciones.' end;
  end if;
  v_n := (p_datos ->> 'sin_acuerdo')::bigint;
  if v_n > 0 then
    v_avisos := v_avisos || format('%s sin acuerdo de registro firmado por ambas partes: %s%s',
      case when v_n = 1 then '1 persona' else v_n || ' personas' end,
      (select string_agg(n, ', ') from jsonb_array_elements_text(p_datos -> 'sin_acuerdo_nombres') n),
      case when v_n > 10 then ' y otras' else '' end);
  end if;

  v_html := format('<p style="margin:0 0 4px;font-size:17px;font-weight:700">%s</p>', public._html(v_titulo))
    || format('<p style="margin:0 0 14px;color:#6b7563">%s · del %s al %s</p>', public._html(p_razon_social),
              public._fecha_texto(p_desde), public._fecha_texto(p_hasta))
    || '<ul style="margin:0 0 14px;padding-left:20px">';
  foreach x in array v_filas loop
    v_html := v_html || '<li style="margin:0 0 6px">' || public._html(x) || '</li>';
  end loop;
  v_html := v_html || '</ul>';
  if cardinality(v_avisos) > 0 then
    v_html := v_html || '<p style="margin:0 0 8px;font-weight:700">Para revisar</p><ul style="margin:0 0 14px;padding-left:20px">';
    foreach x in array v_avisos loop
      v_html := v_html || '<li style="margin:0 0 6px">' || public._html(x) || '</li>';
    end loop;
    v_html := v_html || '</ul>';
  else
    v_html := v_html || '<p style="margin:0 0 14px">Nada pendiente que revisar en este periodo.</p>';
  end if;
  v_html := v_html
    || '<p style="margin:0 0 12px">Las horas trabajadas, las horas extra y las alertas de cada persona están en la '
    || 'exportación del periodo («CSV resumen»), que Checador calcula al momento a partir de la bitácora.</p>'
    || public._correo_boton(v_exportar, 'Ver horas y exportar');

  v_texto := v_titulo || E'\n' || format(E'%s · del %s al %s\n\n', p_razon_social,
               public._fecha_texto(p_desde), public._fecha_texto(p_hasta));
  foreach x in array v_filas loop
    v_texto := v_texto || '- ' || x || E'\n';
  end loop;
  if cardinality(v_avisos) > 0 then
    v_texto := v_texto || E'\nPara revisar:\n';
    foreach x in array v_avisos loop
      v_texto := v_texto || '- ' || x || E'\n';
    end loop;
  else
    v_texto := v_texto || E'\nNada pendiente que revisar en este periodo.\n';
  end if;
  v_texto := v_texto || E'\nLas horas, horas extra y alertas de cada persona están en la exportación del periodo: '
    || v_exportar || E'\n\nPara cambiar o desactivar este reporte: ' || v_ajuste;

  return jsonb_build_object(
    'from', p_remitente,
    'to', jsonb_build_array(p_correo),
    'subject', v_titulo || ' · ' || p_razon_social,
    'html', public._correo_marco(v_html,
      format('Recibes este reporte porque en %s está activado el reporte %s por correo. Es informativo y no sustituye '
             || 'la revisión de la nómina. Puedes cambiarlo o desactivarlo en '
             || '<a href="%s" style="color:#6b7563">Configuración → Avisos</a>.',
             public._html(p_razon_social), p_periodo, public._html(v_ajuste))),
    'text', v_texto);
end;
$$;

-- -----------------------------------------------------------------------------
-- Envío programado: cada hora revisa qué empresas ya deben recibir su reporte.
-- -----------------------------------------------------------------------------
create function public.enviar_reportes_correo(p_ahora timestamptz default now()) returns integer
language plpgsql set search_path = '' as $$
declare
  v_sec     jsonb := public._resend_secretos();
  v_total   integer := 0;
  v_correos jsonb;
  v_datos   jsonb;
  v_sol     bigint;
  r         record;
begin
  if v_sec is null then
    return 0;
  end if;
  for r in
    select e.id, e.razon_social, e.reporte_correo, p.desde, p.hasta
      from public.empresas e
     cross join lateral public._reporte_periodo(e.reporte_correo, p_ahora at time zone e.zona_horaria) p
     where e.reporte_correo <> 'ninguno'
       and coalesce(public._cobro_situacion(e.id) ->> 'nivel', 'ninguna') not in ('solo_lectura', 'suspendida')
       and not exists (select 1 from public.reportes_correo x
                        where x.empresa_id = e.id and x.periodo = e.reporte_correo and x.desde = p.desde)
  loop
    v_datos := public._reporte_datos(r.id, r.desde, r.hasta);
    -- Sin personas en el periodo no hay nada que reportar; se anota para no revisarlo cada hora.
    if (v_datos ->> 'personas')::int = 0 then
      insert into public.reportes_correo (empresa_id, periodo, desde, hasta) values (r.id, r.reporte_correo, r.desde, r.hasta);
      continue;
    end if;
    select coalesce(jsonb_agg(public._correo_reporte(r.razon_social, g.correo, r.reporte_correo, r.desde, r.hasta,
                                                     v_datos, v_sec ->> 'remitente', v_sec ->> 'url_app')
                              order by g.correo), '[]')
      into v_correos
      from public._gestores_correo(r.id) g;
    -- Sin nadie con correo no se anota: se revisa de nuevo en la siguiente vuelta.
    continue when jsonb_array_length(v_correos) = 0;
    v_sol := public._resend_enviar(v_sec, v_correos);
    insert into public.correos_clientes (tipo, empresa_id, correo, solicitud_id)
    select 'reporte', r.id, c -> 'to' ->> 0, v_sol from jsonb_array_elements(v_correos) c;
    insert into public.reportes_correo (empresa_id, periodo, desde, hasta, solicitud_id)
    values (r.id, r.reporte_correo, r.desde, r.hasta, v_sol);
    v_total := v_total + jsonb_array_length(v_correos);
  end loop;
  return v_total;
end;
$$;

-- -----------------------------------------------------------------------------
-- «Enviarme uno de prueba»: el último periodo cerrado, solo al correo de quien lo pide (propietario
-- o administrador), como máximo uno cada 10 minutos. No cuenta como el reporte del periodo.
-- -----------------------------------------------------------------------------
create function public.enviar_reporte_correo_prueba(p_empresa uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_sec     jsonb;
  v_correo  text;
  v_empresa public.empresas;
  v_periodo text;
  v_desde   date;
  v_hasta   date;
  v_sol     bigint;
begin
  if not public.es_gestor(p_empresa) then
    raise exception 'Sin permiso' using errcode = 'insufficient_privilege';
  end if;
  select email::text into v_correo from auth.users where id = auth.uid();
  if v_correo is null then
    return jsonb_build_object('ok', false, 'codigo', 'SIN_CORREO');
  end if;
  if exists (select 1 from public.correos_clientes c
              where c.tipo = 'reporte' and c.empresa_id = p_empresa and c.correo = v_correo
                and c.enviado_en > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'codigo', 'ESPERA');
  end if;
  v_sec := public._resend_secretos();
  if v_sec is null then
    return jsonb_build_object('ok', false, 'codigo', 'SIN_SERVICIO');
  end if;
  select * into v_empresa from public.empresas where id = p_empresa;
  v_periodo := case v_empresa.reporte_correo when 'mensual' then 'mensual' else 'semanal' end;
  select p.desde, p.hasta into v_desde, v_hasta
    from public._reporte_periodo(v_periodo, now() at time zone v_empresa.zona_horaria, true) p;
  v_sol := public._resend_enviar(v_sec, jsonb_build_array(public._correo_reporte(
    v_empresa.razon_social, v_correo, v_periodo, v_desde, v_hasta,
    public._reporte_datos(p_empresa, v_desde, v_hasta), v_sec ->> 'remitente', v_sec ->> 'url_app')));
  insert into public.correos_clientes (tipo, empresa_id, correo, solicitud_id)
  values ('reporte', p_empresa, v_correo, v_sol);
  return jsonb_build_object('ok', true, 'correo', v_correo, 'desde', v_desde, 'hasta', v_hasta);
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios: lo llama pg_cron; desde la API solo la prueba (propietario o administrador).
-- -----------------------------------------------------------------------------
revoke execute on function
  public._reporte_periodo(text, timestamp, boolean),
  public._reporte_datos(uuid, date, date),
  public._reporte_titulo(text, date, date),
  public._correo_reporte(text, text, text, date, date, jsonb, text, text),
  public.enviar_reportes_correo(timestamptz),
  public.enviar_reporte_correo_prueba(uuid)
from public, anon, authenticated;
grant execute on function public.enviar_reporte_correo_prueba(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('checador-reportes-correo', '7 * * * *', 'select public.enviar_reportes_correo()');
  end if;
end;
$$;
