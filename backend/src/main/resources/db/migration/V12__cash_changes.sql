-- Vuelto de pagos en efectivo: el cliente entrega mas de lo debido y el vuelto se devuelve con efectivo o Yape.
-- Sirve para recalcular lo que realmente entra y sale de cada metodo en el cierre de caja.
create table cash_changes (
    id bigserial primary key,
    stay_id bigint references stays (id),
    sale_id bigint references sales (id),
    cash_amount numeric(10, 2) not null,
    received numeric(10, 2) not null,
    change_amount numeric(10, 2) not null,
    change_method varchar(10) not null,
    created_by bigint references app_users (id),
    created_at timestamptz not null default now()
);
create index idx_cash_changes_created on cash_changes (created_at);
create index idx_cash_changes_stay on cash_changes (stay_id);

-- Cobros al salir de estadías ya cerradas (antes no se guardaban como movimiento), para que la caja cuadre.
insert into stay_payments (stay_id, concept, payment_method, amount, created_at)
select id, 'CHECKOUT', payment_method, amt, check_out
from (
    select s.id, s.payment_method, s.check_out,
           s.total_amount - s.entry_paid_amount
           - coalesce((select sum(x.total) from sales x where x.stay_id = s.id and x.payment_method is not null), 0)
           - coalesce((select sum(e.amount) from stay_extras e where e.stay_id = s.id and e.kind = 'MANUAL' and e.payment_method is not null), 0)
           - coalesce((select sum(p.amount) from stay_payments p where p.stay_id = s.id), 0) as amt
    from stays s
    where s.status = 'CLOSED' and s.payment_method is not null
) q
where amt > 0;
