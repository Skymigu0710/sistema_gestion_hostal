-- Detalle del tiempo extra de cada estadía: ampliaciones manuales y exceso cobrado al salir.
create table stay_extras (
    id bigserial primary key,
    stay_id bigint not null references stays (id),
    kind varchar(10) not null,
    minutes int not null,
    amount numeric(10, 2) not null,
    created_by bigint references app_users (id),
    created_at timestamptz not null default now()
);
create index idx_stay_extras_stay on stay_extras (stay_id);
