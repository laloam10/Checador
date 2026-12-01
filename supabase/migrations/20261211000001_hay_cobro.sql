-- =============================================================================
-- Checador: ¿está encendido el cobro? (para el alta de empresa)
--
-- Quien aún no tiene empresa no puede leer ajustes_cobro ni situacion_cobro(). El alta de
-- empresa lo necesita para no prometer «14 días de prueba, después pagas» mientras el cobro está
-- apagado (decisión del 2026-12-01). Solo devuelve sí o no; ningún otro dato.
-- =============================================================================

create function public.hay_cobro() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select activo from public.ajustes_cobro), false)
$$;
revoke execute on function public.hay_cobro() from public, anon;
grant execute on function public.hay_cobro() to authenticated;
