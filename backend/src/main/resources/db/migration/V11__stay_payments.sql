-- Pagos (o devoluciones, con monto negativo) hechos durante la estadía fuera de los cargos: p. ej. la diferencia al cambiar de habitación.
create table stay_payments (
    id bigserial primary key,
    stay_id bigint not null references stays (id),
    concept varchar(20) not null,
    payment_method varchar(10) not null,
    amount numeric(10, 2) not null,
    created_by bigint references app_users (id),
    created_at timestamptz not null default now()
);
create index idx_stay_payments_stay on stay_payments (stay_id);
