-- =============================================================================
-- Vacaciones y ausencias.
--
-- - El panel registra ausencias por rango de fechas: vacaciones, incapacidad, permisos con o sin
--   goce y licencias. No hay "falta injustificada" (art. 47 fr. X: rescindir exige aviso por
--   escrito; ver packages/jornada/README.md, interpretación 15).
-- - Todo es de solo inserción, como la bitácora: una ausencia mal capturada se anula con motivo
--   y se registra de nuevo; los días previos a Checador se corrigen con otra fila (negativa).
-- - Los días laborables de cada ausencia los calcula la app con el motor (@checador/jornada,
--   vacaciones.ts: arts. 74 y 76) al registrarla, y quedan guardados como se mostraron.
-- - La persona confirma (o objeta) que disfrutó sus vacaciones una vez terminadas, desde su app
--   o el kiosco: el patrón prueba el disfrute en juicio (art. 784 fr. X). El texto lo arma la
--   base para que no dependa del dispositivo. No acredita el pago ni la prima (art. 80).
-- - Una ausencia quita a la persona del aviso de "no ha checado" y del "sin checadas" del reporte.
-- =============================================================================

create type public.tipo_ausencia as enum ('vacaciones', 'incapacidad', 'permiso_con_goce', 'permiso_sin_goce', 'licencia');
create type public.respuesta_vacaciones as enum ('confirma', 'objeta');

-- -----------------------------------------------------------------------------
-- Ausencias
-- -----------------------------------------------------------------------------
create table public.ausencias (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null,
  trabajador_id   uuid not null,
  tipo            public.tipo_ausencia not null,
  desde           date not null,
  hasta           date not null,
  dias_laborables integer not null check (dias_laborables between 0 and 400),
  nota            text check (length(nota) <= 500),
  creado_por      uuid,
  creado_en       timestamptz not null default now(),
  check (hasta >= desde and hasta - desde <= 400),
  unique (empresa_id, id),
  foreign key (empresa_id, trabajador_id) references public.trabajadores (empresa_id, id)
);
create index ausencias_trabajador_idx on public.ausencias (trabajador_id, desde);

create table public.ausencias_anuladas (
  ausencia_id uuid primary key,
  empresa_id  uuid not null,
  motivo      text not null check (length(btrim(motivo)) between 1 and 500),
  anulado_por uuid,
  anulado_en  timestamptz not null default now(),
  foreign key (empresa_id, ausencia_id) references public.ausencias (empresa_id, id)
);

-- Ausencia vigente (no anulada) de una persona en una fecha.
create function public._ausencia_en(p_trabajador uuid, p_fecha date) returns public.tipo_ausencia
language sql stable set search_path = '' as $$
  select a.tipo from public.ausencias a
   where a.trabajador_id = p_trabajador and p_fecha between a.desde and a.hasta
     and not exists (select 1 from public.ausencias_anuladas x where x.ausencia_id = a.id)
   limit 1
$$;

create function public.ausencias_antes_de_insertar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.trabajadores;
begin
  perform public._exigir_cobro(new.empresa_id, 'gestion');
  new.creado_por := auth.uid();
  new.creado_en  := clock_timestamp();
  select * into v_t from public.trabajadores where id = new.trabajador_id;
  if new.desde < v_t.fecha_ingreso or (v_t.fecha_baja is not null and new.hasta > v_t.fecha_baja) then
    raise exception 'Las fechas quedan fuera de la relación de trabajo (ingreso o baja).' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ausencias a
              where a.trabajador_id = new.trabajador_id and a.desde <= new.hasta and a.hasta >= new.desde
                and not exists (select 1 from public.ausencias_anuladas x where x.ausencia_id = a.id)) then
    raise exception 'Ya hay una ausencia registrada en esas fechas. Anúlala antes de registrar otra.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger ausencias_antes_de_insertar before insert on public.ausencias
  for each row execute function public.ausencias_antes_de_insertar();
create trigger ausencias_solo_insercion before update or delete on public.ausencias
  for each row execute function public.prohibir_modificacion();

