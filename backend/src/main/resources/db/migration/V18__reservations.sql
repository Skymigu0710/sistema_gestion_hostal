-- Reservas: adelanto pagado al reservar; el resto se cobra al ocupar la habitación
create table reservations (
    id bigserial primary key,
    room_id bigint not null references rooms (id),
    customer_name varchar(255) not null,
    dni varchar(8),
    phone varchar(20),
    arrival_at timestamptz not null,
    advance_amount numeric(10, 2) not null default 0,
    payment_method varchar(10),
    payment_method2 varchar(10),
    amount2 numeric(10, 2),
    status varchar(10) not null default 'ACTIVE',
    notes varchar(300),
    stay_id bigint references stays (id),
    cancel_reason varchar(300),
    cancelled_at timestamptz,
    cancelled_by bigint references app_users (id),
    refund_method varchar(10),
    created_by bigint references app_users (id),
    created_at timestamptz not null default now()
);
create index idx_reservations_status on reservations (status);
create index idx_reservations_created on reservations (created_at);

-- La estadía que nace de una reserva guarda el adelanto (ya cobrado en la reserva)
alter table stays add column advance_amount numeric(10, 2) not null default 0;
alter table stays add column reservation_id bigint references reservations (id);

-- Vuelto de un adelanto pagado en efectivo
alter table cash_changes add column reservation_id bigint references reservations (id);
