-- Habitaciones del Hostal Deluxe Miraflores.
-- Por horas: Clásica S/40 (3 h), Temática S/45 (4 h).
-- Por noche: Clásica S/60, Temática S/70. Se ingresa a cualquier hora y la salida es a las 12:00.

insert into room_types (name, hourly_price, hourly_hours, night_price, night_checkout_time) values
    ('Clásica Matrimonial', 40.00, 3, 60.00, '12:00'),
    ('Clásica Personal',    40.00, 3, 60.00, '12:00'),
    ('Clásica Triple',      40.00, 3, 60.00, '12:00'),
    ('Temática Matrimonial', 45.00, 4, 70.00, '12:00'),
    ('Temática Doble',       45.00, 4, 70.00, '12:00');

insert into rooms (number, room_type_id)
select r.number, t.id
from (values
    ('202', 'Clásica Matrimonial'), ('203', 'Clásica Matrimonial'), ('204', 'Clásica Matrimonial'),
    ('205', 'Clásica Personal'),    ('206', 'Clásica Personal'),
    ('207', 'Clásica Matrimonial'), ('208', 'Clásica Matrimonial'),
    ('209', 'Clásica Triple'),
    ('301', 'Temática Matrimonial'), ('302', 'Temática Matrimonial'), ('303', 'Temática Matrimonial'),
    ('304', 'Temática Doble'),
    ('305', 'Temática Matrimonial'), ('306', 'Temática Matrimonial'), ('307', 'Temática Matrimonial'),
    ('308', 'Temática Matrimonial')
) as r (number, type_name)
join room_types t on t.name = r.type_name
where not exists (select 1 from rooms x where x.number = r.number);
