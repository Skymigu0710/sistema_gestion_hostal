-- Los cargos durante la estadía (productos y tiempo extra) se pagan en el momento, cada uno con su forma de pago.
-- paid_amount es lo que el cliente ya pagó (habitación al ingresar + cargos pagados). Lo pendiente al salir = total - paid_amount.
alter table stays add column paid_amount numeric(10, 2) not null default 0;
alter table stay_extras add column payment_method varchar(10);

-- Estadías anteriores: las cerradas se consideran pagadas por completo; las abiertas, solo la habitación si se registró su pago.
update stays set paid_amount = case
    when status = 'CLOSED' then total_amount
    when entry_payment_method is not null then base_amount - discount_amount
    else 0
end;
