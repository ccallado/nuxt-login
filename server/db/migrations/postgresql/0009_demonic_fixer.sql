CREATE TABLE "bloqueos" (
	"id" serial PRIMARY KEY NOT NULL,
	"tabla" varchar(63) NOT NULL,
	"clave" varchar(255) NOT NULL,
	"tipo" varchar(12) DEFAULT 'escritura' NOT NULL,
	"user_id" integer,
	"usuario" varchar(255) DEFAULT '' NOT NULL,
	"session_id" text,
	"motivo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bloqueos" ADD CONSTRAINT "bloqueos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueos" ADD CONSTRAINT "bloqueos_session_id_user_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."user_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_bloqueos_tabla" ON "bloqueos" USING btree ("tabla");