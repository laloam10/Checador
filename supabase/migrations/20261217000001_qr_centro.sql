-- =============================================================================
-- Checador: checada con el código QR del centro de trabajo (opcional, por centro)
--
-- El kiosco del centro muestra un código QR que cambia cada 30 segundos, con el mismo código
-- en 6 dígitos para escribirlo si la cámara falla. Quien checa desde su celular puede leerlo
-- con la app; la checada queda marcada como hecha frente al kiosco de su centro. Sirve para
-- verificar presencia sin pedir la ubicación del teléfono.
--
-- Reglas (interpretación 14 de packages/jornada/README.md):
--   * Nunca impide checar: sin QR, o con un código vencido o de otro centro, la checada se
--     registra igual (registro fiel, art. 132 fr. XXXIV LFT). El resultado es una señal
--     informativa para la empresa, como la ubicación; no invalida checadas ni va en las
--     exportaciones para la autoridad.
--   * El código no lo puede fabricar el teléfono: es un HMAC con un secreto por centro que
--     solo conoce la base; la app solo lo transporta. Una checada admite un solo intento, y
--     solo en los 2 minutos siguientes a registrarse.
--   * Vale el código de la ventana de 30 s en que llegó la checada y los dos anteriores (hasta
--     90 s después de que lo mostró el kiosco).
--   * Va fuera de la bitácora, como la ubicación, porque la checada ya quedó registrada antes
--     de validar el código. A diferencia de la ubicación no lleva coordenadas, así que se
--     conserva con los registros (art. 804) en vez de borrarse a los 90 días.
--   * El acuerdo de registro del centro lo menciona (lib/acuerdo.ts): activarlo o quitarlo
--     deja desactualizados los acuerdos de las personas que checan con celular en ese centro.
--   * Límite conocido: alguien en el centro puede mandar una foto del código a otra persona
--     en tiempo real. La ventana corta lo reduce; no lo elimina.
-- =============================================================================

alter table public.centros_trabajo add column qr_kiosco boolean not null default false;

-- Secreto de cada centro. Nadie de la API lo lee.
create table public.centros_qr (
  centro_trabajo_id uuid primary key references public.centros_trabajo (id),
  secreto           bytea not null default extensions.gen_random_bytes(32),
  creado_en         timestamptz not null default now()
);
alter table public.centros_qr enable row level security;
revoke all on public.centros_qr from public, anon, authenticated;

-- Resultado del código leído en una checada.
create table public.qr_evento (
  evento_id         bigint primary key references public.eventos (id),
  empresa_id        uuid not null references public.empresas (id),
  trabajador_id     uuid not null,
  centro_trabajo_id uuid not null,
  -- valido: el código vigente del centro de la persona; vencido: un código de ese centro que
  -- no corresponde a la hora de la checada (o mal escrito); otro_centro: el QR de otro centro.
  resultado         text not null check (resultado in ('valido', 'vencido', 'otro_centro')),
  creado_en         timestamptz not null default now(),
  foreign key (empresa_id, trabajador_id) references public.trabajadores (empresa_id, id)
);
create index qr_evento_trabajador_idx on public.qr_evento (trabajador_id);
alter table public.qr_evento enable row level security;
create policy qr_evento_select on public.qr_evento for select to authenticated
  using (public.puede_consultar(empresa_id) or public.soy_trabajador(trabajador_id));
revoke all on public.qr_evento from public, anon, authenticated;
grant select on public.qr_evento to authenticated;

-- Ventana de 30 segundos de un instante.
create function public._qr_ventana(p_instante timestamptz) returns bigint
language sql immutable parallel safe set search_path = '' as $$
  select floor(extract(epoch from p_instante) / 30)::bigint
$$;

-- Código de 6 dígitos de un centro en una ventana.
create function public._qr_codigo(p_secreto bytea, p_ventana bigint) returns text
language sql immutable parallel safe set search_path = '' as $$
  select lpad(((('x' || left(encode(extensions.hmac(convert_to(p_ventana::text, 'UTF8'), p_secreto, 'sha256'), 'hex'), 8))
                ::bit(32)::bigint) % 1000000)::text, 6, '0')
$$;

