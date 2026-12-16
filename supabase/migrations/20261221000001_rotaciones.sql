-- =============================================================================
-- Rotación semanal de horarios (turnos rotativos)
--
-- Una rotación es una lista ordenada de 2 a 6 horarios de la empresa y el lunes en que empieza
-- el primero. La persona con rotación tiene, cada semana, el horario que le toca:
--   paso = ((lunes de la semana − inicio) / 7) módulo n.
-- Ese horario da la jornada pactada de la semana (art. 58 LFT), las señales del horario y el aviso
-- de "no ha checado". El descanso semanal (art. 69) no rota: sigue siendo el de la persona.
--
-- Como la jornada fija (20261126000001_horarios.sql), lo que necesita el cálculo se guarda en la
-- persona con un trigger (trabajadores.rotacion_pactada), así el panel, el kiosco y WhatsApp usan
-- la misma cifra: {rotacion_id, inicio, horarios: [uuid], jornadas: [jsonb]}.
-- Cambiar una rotación o uno de sus horarios recalcula a las personas, también para semanas
-- pasadas (igual que cambiar un horario): las conformidades ya dadas guardan su propio resumen.
-- Ver packages/jornada/README.md, interpretación 16.
-- =============================================================================

create table public.rotaciones (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  nombre     text not null check (length(btrim(nombre)) between 1 and 60),
  horarios   uuid[] not null check (cardinality(horarios) between 2 and 6 and array_position(horarios, null) is null),
  inicio     date not null check (extract(isodow from inicio) = 1),
  creado_en  timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nombre)
);
alter table public.rotaciones enable row level security;
create policy rotaciones_select on public.rotaciones for select to authenticated
  using (public.mi_rol(empresa_id) is not null or public.trabajo_en(empresa_id));
create policy rotaciones_insert on public.rotaciones for insert to authenticated with check (public.es_gestor(empresa_id));
create policy rotaciones_update on public.rotaciones for update to authenticated
  using (public.es_gestor(empresa_id)) with check (public.es_gestor(empresa_id));
create policy rotaciones_delete on public.rotaciones for delete to authenticated using (public.es_gestor(empresa_id));
revoke all on public.rotaciones from public, anon, authenticated;
grant select, insert, update, delete on public.rotaciones to authenticated;

-- Los horarios de una rotación son de su misma empresa (un arreglo no admite llave foránea).
create function public.rotaciones_validar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.nombre := btrim(new.nombre);
  if exists (select 1 from unnest(new.horarios) u(id)
              where not exists (select 1 from public.horarios h where h.id = u.id and h.empresa_id = new.empresa_id)) then
    raise exception 'Los horarios de la rotación deben ser de la misma empresa.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger rotaciones_validar before insert or update on public.rotaciones
  for each row execute function public.rotaciones_validar();

-- Un horario que forma parte de una rotación no se puede borrar.
create function public.horarios_en_rotacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text;
begin
  select r.nombre into v_nombre from public.rotaciones r where old.id = any (r.horarios) limit 1;
  if v_nombre is not null then
    raise exception 'Ese horario es parte de la rotación «%»: quítalo de ella antes de borrarlo.', v_nombre
      using errcode = 'foreign_key_violation';
  end if;
  return old;
end;
$$;
create trigger horarios_en_rotacion before delete on public.horarios
  for each row execute function public.horarios_en_rotacion();

alter table public.trabajadores
  add column rotacion_id uuid,
  add column rotacion_pactada jsonb;
alter table public.trabajadores add constraint trabajadores_rotacion_fkey
  foreign key (empresa_id, rotacion_id) references public.rotaciones (empresa_id, id) on delete restrict;

-- -----------------------------------------------------------------------------
-- Funciones puras: el paso de la semana, su horario y su jornada pactada
-- -----------------------------------------------------------------------------
create function public._paso_rotacion(p_rotacion jsonb, p_fecha date) returns integer
language sql immutable set search_path = '' as $$
  select (((((p_fecha - (extract(isodow from p_fecha)::integer - 1)) - (p_rotacion ->> 'inicio')::date) / 7)
           % jsonb_array_length(p_rotacion -> 'horarios')) + jsonb_array_length(p_rotacion -> 'horarios'))
         % jsonb_array_length(p_rotacion -> 'horarios')
$$;

-- Horario de una persona en una fecha (null si no tiene horario fijo).
create function public._horario_en(p_sin_horario_fijo boolean, p_horario uuid, p_rotacion jsonb, p_predeterminado uuid, p_fecha date)
returns uuid
language sql immutable set search_path = '' as $$
  select case
           when p_sin_horario_fijo then null
           when p_rotacion is not null then (p_rotacion -> 'horarios' ->> public._paso_rotacion(p_rotacion, p_fecha))::uuid
           else coalesce(p_horario, p_predeterminado)
         end
$$;

-- Jornada pactada de la semana que empieza en p_lunes: la de la rotación o la fija.
create function public._jornada_en(p_jornada jsonb, p_rotacion jsonb, p_lunes date) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_rotacion is null then p_jornada
              else p_rotacion -> 'jornadas' -> public._paso_rotacion(p_rotacion, p_lunes) end
$$;

-- -----------------------------------------------------------------------------
-- Jornada pactada derivada del horario o de la rotación (misma función que
-- 20261126000001_horarios.sql más la rotación).
-- -----------------------------------------------------------------------------
create or replace function public.trabajadores_jornada_de_horario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_horario uuid;
  v_dias    jsonb;
  v_puede   boolean;
  v_r       public.rotaciones;
