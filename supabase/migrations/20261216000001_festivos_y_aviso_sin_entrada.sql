-- =============================================================================
-- Checador: días de descanso obligatorio y aviso de entradas sin checar
--
-- 1. public.descanso_obligatorio(fecha): el calendario del art. 74 LFT, con la misma regla que
--    packages/jornada/src/festivos.ts (las pruebas de los dos lados usan las mismas fechas):
--      I 1 de enero; II primer lunes de febrero; III tercer lunes de marzo; IV 1 de mayo;
--      V 16 de septiembre; VI tercer lunes de noviembre; VII 1 de octubre cada seis años desde
--      2024 (reforma DOF 30-09-2024); VIII 25 de diciembre; IX solo la jornada electoral federal
--      ordinaria: primer domingo de junio cada tres años desde 2024 (LGIPE art. 22, no laborable
--      en todo el país). Las elecciones locales no concurrentes no se incluyen (ver
--      packages/jornada/README.md, interpretación 13).
--
-- 2. Aviso por correo al propietario y a los administradores cuando alguien con horario no ha
--    checado entrada 15 minutos después de su hora (o al terminar la tolerancia de su horario,
--    si es mayor). Es opcional: la empresa lo activa en Configuración (empresas.aviso_sin_entrada,
--    apagado por omisión).
--    Es informativo, como la sección «Frente al horario de hoy» del tablero: puede ser una falta,
--    un permiso, una checada olvidada o una sin conexión que aún no se sincroniza. No bloquea,
--    corrige ni crea checadas (art. 132 fr. XXXIV) y no sirve para descontar salario (art. 110).
--    No se manda en días de descanso obligatorio, en el descanso semanal de la persona ni en los
--    días que su horario no incluye, ni a empresas en solo lectura o suspendidas.
--    Una vez por persona y día. pg_cron revisa cada 5 minutos. Usa Resend, los secretos de Vault
--    y la bitácora correos_clientes (tipo 'sin_entrada') de la migración 20261208000001. Sin
--    Vault, pg_net o los secretos (Supabase local, CI) no se envía nada.
--    Quién no checó es un dato personal: el registro de avisos se borra a los 90 días.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Días de descanso obligatorio (art. 74 LFT)
-- -----------------------------------------------------------------------------

-- n-ésimo día de la semana p_dow (0 = domingo) del mes.
create function public._enesimo_dia(p_anio integer, p_mes integer, p_dow integer, p_n integer) returns date
language sql immutable parallel safe set search_path = '' as $$
  select make_date(p_anio, p_mes, 1)
         + ((p_dow - extract(dow from make_date(p_anio, p_mes, 1))::integer + 7) % 7 + 7 * (p_n - 1))
$$;

-- Motivo del descanso obligatorio de esa fecha, o null si es un día común.
create function public.descanso_obligatorio(p_fecha date) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_fecha = make_date(a, 1, 1) then '1 de enero'
    when p_fecha = public._enesimo_dia(a, 2, 1, 1) then 'Día de la Constitución (5 de febrero)'
    when p_fecha = public._enesimo_dia(a, 3, 1, 3) then 'Natalicio de Benito Juárez (21 de marzo)'
    when p_fecha = make_date(a, 5, 1) then 'Día del Trabajo (1 de mayo)'
    when p_fecha = public._enesimo_dia(a, 6, 0, 1) and (a - 2024) % 3 = 0 then 'Jornada electoral federal'
    when p_fecha = make_date(a, 9, 16) then 'Día de la Independencia (16 de septiembre)'
    when p_fecha = make_date(a, 10, 1) and (a - 2024) % 6 = 0 then 'Transmisión del Poder Ejecutivo Federal (1 de octubre)'
    when p_fecha = public._enesimo_dia(a, 11, 1, 3) then 'Día de la Revolución (20 de noviembre)'
    when p_fecha = make_date(a, 12, 25) then 'Navidad (25 de diciembre)'
  end
    from (select extract(year from p_fecha)::integer as a) x
$$;

-- -----------------------------------------------------------------------------
-- Interruptor y registro de avisos
-- -----------------------------------------------------------------------------
alter table public.empresas add column aviso_sin_entrada boolean not null default false;

alter table public.correos_clientes drop constraint correos_clientes_tipo_check;
alter table public.correos_clientes add constraint correos_clientes_tipo_check
  check (tipo in ('borrado', 'cambio', 'bienvenida', 'sin_entrada'));

