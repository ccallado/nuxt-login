-- Solo quedan modificado_por y fecha_modificacion: las antiguas modifiedAt / updated_at / fecha_actualizacion,
-- creadaPorId / modificadoPorId (propiedades) y actualizado_por (usuarios_avanzados) pasan a las columnas de
-- auditoría (con el trigger de sellos desactivado) y se borran. Como las antiguas se rellenaban también al crear,
-- solo cuenta como modificación una fecha posterior en más de un segundo a la de creación.
-- user_sessions.modified_at se mantiene: es la última actividad de la sesión.
ALTER TABLE "users" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "users" SET fecha_modificacion = "modifiedAt"::timestamptz WHERE fecha_modificacion IS NULL AND "modifiedAt" > fecha_creacion + interval '1 second';--> statement-breakpoint
ALTER TABLE "users" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "clientes" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "clientes" SET fecha_modificacion = "updated_at"::timestamptz WHERE fecha_modificacion IS NULL AND "updated_at" > fecha_creacion + interval '1 second';--> statement-breakpoint
ALTER TABLE "clientes" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "propiedades" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "propiedades" SET creado_por = COALESCE(creado_por, "creadaPorId");--> statement-breakpoint
ALTER TABLE "propiedades" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "propiedades" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "propiedades" SET fecha_modificacion = "modifiedAt"::timestamptz, modificado_por = "modificadoPorId" WHERE fecha_modificacion IS NULL AND "modifiedAt" > fecha_creacion + interval '1 second';--> statement-breakpoint
ALTER TABLE "propiedades" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DISABLE TRIGGER auditoria_sello;--> statement-breakpoint
UPDATE "usuarios_avanzados" SET fecha_modificacion = "fecha_actualizacion"::timestamptz, modificado_por = "actualizado_por" WHERE fecha_modificacion IS NULL AND "fecha_actualizacion" > fecha_creacion + interval '1 second';--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" ENABLE TRIGGER auditoria_sello;--> statement-breakpoint
ALTER TABLE "propiedades" DROP CONSTRAINT "propiedades_creadaPorId_users_id_fk";
--> statement-breakpoint
ALTER TABLE "propiedades" DROP CONSTRAINT "propiedades_modificadoPorId_users_id_fk";
--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DROP CONSTRAINT "usuarios_avanzados_actualizado_por_users_id_fk";
--> statement-breakpoint
ALTER TABLE "clientes" DROP COLUMN "updated_at";--> statement-breakpoint
ALTER TABLE "propiedades" DROP COLUMN "creadaPorId";--> statement-breakpoint
ALTER TABLE "propiedades" DROP COLUMN "modifiedAt";--> statement-breakpoint
ALTER TABLE "propiedades" DROP COLUMN "modificadoPorId";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "modifiedAt";--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DROP COLUMN "fecha_actualizacion";--> statement-breakpoint
ALTER TABLE "usuarios_avanzados" DROP COLUMN "actualizado_por";