begin
  if new.sin_horario_fijo then
    new.horario_id := null;
    new.rotacion_id := null;
    new.rotacion_pactada := null;
    return new;
  end if;
  select pausa_puede_salir into v_puede from public.centros_trabajo where id = new.centro_trabajo_id;
  if new.rotacion_id is not null then
    select * into v_r from public.rotaciones where id = new.rotacion_id;
    new.horario_id := null;
    -- Sin una sola jornada por día de la semana: cada semana tiene la suya.
    new.jornada_pactada_min := null;
    new.rotacion_pactada := jsonb_build_object(
      'rotacion_id', v_r.id,
      'inicio', v_r.inicio,
      'horarios', to_jsonb(v_r.horarios),
      'jornadas', (select jsonb_agg(public._jornada_de_horario(h.dias, coalesce(v_puede, true)) order by u.n)
                     from unnest(v_r.horarios) with ordinality u(id, n)
                     join public.horarios h on h.id = u.id));
    return new;
  end if;
  new.rotacion_pactada := null;
  v_horario := coalesce(new.horario_id, (select horario_predeterminado from public.empresas where id = new.empresa_id));
  if v_horario is null then
    return new;
  end if;
  select dias into v_dias from public.horarios where id = v_horario;
  new.jornada_pactada_min := public._jornada_de_horario(v_dias, coalesce(v_puede, true));
  return new;
end;
$$;

-- Cambiar los horarios o el inicio de una rotación recalcula a su personal.
create function public.rotaciones_recalcular() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.trabajadores t set rotacion_id = t.rotacion_id
   where t.rotacion_id = new.id and t.fecha_baja is null;
  return null;
end;
$$;
create trigger rotaciones_recalcular after update of horarios, inicio on public.rotaciones
  for each row when (old.horarios is distinct from new.horarios or old.inicio is distinct from new.inicio)
  execute function public.rotaciones_recalcular();

-- -----------------------------------------------------------------------------
-- Datos de la semana para kiosco y WhatsApp: la jornada de esa semana.
-- -----------------------------------------------------------------------------
create or replace function public._semana_de(p_trabajador uuid, p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_t record;
begin
  select t.dia_descanso, t.dias_descanso_adicionales, public._jornada_en(t.jornada_pactada_min, t.rotacion_pactada, p_lunes) as jornada_pactada_min, c.zona_horaria, c.nombre as centro, e.razon_social as empresa
    into v_t
    from public.trabajadores t
    join public.centros_trabajo c on c.empresa_id = t.empresa_id and c.id = t.centro_trabajo_id
    join public.empresas e on e.id = t.empresa_id
   where t.id = p_trabajador;

  return jsonb_build_object(
    'dia_descanso', v_t.dia_descanso,
    'dias_descanso_adicionales', v_t.dias_descanso_adicionales,
    'jornada_pactada_min', v_t.jornada_pactada_min,
    'zona_horaria', v_t.zona_horaria,
    'centro', v_t.centro,
    'empresa', v_t.empresa,
    'eventos', coalesce((
      with recursive cargados as (
        select e.id, e.corrige_evento_id
          from public.eventos e
         where e.trabajador_id = p_trabajador
           and e.hora_efectiva >= ((p_lunes - 2)::timestamp at time zone 'UTC')
           and e.hora_efectiva <  ((p_lunes + 9)::timestamp at time zone 'UTC')
        union
        select e.id, e.corrige_evento_id
          from public.eventos e
          join cargados k on e.corrige_evento_id = k.id or e.id = k.corrige_evento_id
         where e.trabajador_id = p_trabajador
      )
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'tipo', e.tipo, 'origen', e.origen, 'hora_efectiva', e.hora_efectiva,
               'hora_servidor', e.hora_servidor, 'puede_salir', e.puede_salir,
               'corrige_evento_id', e.corrige_evento_id, 'diferido', e.diferido, 'motivo', e.motivo)
             order by e.id)
        from public.eventos e
       where e.id in (select id from cargados)
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Aviso de "no ha checado": el horario del día, también con rotación.
-- -----------------------------------------------------------------------------
create or replace function public.sin_entrada_por_avisar(p_ahora timestamptz default now())
returns table (empresa_id uuid, razon_social text, trabajador_id uuid, nombre text, centro text,
               fecha date, programada text)
language sql stable set search_path = '' as $$
  with base as (
    select e.id as empresa_id, e.razon_social, t.id as trabajador_id, t.nombre, c.nombre as centro,
           c.zona_horaria, h.dias, h.tolerancia_min, t.dia_descanso, t.dias_descanso_adicionales, t.fecha_ingreso,
           f.fecha
      from public.empresas e
      join public.trabajadores t on t.empresa_id = e.id and t.fecha_baja is null and not t.sin_horario_fijo
      join public.centros_trabajo c on c.empresa_id = t.empresa_id and c.id = t.centro_trabajo_id
      cross join lateral (select (p_ahora at time zone c.zona_horaria)::date as fecha) f
      -- El horario de ese día: el fijo o el de la semana de su rotación.
      join public.horarios h on h.empresa_id = e.id
       and h.id = public._horario_en(t.sin_horario_fijo, t.horario_id, t.rotacion_pactada, e.horario_predeterminado, f.fecha)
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

revoke execute on function
  public.rotaciones_validar(), public.horarios_en_rotacion(), public.rotaciones_recalcular(),
  public._paso_rotacion(jsonb, date), public._horario_en(boolean, uuid, jsonb, uuid, date), public._jornada_en(jsonb, jsonb, date)
from public, anon, authenticated;
