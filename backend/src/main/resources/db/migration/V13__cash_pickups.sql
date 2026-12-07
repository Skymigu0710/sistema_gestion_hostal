-- Recojo de caja: en un momento se retira el efectivo y se deja un monto de sencillo.
-- A partir de ahí la caja física vuelve a sumar desde ese sencillo.
create table cash_pickups (
    id bigserial primary key,
    at timestamptz not null default now(),
    balance_before numeric(10, 2) not null,
    left_amount numeric(10, 2) not null,
    note varchar(200),
    created_by bigint references app_users (id)
);
create index idx_cash_pickups_at on cash_pickups (at);