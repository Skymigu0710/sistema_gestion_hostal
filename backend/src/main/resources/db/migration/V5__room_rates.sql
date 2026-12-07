-- Tarifas múltiples por tipo de habitación (p. ej. 2 horas a S/25, 3 horas a S/40, noche a S/60).
create table room_rates (
    id bigserial primary key,
    room_type_id bigint not null references room_types (id),
    mode varchar(10) not null,
    price numeric(10, 2) not null,
    hours int,
    checkout_time time,
    active boolean not null default true
);
create index idx_room_rates_type on room_rates (room_type_id);

insert into room_rates (room_type_id, mode, price, hours)
select id, 'HOURLY', hourly_price, hourly_hours from room_types where hourly_price is not null;

insert into room_rates (room_type_id, mode, price, checkout_time)
select id, 'NIGHT', night_price, coalesce(night_checkout_time, '12:00') from room_types where night_price is not null;

alter table room_types drop column hourly_price;
alter table room_types drop column hourly_hours;
alter table room_types drop column night_price;
alter table room_types drop column night_checkout_time;

-- Nombre de la tarifa con la que se registró la estadía (p. ej. "2 horas", "Noche").
alter table stays add column rate_name varchar(80);
