-- Estadías con tarifa personalizada (monto u horas distintos a la tarifa de lista), para identificarlas en el registro.
alter table stays add column special boolean not null default false;

