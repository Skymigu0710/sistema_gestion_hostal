-- Eliminar usuario sin borrar sus registros: queda marcado como eliminado y su correo se libera.
alter table app_users add column deleted_at timestamptz;
alter table app_users add column deleted_email varchar(160);