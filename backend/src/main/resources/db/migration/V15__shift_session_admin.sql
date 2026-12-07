-- Acciones del administrador sobre los turnos: abrir para cubrir, extender y cerrar.
alter table shift_sessions add column opened_by bigint references app_users (id);
alter table shift_sessions add column extended_hours int not null default 0;
alter table shift_sessions add column closed_by bigint references app_users (id);