create function public.ausencias_anuladas_antes_de_insertar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._exigir_cobro(new.empresa_id, 'gestion');
  new.anulado_por := auth.uid();
  new.anulado_en  := clock_timestamp();
  return new;
end;
$$;
create trigger ausencias_anuladas_antes_de_insertar before insert on public.ausencias_anuladas
  for each row execute function public.ausencias_anuladas_antes_de_insertar();
create trigger ausencias_anuladas_solo_insercion before update or delete on public.ausencias_anuladas
  for each row execute function public.prohibir_modificacion();

-- -----------------------------------------------------------------------------
-- Días de vacaciones disfrutados antes de usar Checador, por año de servicio (declaración de la
-- empresa). Se corrigen con otra fila de días negativos.
-- -----------------------------------------------------------------------------
create table public.vacaciones_previas (
  id            bigint generated always as identity primary key,
  empresa_id    uuid not null,
  trabajador_id uuid not null,
  anio_servicio integer not null check (anio_servicio between 1 and 60),
  dias          integer not null check (dias between -60 and 60 and dias <> 0),
  nota          text check (length(nota) <= 500),
  creado_por    uuid,
  creado_en     timestamptz not null default now(),
  foreign key (empresa_id, trabajador_id) references public.trabajadores (empresa_id, id)
);

create function public.vacaciones_previas_antes_de_insertar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._exigir_cobro(new.empresa_id, 'gestion');
  new.creado_por := auth.uid();
  new.creado_en  := clock_timestamp();
  return new;
end;
$$;
create trigger vacaciones_previas_antes_de_insertar before insert on public.vacaciones_previas
  for each row execute function public.vacaciones_previas_antes_de_insertar();
create trigger vacaciones_previas_solo_insercion before update or delete on public.vacaciones_previas
  for each row execute function public.prohibir_modificacion();

-- -----------------------------------------------------------------------------
-- Confirmación de la persona: "disfruté mis vacaciones del ... al ...".
-- -----------------------------------------------------------------------------
create table public.confirmaciones_vacaciones (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null,
  trabajador_id uuid not null,
  ausencia_id   uuid not null,
  texto         text not null,
  texto_hash    bytea not null,
  respuesta     public.respuesta_vacaciones not null,
  comentario    text check (length(comentario) <= 2000),
  user_id       uuid not null,
  respondido_en timestamptz not null,
  evidencia     jsonb not null default '{}'::jsonb,
  check (respuesta <> 'objeta' or length(btrim(coalesce(comentario, ''))) > 0),
  foreign key (empresa_id, ausencia_id) references public.ausencias (empresa_id, id),
  foreign key (empresa_id, trabajador_id) references public.trabajadores (empresa_id, id)
);
-- Una sola respuesta por periodo (también cierra la carrera de dos envíos simultáneos).
create unique index confirmaciones_vacaciones_ausencia_idx on public.confirmaciones_vacaciones (ausencia_id);

-- Lo que la persona confirma, armado aquí para que no dependa del dispositivo.
create function public._texto_confirmacion_vacaciones(p_ausencia public.ausencias) returns text
language sql stable set search_path = '' as $$
  select format('Confirmo que disfruté mis vacaciones del %s al %s: %s %s.',
    public._fecha_texto(p_ausencia.desde), public._fecha_texto(p_ausencia.hasta), p_ausencia.dias_laborables,
    case when p_ausencia.dias_laborables = 1 then 'día laborable' else 'días laborables' end)
$$;

-- Vacaciones ya terminadas (fecha del centro de la persona) que no ha respondido. Sin revisar
-- permisos: la usan el trigger y el kiosco; desde la API, vacaciones_por_confirmar.
create function public._vacaciones_por_confirmar(p_trabajador uuid)
returns table (ausencia_id uuid, desde date, hasta date, dias_laborables integer, texto text)
language sql stable set search_path = '' as $$
  select a.id, a.desde, a.hasta, a.dias_laborables, public._texto_confirmacion_vacaciones(a)
    from public.ausencias a
    join public.trabajadores t on t.id = a.trabajador_id
    join public.centros_trabajo c on c.empresa_id = t.empresa_id and c.id = t.centro_trabajo_id
   where a.trabajador_id = p_trabajador
     and a.tipo = 'vacaciones'
     and a.hasta < (now() at time zone c.zona_horaria)::date
     and not exists (select 1 from public.ausencias_anuladas x where x.ausencia_id = a.id)
     and not exists (select 1 from public.confirmaciones_vacaciones v where v.ausencia_id = a.id)
   order by a.desde
