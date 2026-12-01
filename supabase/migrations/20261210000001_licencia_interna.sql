-- =============================================================================
-- Checador: licencia interna (sin cobro y sin límite de personas)
--
-- Para la empresa de Jemba, creadora del sistema, que lo usa para operar y probar en producción
-- (decisión del 2026-12-01; docs/cobro.md, «Licencia interna»). Es por empresa, no por dominio:
-- una regla «todo @jemba.mx» daría licencia a cualquier empresa que alguien cree con ese correo.
-- El dominio queda como candado: solo se otorga a una empresa cuyo propietario tenga correo
-- @jemba.mx. Con licencia, situacion_cobro() responde 'ninguna' aunque el cobro esté encendido,
-- y la empresa no recibe avisos de cambios de precio o términos.
-- =============================================================================

alter table public.suscripciones
  add column licencia        text check (licencia in ('interna')),
  add column licencia_motivo text check (length(licencia_motivo) between 5 and 300),
  add column licencia_desde  timestamptz,
  add constraint suscripciones_licencia_completa
    check ((licencia is null) = (licencia_desde is null) and (licencia is null) = (licencia_motivo is null));

-- Situación de cobro: la licencia interna va antes que el interruptor y que la lógica de siempre.
create or replace function public._cobro_situacion(p_empresa uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.suscripciones s where s.empresa_id = p_empresa and s.licencia = 'interna')
      then jsonb_build_object('nivel', 'ninguna', 'licencia', 'interna',
                              'cobro_activo', coalesce((select activo from public.ajustes_cobro), false))
    when coalesce((select activo from public.ajustes_cobro), false)
      then public._cobro_situacion_base(p_empresa) || jsonb_build_object('cobro_activo', true)
    else jsonb_build_object('nivel', 'ninguna', 'cobro_activo', false)
  end
$$;
revoke execute on function public._cobro_situacion(uuid) from public, anon, authenticated;

-- Los avisos de cambios de precio o términos no van a quien no paga.
create or replace function public._destinatarios_aviso_cambio()
returns table (empresa_id uuid, razon_social text, correo text)
language sql stable set search_path = '' as $$
  select e.id, e.razon_social, p.correo
    from public.empresas e
    join public.suscripciones su on su.empresa_id = e.id and su.estado in ('prueba', 'activa', 'pago_vencido')
                                 and su.licencia is null
    cross join lateral public._propietarios(e.id) p
   order by e.razon_social, p.correo
$$;
revoke execute on function public._destinatarios_aviso_cambio() from public, anon, authenticated;

-- Para Jemba, en el editor SQL. Candado: algún propietario de la empresa debe tener correo @jemba.mx.
--   select public.otorgar_licencia_interna('<empresa_id>', 'Empresa creadora del sistema (Jemba)');
create function public.otorgar_licencia_interna(p_empresa uuid, p_motivo text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_razon text;
begin
  select razon_social into v_razon from public.empresas where id = p_empresa;
  if v_razon is null then
    raise exception 'No existe la empresa %', p_empresa using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public._propietarios(p_empresa) p where lower(p.correo) like '%@jemba.mx') then
    raise exception 'La licencia interna solo es para empresas de Jemba: ningún propietario de «%» tiene correo @jemba.mx', v_razon
      using errcode = 'check_violation';
  end if;
  if p_motivo is null or length(trim(p_motivo)) < 5 then
    raise exception 'Escribe el motivo de la licencia (al menos 5 caracteres)' using errcode = 'check_violation';
  end if;
  update public.suscripciones
     set licencia = 'interna', licencia_motivo = trim(p_motivo), licencia_desde = now(), actualizada_en = now()
   where empresa_id = p_empresa;
  return jsonb_build_object('empresa', v_razon, 'licencia', 'interna');
end;
$$;

--   select public.quitar_licencia_interna('<empresa_id>');
create function public.quitar_licencia_interna(p_empresa uuid) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update public.suscripciones
     set licencia = null, licencia_motivo = null, licencia_desde = null, actualizada_en = now()
   where empresa_id = p_empresa;
  return jsonb_build_object('empresa', p_empresa, 'licencia', null);
end;
$$;

revoke execute on function public.otorgar_licencia_interna(uuid, text), public.quitar_licencia_interna(uuid)
  from public, anon, authenticated;

-- La empresa de hola@jemba.mx (si existe en este proyecto) recibe la licencia.
do $$
declare
  r record;
  v_n integer := 0;
begin
  for r in
    select distinct m.empresa_id
      from public.miembros m join auth.users u on u.id = m.user_id
     where m.rol = 'propietario' and lower(u.email) = 'hola@jemba.mx'
  loop
    perform public.otorgar_licencia_interna(r.empresa_id, 'Empresa creadora del sistema (Jemba)');
    v_n := v_n + 1;
  end loop;
  raise notice 'Licencia interna otorgada a % empresa(s) de hola@jemba.mx', v_n;
end;
$$;