-- Una fila por persona y día avisado: evita repetir el aviso. No es evidencia de la jornada.
create table public.avisos_sin_entrada (
  id            bigint generated always as identity primary key,
  empresa_id    uuid not null,
  trabajador_id uuid not null,
  fecha         date not null,
  programada    text not null check (programada ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  avisado_en    timestamptz not null default now(),
  solicitud_id  bigint,
  unique (trabajador_id, fecha),
  foreign key (empresa_id, trabajador_id) references public.trabajadores (empresa_id, id)
);
create index avisos_sin_entrada_fecha_idx on public.avisos_sin_entrada (avisado_en);
alter table public.avisos_sin_entrada enable row level security;
revoke all on public.avisos_sin_entrada from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Quién no ha checado entrada
-- -----------------------------------------------------------------------------

-- Propietarios y administradores de una empresa, con su correo.
create function public._gestores_correo(p_empresa uuid) returns table (correo text)
language sql stable set search_path = '' as $$
  select distinct u.email::text from public.miembros m join auth.users u on u.id = m.user_id
   where m.empresa_id = p_empresa and m.rol in ('propietario', 'admin') and u.email is not null
$$;

-- Personas con horario cuyo turno de hoy (hora del centro) empezó hace 15 minutos o más (o más
-- que la tolerancia), aún no termina, y no tienen entrada desde 3 horas antes del horario (la
-- misma ventana del tablero, apps/web/lib/panel.ts). Una entrada anulada no cuenta; una
-- corrección de una entrada cuenta con su hora corregida.
create function public.sin_entrada_por_avisar(p_ahora timestamptz default now())
returns table (empresa_id uuid, razon_social text, trabajador_id uuid, nombre text, centro text,
               fecha date, programada text)
language sql stable set search_path = '' as $$
  with base as (
    select e.id as empresa_id, e.razon_social, t.id as trabajador_id, t.nombre, c.nombre as centro,
           c.zona_horaria, h.dias, h.tolerancia_min, t.dia_descanso, t.dias_descanso_adicionales, t.fecha_ingreso,
           (p_ahora at time zone c.zona_horaria)::date as fecha
      from public.empresas e
      join public.trabajadores t on t.empresa_id = e.id and t.fecha_baja is null and not t.sin_horario_fijo
      join public.centros_trabajo c on c.empresa_id = t.empresa_id and c.id = t.centro_trabajo_id
      join public.horarios h on h.empresa_id = e.id and h.id = coalesce(t.horario_id, e.horario_predeterminado)
     where e.aviso_sin_entrada
       and coalesce(public._cobro_situacion(e.id) ->> 'nivel', 'ninguna') not in ('solo_lectura', 'suspendida')
  ), turno as (
    select b.*, x.tramo,
           (b.fecha + (x.tramo ->> 'entrada')::time) at time zone b.zona_horaria as inicio
      from base b
      cross join lateral (select b.dias -> extract(dow from b.fecha)::integer::text as tramo) x
     where x.tramo is not null
       and public.descanso_obligatorio(b.fecha) is null
       and b.fecha >= b.fecha_ingreso
       and extract(dow from b.fecha)::smallint <> b.dia_descanso
       and not (extract(dow from b.fecha)::smallint = any (b.dias_descanso_adicionales))
  )
  select t.empresa_id, t.razon_social, t.trabajador_id, t.nombre, t.centro, t.fecha, t.tramo ->> 'entrada'
    from turno t
   where p_ahora >= t.inicio + make_interval(mins => greatest(15, t.tolerancia_min))
     and p_ahora < t.inicio + make_interval(mins => public._duracion_hhmm(t.tramo ->> 'entrada', t.tramo ->> 'salida'))
     and not exists (
       select 1 from public.eventos ev
        where ev.trabajador_id = t.trabajador_id
          and ev.hora_efectiva >= t.inicio - interval '3 hours' and ev.hora_efectiva <= p_ahora
          and (ev.tipo = 'entrada'
               or (ev.tipo = 'correccion'
                   and exists (select 1 from public.eventos o where o.id = ev.corrige_evento_id and o.tipo = 'entrada')))
          and not exists (select 1 from public.eventos an where an.corrige_evento_id = ev.id and an.tipo = 'anulacion'))
     and not exists (select 1 from public.avisos_sin_entrada a where a.trabajador_id = t.trabajador_id and a.fecha = t.fecha)
$$;

-- -----------------------------------------------------------------------------
-- Texto del correo. p_personas: [{"nombre", "programada", "centro"}], en orden.
-- -----------------------------------------------------------------------------
create function public._correo_sin_entrada(p_razon_social text, p_correo text, p_personas jsonb,
                                           p_remitente text, p_url_app text)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_n      integer := jsonb_array_length(p_personas);
  v_panel  text := p_url_app || '/panel';
  v_ajuste text := p_url_app || '/panel/configuracion#avisos';
  v_asunto text;
  v_lista  text := '';
  v_texto  text := '';
  p        jsonb;
begin
  for p in select * from jsonb_array_elements(p_personas) loop
    v_lista := v_lista || format('<li style="margin:0 0 6px"><strong>%s</strong>: entra a las %s (%s)</li>',
      public._html(p ->> 'nombre'), public._html(p ->> 'programada'), public._html(p ->> 'centro'));
    v_texto := v_texto || format(E'- %s: entra a las %s (%s)\n', p ->> 'nombre', p ->> 'programada', p ->> 'centro');
  end loop;
  v_asunto := case when v_n = 1 then 'Sin checar entrada: ' || (p_personas -> 0 ->> 'nombre')
                   else v_n || ' personas sin checar entrada' end;

  return jsonb_build_object(
    'from', p_remitente,
    'to', jsonb_build_array(p_correo),
    'subject', v_asunto,
    'html', public._correo_marco(
      format('<p style="margin:0 0 12px;font-size:17px;font-weight:700">%s</p>', public._html(v_asunto))
      || format('<p style="margin:0 0 12px">En <strong>%s</strong>, %s y no hay entrada registrada:</p>',
                public._html(p_razon_social),
                case when v_n = 1 then 'esta persona ya pasó su hora' else 'estas personas ya pasaron su hora' end)
      || '<ul style="margin:0 0 12px;padding-left:20px">' || v_lista || '</ul>'
      || '<p style="margin:0 0 12px">Es informativo: puede ser una falta, un permiso, una checada olvidada o una checada '
      || 'sin conexión que aún no se sincroniza. Revísalo con la persona antes de actuar; Checador no descuenta nada.</p>'
      || public._correo_boton(v_panel, 'Ver el tablero'),
      format('Recibes este correo porque en %s está activado el aviso de entradas sin checar: llega una vez por persona '
             || 'y día, 15 minutos después de su hora o al terminar la tolerancia. '
             || 'Puedes desactivarlo en <a href="%s" style="color:#6b7563">Configuración → Avisos</a>.',
             public._html(p_razon_social), public._html(v_ajuste))),
    'text', v_asunto || E'\n\n'
      || format(E'En %s, %s y no hay entrada registrada:\n\n', p_razon_social,
                case when v_n = 1 then 'esta persona ya pasó su hora' else 'estas personas ya pasaron su hora' end)
      || v_texto
      || E'\nEs informativo: puede ser una falta, un permiso, una checada olvidada o una checada sin conexión que aún no '
      || E'se sincroniza. Revísalo con la persona antes de actuar; Checador no descuenta nada.\n\n'
      || format(E'Tablero: %s\nPara desactivar este aviso: %s', v_panel, v_ajuste));
end;
$$;

-- -----------------------------------------------------------------------------
-- Envío: un correo por empresa y destinatario con todas las personas nuevas de esta vuelta.
-- -----------------------------------------------------------------------------
create function public.enviar_avisos_sin_entrada(p_ahora timestamptz default now()) returns integer
language plpgsql set search_path = '' as $$
declare
  v_sec     jsonb := public._resend_secretos();
  v_total   integer := 0;
  v_correos jsonb;
  v_sol     bigint;
  r         record;
begin
  -- Conservación mínima: quién no checó es un dato personal.
  delete from public.avisos_sin_entrada where avisado_en < p_ahora - interval '90 days';
  if v_sec is null then
    return 0;
  end if;
  for r in
    select s.empresa_id, s.razon_social,
           jsonb_agg(jsonb_build_object('nombre', s.nombre, 'programada', s.programada, 'centro', s.centro,
                                        'trabajador_id', s.trabajador_id, 'fecha', s.fecha)
                     order by s.programada, s.nombre) as personas
      from public.sin_entrada_por_avisar(p_ahora) s
     group by s.empresa_id, s.razon_social
  loop
    select coalesce(jsonb_agg(public._correo_sin_entrada(r.razon_social, g.correo, r.personas,
                                                         v_sec ->> 'remitente', v_sec ->> 'url_app')
                              order by g.correo), '[]')
      into v_correos
      from public._gestores_correo(r.empresa_id) g;
    -- Sin nadie con correo no se anota: se revisa de nuevo en la siguiente vuelta.
    continue when jsonb_array_length(v_correos) = 0;
    v_sol := public._resend_enviar(v_sec, v_correos);
    insert into public.correos_clientes (tipo, empresa_id, correo, solicitud_id)
    select 'sin_entrada', r.empresa_id, c -> 'to' ->> 0, v_sol from jsonb_array_elements(v_correos) c;
    insert into public.avisos_sin_entrada (empresa_id, trabajador_id, fecha, programada, solicitud_id)
    select r.empresa_id, (p ->> 'trabajador_id')::uuid, (p ->> 'fecha')::date, p ->> 'programada', v_sol
      from jsonb_array_elements(r.personas) p
    on conflict (trabajador_id, fecha) do nothing;
    v_total := v_total + jsonb_array_length(v_correos);
  end loop;
  return v_total;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios: nadie de la API las ejecuta (la app tiene su propia copia del calendario en
-- @checador/jornada); las llama pg_cron.
-- -----------------------------------------------------------------------------
revoke execute on function
  public._enesimo_dia(integer, integer, integer, integer),
  public.descanso_obligatorio(date),
  public._gestores_correo(uuid),
  public.sin_entrada_por_avisar(timestamptz),
  public._correo_sin_entrada(text, text, jsonb, text, text),
  public.enviar_avisos_sin_entrada(timestamptz)
from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Programación: cada 5 minutos. La revisión de entregas ya corre cada hora (20261208000001).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('checador-avisos-sin-entrada', '*/5 * * * *', 'select public.enviar_avisos_sin_entrada()');
  end if;
end;
$$;
