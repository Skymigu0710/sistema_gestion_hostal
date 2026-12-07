-- Se guarda qué promoción se aplicó (para recalcular el descuento al cambiar de habitación)
-- y cuánto se pagó realmente al ingresar (el monto de la habitación puede cambiar después).
alter table stays add column promotion_id bigint references promotions (id);
alter table stays add column entry_paid_amount numeric(10, 2) not null default 0;

update stays set entry_paid_amount = base_amount - discount_amount where entry_payment_method is not null;
update stays s set promotion_id = (select p.id from promotions p where p.name = s.promotion_name order by p.id limit 1)
 where s.promotion_name is not null;
