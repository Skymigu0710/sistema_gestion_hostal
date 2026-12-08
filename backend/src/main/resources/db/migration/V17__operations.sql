-- 7. Calendario del personal: días de descanso y coberturas de turno (descansero)
create table worker_schedule (
    id bigserial primary key,
    user_id bigint not null references app_users (id),
    date date not null,
    type varchar(10) not null,
    shift_id bigint references shifts (id),
    from_time time,
    note varchar(120),
    created_by bigint references app_users (id)
);
create index idx_worker_schedule_user_date on worker_schedule (user_id, date);

-- 3. Catálogo de extras: incidentes, horas, persona extra y otros
create table extra_items (
    id bigserial primary key,
    category varchar(10) not null,
    name varchar(80) not null,
    price numeric(10, 2) not null,
    minutes int not null default 0,
    active boolean not null default true
);
insert into extra_items (category, name, price, minutes) values
    ('HOURS', '+30 minutos', 5, 30),
    ('HOURS', '+1 hora', 10, 60),
    ('PERSON', 'Persona adicional', 10, 0);
alter table stay_extras add column item_id bigint references extra_items (id);
alter table stay_extras add column category varchar(10);
alter table stay_extras add column name varchar(80);
update stay_extras set category = 'HOURS' where kind = 'MANUAL';

-- 2. Cochera (gratis): tipo de vehículo, nota y capacidad
alter table stays add column parking varchar(10);
alter table stays add column parking_note varchar(120);
insert into settings (key, value) values ('parking_car_spaces', '0'), ('parking_moto_spaces', '0')
    on conflict (key) do nothing;

-- 1. Pago en dos partes: segunda forma de pago y su monto
alter table stays add column entry_payment_method2 varchar(10);
alter table stays add column entry_amount2 numeric(10, 2);
alter table sales add column payment_method2 varchar(10);
alter table sales add column amount2 numeric(10, 2);
alter table stay_extras add column payment_method2 varchar(10);
alter table stay_extras add column amount2 numeric(10, 2);
alter table stay_payments add column payment_method2 varchar(10);
alter table stay_payments add column amount2 numeric(10, 2);

-- 4. Historial de cambios hechos por el administrador
create table record_edits (
    id bigserial primary key,
    at timestamptz not null default now(),
    user_id bigint references app_users (id),
    stay_id bigint references stays (id) on delete cascade,
    sale_id bigint references sales (id) on delete cascade,
    entity varchar(20) not null,
    changes text not null
);
create index idx_record_edits_stay on record_edits (stay_id);