-- Centro cuyo QR muestra un kiosco: el suyo o, si atiende a toda la empresa y esta tiene un
-- solo centro, ese. Con varios centros y sin centro fijo no hay QR (no se sabría de cuál).
create function public._qr_centro_de_kiosco(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(m.centro_trabajo_id,
                  (select min(c.id::text)::uuid from public.centros_trabajo c where c.empresa_id = m.empresa_id
                    having count(*) = 1))
    from public.miembros m
   where m.user_id = p_user and m.rol = 'kiosco'
   limit 1
$$;

-- Lo que muestra el kiosco: el código vigente y cuándo cambia.
create function public.qr_kiosco() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_centro  public.centros_trabajo;
  v_secreto bytea;
  v_ventana bigint := public._qr_ventana(now());
begin
  select * into v_centro from public.centros_trabajo where id = public._qr_centro_de_kiosco(auth.uid());
  if v_centro.id is null then
    return jsonb_build_object('ok', false, 'codigo', 'SIN_CENTRO');
  end if;
  if not v_centro.qr_kiosco then
    return jsonb_build_object('ok', false, 'codigo', 'DESACTIVADO');
  end if;
  insert into public.centros_qr (centro_trabajo_id) values (v_centro.id) on conflict do nothing;
  select secreto into v_secreto from public.centros_qr where centro_trabajo_id = v_centro.id;
  return jsonb_build_object(
    'ok', true,
    'centro_id', v_centro.id,
    'centro', v_centro.nombre,
    'codigo_qr', public._qr_codigo(v_secreto, v_ventana),
    'cambia_en', to_timestamp((v_ventana + 1) * 30));
end;
$$;

-- Asocia a una checada recién hecha desde el celular el código que leyó la persona. Acepta lo
-- que contiene el QR ("CHECADOR-QR:<centro>:<código>") o el código de 6 dígitos escrito a mano.
-- Devuelve el resultado, o null si el centro no tiene el QR activado (no se guarda nada).
create function public.registrar_qr_checada(p_evento bigint, p_contenido text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ev        public.eventos;
  v_centro    public.centros_trabajo;
  v_secreto   bytea;
  v_partes    text[];
  v_codigo    text;
  v_centro_qr uuid;
  v_ventana   bigint;
  v_resultado text;
begin
  select * into v_ev from public.eventos where id = p_evento;
  if v_ev.id is null then
    raise exception 'Checada inexistente' using errcode = 'no_data_found';
  end if;
  if v_ev.origen::text not in ('pwa', 'app') or not public.soy_trabajador(v_ev.trabajador_id) then
    raise exception 'Sin permiso' using errcode = 'insufficient_privilege';
  end if;
  -- Solo justo después de checar en línea: el código valida la hora del servidor.
  if v_ev.diferido or v_ev.hora_servidor < now() - interval '2 minutes' then
    raise exception 'La checada ya no admite código QR' using errcode = 'check_violation';
  end if;

  select c.* into v_centro from public.centros_trabajo c join public.trabajadores t on t.centro_trabajo_id = c.id
   where t.id = v_ev.trabajador_id;
  if not v_centro.qr_kiosco then
    return null;
  end if;
  p_contenido := btrim(coalesce(p_contenido, ''));
  if p_contenido ~ '^[0-9]{6}$' then
    v_codigo := p_contenido;
  else
    v_partes := regexp_match(p_contenido, '^CHECADOR-QR:([0-9a-f-]{36}):([0-9]{6})$', 'i');
    if v_partes is null then
      raise exception 'Código QR inválido' using errcode = 'check_violation';
    end if;
    v_centro_qr := v_partes[1]::uuid;
    v_codigo := v_partes[2];
  end if;
  -- Un solo intento por checada.
  select resultado into v_resultado from public.qr_evento where evento_id = p_evento;
  if v_resultado is not null then
    return v_resultado;
  end if;

  if v_centro_qr is not null and v_centro_qr <> v_centro.id then
    v_resultado := 'otro_centro';
  else
    insert into public.centros_qr (centro_trabajo_id) values (v_centro.id) on conflict do nothing;
    select secreto into v_secreto from public.centros_qr where centro_trabajo_id = v_centro.id;
    v_ventana := public._qr_ventana(v_ev.hora_servidor);
    v_resultado := case when v_codigo in (public._qr_codigo(v_secreto, v_ventana), public._qr_codigo(v_secreto, v_ventana - 1),
                                          public._qr_codigo(v_secreto, v_ventana - 2))
                        then 'valido' else 'vencido' end;
  end if;

  insert into public.qr_evento (evento_id, empresa_id, trabajador_id, centro_trabajo_id, resultado)
  values (p_evento, v_ev.empresa_id, v_ev.trabajador_id, v_centro.id, v_resultado);
  return v_resultado;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke execute on function
  public._qr_ventana(timestamptz),
  public._qr_codigo(bytea, bigint),
  public._qr_centro_de_kiosco(uuid),
  public.qr_kiosco(),
  public.registrar_qr_checada(bigint, text)
from public, anon, authenticated;
grant execute on function public.qr_kiosco(), public.registrar_qr_checada(bigint, text) to authenticated;
