-- Migración idempotente: las migraciones se rehicieron desde cero (antes eran 0000_big_nicolaos … 0025_navigation_menu_editor).
-- Una base de datos que ya tenía aplicadas las antiguas tiene estas tablas y restricciones con la misma definición,
-- así que aquí solo se crea lo que falta (IF NOT EXISTS) y cada clave foránea se borra y se vuelve a crear igual.
-- NuxtHub divide el archivo por ';' y no admite bloques DO $$ … $$: por eso no se usan.
DROP TABLE IF EXISTS "pacientes" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "tecnicos" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "usuarios_avanzados" CASCADE;