$$;

-- La propia persona o quien consulta en su empresa.
create function public.vacaciones_por_confirmar(p_trabajador uuid)
returns table (ausencia_id uuid, desde date, hasta date, dias_laborables integer, texto text)
language sql stable security definer set search_path = '' as $$
  select p.* from public._vacaciones_por_confirmar(p_trabajador) p
   where public.soy_trabajador(p_trabajador)
      or public.puede_consultar((select t.empresa_id from public.trabajadores t where t.id = p_trabajador))
$$;

create function public.confirmaciones_vacaciones_antes_de_insertar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_a public.ausencias;
begin
  select * into v_a from public.ausencias where id = new.ausencia_id;
  if v_a.id is null or v_a.trabajador_id <> new.trabajador_id or v_a.empresa_id <> new.empresa_id then
    raise exception 'Esas vacaciones no son tuyas.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public._vacaciones_por_confirmar(new.trabajador_id) p where p.ausencia_id = new.ausencia_id) then
    raise exception 'Esas vacaciones no están pendientes de confirmar.' using errcode = 'check_violation';
  end if;
  new.user_id       := auth.uid();
  new.respondido_en := clock_timestamp();
  new.texto         := public._texto_confirmacion_vacaciones(v_a);
  new.texto_hash    := public.sha256_texto(new.texto);
  new.comentario    := nullif(btrim(new.comentario), '');
  if new.user_id is null then
    raise exception 'Una confirmación requiere un usuario autenticado' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger confirmaciones_vacaciones_antes_de_insertar before insert on public.confirmaciones_vacaciones
  for each row execute function public.confirmaciones_vacaciones_antes_de_insertar();
create trigger confirmaciones_vacaciones_solo_insercion before update or delete on public.confirmaciones_vacaciones
  for each row execute function public.prohibir_modificacion();

-- -----------------------------------------------------------------------------
-- RLS: la empresa (propietario, administrador y supervisor) y la propia persona ven; registran
-- propietario y administrador; confirma la persona.
-- -----------------------------------------------------------------------------
alter table public.ausencias enable row level security;
alter table public.ausencias_anuladas enable row level security;
alter table public.vacaciones_previas enable row level security;
alter table public.confirmaciones_vacaciones enable row level security;

create policy ausencias_select on public.ausencias for select to authenticated
  using (public.puede_consultar(empresa_id) or public.soy_trabajador(trabajador_id));
create policy ausencias_insert on public.ausencias for insert to authenticated
  with check (public.es_gestor(empresa_id));

create policy ausencias_anuladas_select on public.ausencias_anuladas for select to authenticated
  using (public.puede_consultar(empresa_id)
         or exists (select 1 from public.ausencias a where a.id = ausencia_id and public.soy_trabajador(a.trabajador_id)));
create policy ausencias_anuladas_insert on public.ausencias_anuladas for insert to authenticated
  with check (public.es_gestor(empresa_id));

create policy vacaciones_previas_select on public.vacaciones_previas for select to authenticated
  using (public.puede_consultar(empresa_id) or public.soy_trabajador(trabajador_id));
create policy vacaciones_previas_insert on public.vacaciones_previas for insert to authenticated
  with check (public.es_gestor(empresa_id));

create policy confirmaciones_vacaciones_select on public.confirmaciones_vacaciones for select to authenticated
  using (public.puede_consultar(empresa_id) or public.soy_trabajador(trabajador_id));
create policy confirmaciones_vacaciones_insert on public.confirmaciones_vacaciones for insert to authenticated
  with check (public.soy_trabajador(trabajador_id));

revoke all on public.ausencias, public.ausencias_anuladas, public.vacaciones_previas, public.confirmaciones_vacaciones
  from public, anon, authenticated;
