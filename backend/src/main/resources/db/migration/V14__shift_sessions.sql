-- Turno trabajado por un trabajador: se abre al iniciar sesión (hasta 3 h antes de su horario)
-- y termina al pulsar "Cerrar turno" o, si no lo cierra, 3 h después del fin de su horario.
create table shift_sessions (
    id bigserial primary key,
    user_id bigint not null references app_users (id),
    shift_id bigint not null references shifts (id),
    opened_at timestamptz not null,
    expires_at timestamptz not null,
    closed_at timestamptz
);
create index idx_shift_sessions_user on shift_sessions (user_id, closed_at);