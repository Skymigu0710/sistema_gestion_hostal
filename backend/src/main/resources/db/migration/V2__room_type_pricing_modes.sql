-- Cada tipo de habitación define su tarifa por horas y/o por noche.
alter table room_types add column hourly_price numeric(10, 2);
alter table room_types add column hourly_hours int;
alter table room_types add column night_price numeric(10, 2);
alter table room_types add column night_checkout_time time;

update room_types set hourly_price = price, hourly_hours = included_hours where billing_mode = 'HOURLY';
update room_types set night_price = price, night_checkout_time = '12:00' where billing_mode = 'NIGHT';

alter table room_types drop column billing_mode;
alter table room_types drop column price;
alter table room_types drop column included_hours;

-- Modalidad con la que se registró cada estadía.
alter table stays add column billing_mode varchar(10) not null default 'HOURLY';