grant select, insert on public.ausencias, public.ausencias_anuladas, public.vacaciones_previas, public.confirmaciones_vacaciones
  to authenticated;

-- -----------------------------------------------------------------------------
-- Kiosco: la persona confirma con número de empleado y PIN.
-- -----------------------------------------------------------------------------
create function public.kiosco_confirmar_vacaciones(
  p_numero text, p_pin text, p_ausencia uuid, p_respuesta public.respuesta_vacaciones,
  p_comentario text, p_evidencia jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := public._kiosco_verificar(p_numero, p_pin);
  v_trab uuid;
begin
  if not (v ->> 'ok')::boolean then
    return v;
  end if;
  v_trab := (v ->> 'trabajador_id')::uuid;
  if not exists (select 1 from public._vacaciones_por_confirmar(v_trab) p where p.ausencia_id = p_ausencia) then
    return jsonb_build_object('ok', false, 'codigo', 'VACACIONES', 'error', 'Esas vacaciones no están pendientes de confirmar.');
  end if;
  if p_respuesta = 'objeta' and length(btrim(coalesce(p_comentario, ''))) = 0 then
    return jsonb_build_object('ok', false, 'codigo', 'COMENTARIO', 'error', 'Explica qué no es correcto.');
  end if;
  insert into public.confirmaciones_vacaciones (empresa_id, trabajador_id, ausencia_id, texto, texto_hash, respuesta, comentario,
                                                user_id, respondido_en, evidencia)
  values ((v ->> 'empresa_id')::uuid, v_trab, p_ausencia, '', '\x', p_respuesta, left(p_comentario, 2000),
          '00000000-0000-0000-0000-000000000000', now(),
          coalesce(p_evidencia, '{}'::jsonb) || jsonb_build_object('modalidad', 'pin_kiosco', 'numero_empleado', p_numero));
  return jsonb_build_object('ok', true, 'nombre', v ->> 'nombre');
end;
$$;

-- El kiosco también muestra las vacaciones por confirmar (misma respuesta que 20261113000001 más
-- "vacaciones_por_confirmar").
create or replace function public.kiosco_identificar(p_numero text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := public._kiosco_verificar(p_numero, p_pin);
  v_pend public.acuerdos;
begin
  if not (v ->> 'ok')::boolean then
    return v;
  end if;
  select * into v_pend from public.acuerdo_pendiente((v ->> 'trabajador_id')::uuid);
  return v || jsonb_build_object(
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'tipo', e.tipo, 'hora_efectiva', e.hora_efectiva,
               'puede_salir', e.puede_salir, 'corrige_evento_id', e.corrige_evento_id, 'diferido', e.diferido)
             order by e.id)
        from public.eventos e
       where e.trabajador_id = (v ->> 'trabajador_id')::uuid
         and (e.hora_efectiva > now() - interval '36 hours' or e.hora_servidor > now() - interval '36 hours')
    ), '[]'::jsonb),
    'acuerdo_pendiente', case when v_pend.id is null then null else jsonb_build_object(
      'id', v_pend.id, 'version', v_pend.version, 'contenido', v_pend.contenido,
      'folio', left(encode(v_pend.contenido_hash, 'hex'), 12)) end,
    'semanas_por_revisar', coalesce((
      select jsonb_agg(jsonb_build_object('lunes', s.lunes, 'clase', s.clase) order by s.lunes)
        from public._semanas_por_confirmar((v ->> 'trabajador_id')::uuid) s
    ), '[]'::jsonb),
    'vacaciones_por_confirmar', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.ausencia_id, 'desde', p.desde, 'hasta', p.hasta,
                                          'dias', p.dias_laborables, 'texto', p.texto) order by p.desde)
        from public._vacaciones_por_confirmar((v ->> 'trabajador_id')::uuid) p
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios de las funciones nuevas.
-- -----------------------------------------------------------------------------
revoke execute on function
  public.ausencias_antes_de_insertar(),
  public.ausencias_anuladas_antes_de_insertar(),
  public.vacaciones_previas_antes_de_insertar(),
  public.confirmaciones_vacaciones_antes_de_insertar(),
  public._ausencia_en(uuid, date),
  public._texto_confirmacion_vacaciones(public.ausencias),
  public._vacaciones_por_confirmar(uuid),
  public.vacaciones_por_confirmar(uuid),
  public.kiosco_confirmar_vacaciones(text, text, uuid, public.respuesta_vacaciones, text, jsonb)
