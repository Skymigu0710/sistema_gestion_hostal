-- Estadías canceladas (con motivo) y cambio de habitación (se guarda de cuál habitación vino).
alter table stays add column cancel_reason varchar(300);
alter table stays add column cancelled_at timestamptz;
alter table stays add column cancelled_by bigint references app_users (id);
alter table stays add column previous_room varchar(20);
