-- Forma de pago del monto de la habitación, registrada al ingresar.
-- payment_method pasa a ser la forma de pago de lo cobrado al salir (tiempo extra y productos).
alter table stays add column entry_payment_method varchar(10);