from public, anon, authenticated;
grant execute on function public.vacaciones_por_confirmar(uuid) to authenticated;
grant execute on function public.kiosco_confirmar_vacaciones(text, text, uuid, public.respuesta_vacaciones, text, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Una ausencia quita a la persona del aviso de "no ha checado" (misma función que
-- 20261216000001 más la condición de ausencia).
-- -----------------------------------------------------------------------------
create or replace function public.sin_entrada_por_avisar(p_ahora timestamptz default now())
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
       and public._ausencia_en(b.trabajador_id, b.fecha) is null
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
-- Reporte por correo (20261218000001): ausencias del periodo, quien estuvo ausente no cuenta como
-- "sin checadas", y vacaciones terminadas sin confirmar.
-- -----------------------------------------------------------------------------
create or replace function public._reporte_datos(p_empresa uuid, p_desde date, p_hasta date) returns jsonb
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
  ), ausencias as (
    -- Días naturales de ausencia dentro del periodo (sin las anuladas).
    select a.trabajador_id, a.tipo, least(a.hasta, p_hasta) - greatest(a.desde, p_desde) + 1 as dias
      from public.ausencias a join personas p on p.id = a.trabajador_id
     where a.desde <= p_hasta and a.hasta >= p_desde
       and not exists (select 1 from public.ausencias_anuladas x where x.ausencia_id = a.id)
  ), sin_checadas as (
    -- Quien tuvo alguna ausencia registrada en el periodo no se cuenta: su falta de checadas ya está explicada.
    select p.nombre from personas p where not exists (select 1 from checadas k where k.trabajador_id = p.id)
      and not exists (select 1 from ausencias a where a.trabajador_id = p.id)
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
    'ausencias', (select coalesce(jsonb_object_agg(tipo, dias), '{}') from
                   (select tipo::text, sum(dias) as dias from ausencias group by tipo) x),
    'vacaciones_por_confirmar', (select count(*) from personas p
                                  cross join lateral public._vacaciones_por_confirmar(p.id) v
                                  where v.hasta between p_desde and p_hasta),
    'sin_acuerdo', (select count(*) from sin_acuerdo),
    'sin_acuerdo_nombres', (select coalesce(jsonb_agg(nombre order by nombre), '[]')
                              from (select nombre from sin_acuerdo order by nombre limit 10) x))
$$;

create or replace function public._correo_reporte(p_razon_social text, p_correo text, p_periodo text, p_desde date,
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
  if p_datos -> 'ausencias' <> '{}'::jsonb then
    v_filas := v_filas || ('Ausencias registradas (días naturales): ' || concat_ws(', ',
      (p_datos -> 'ausencias' ->> 'vacaciones') || ' de vacaciones',
      (p_datos -> 'ausencias' ->> 'incapacidad') || ' de incapacidad',
      (p_datos -> 'ausencias' ->> 'permiso_con_goce') || ' de permiso con goce',
      (p_datos -> 'ausencias' ->> 'permiso_sin_goce') || ' de permiso sin goce',
      (p_datos -> 'ausencias' ->> 'licencia') || ' de licencia'));
  end if;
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
  v_n := coalesce((p_datos ->> 'vacaciones_por_confirmar')::bigint, 0);
  if v_n > 0 then
    v_avisos := v_avisos || case when v_n = 1
      then '1 periodo de vacaciones terminado que la persona no ha confirmado. Su confirmación ayuda a probar que las disfrutó (LFT art. 784 fr. X).'
      else v_n || ' periodos de vacaciones terminados que las personas no han confirmado. Su confirmación ayuda a probar que las disfrutaron (LFT art. 784 fr. X).' end;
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
