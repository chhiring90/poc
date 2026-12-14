import {
  sql,
  type MigrateDownArgs,
  type MigrateUpArgs,
} from "@payloadcms/db-postgres";

// Discovery-call booking: the `bookings` collection and the
// `bookingSettings` global (weekly hours, date ranges, notify emails).
// Additive and idempotent, like the other hand-written migrations, so it is
// safe on a database that `next dev` has already pushed this schema to.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "public"."enum_bookings_status" AS ENUM('confirmed', 'cancelled');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "public"."enum_booking_settings_weekly_hours_day" AS ENUM('sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "public"."enum_booking_settings_date_overrides_type" AS ENUM('unavailable', 'available');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      CREATE TYPE "public"."enum_booking_settings_meeting_provider" AS ENUM('zoho', 'jitsi');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "bookings" (
      "id" serial PRIMARY KEY NOT NULL,
      "name" varchar NOT NULL,
      "email" varchar NOT NULL,
      "company" varchar,
      "notes" varchar,
      "starts_at" timestamp(3) with time zone NOT NULL,
      "ends_at" timestamp(3) with time zone NOT NULL,
      "status" "enum_bookings_status" DEFAULT 'confirmed' NOT NULL,
      "visitor_time_zone" varchar,
      "meeting_provider" varchar,
      "meeting_url" varchar,
      "host_meeting_url" varchar,
      "meeting_id" varchar,
      "delivery_log" varchar,
      "slot_key" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "bookings_email_idx" ON "bookings" USING btree ("email");
    CREATE INDEX IF NOT EXISTS "bookings_starts_at_idx" ON "bookings" USING btree ("starts_at");
    CREATE INDEX IF NOT EXISTS "bookings_status_idx" ON "bookings" USING btree ("status");
    CREATE UNIQUE INDEX IF NOT EXISTS "bookings_slot_key_idx" ON "bookings" USING btree ("slot_key");
    CREATE INDEX IF NOT EXISTS "bookings_updated_at_idx" ON "bookings" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "bookings_created_at_idx" ON "bookings" USING btree ("created_at");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "bookings_id" integer;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_bookings_id_idx" ON "payload_locked_documents_rels" USING btree ("bookings_id");
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_bookings_fk"
        FOREIGN KEY ("bookings_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "booking_settings" (
      "id" serial PRIMARY KEY NOT NULL,
      "enabled" boolean DEFAULT true,
      "use_weekly_hours" boolean DEFAULT true,
      "timezone" varchar DEFAULT 'Europe/London' NOT NULL,
      "slot_minutes" numeric DEFAULT 30,
      "buffer_minutes" numeric DEFAULT 0,
      "min_notice_hours" numeric DEFAULT 12,
      "max_days_ahead" numeric DEFAULT 60,
      "max_upcoming_per_email" numeric DEFAULT 2,
      "host_name" varchar DEFAULT 'POC Tech',
      "meeting_provider" "enum_booking_settings_meeting_provider" DEFAULT 'zoho',
      "updated_at" timestamp(3) with time zone,
      "created_at" timestamp(3) with time zone
    );
    CREATE TABLE IF NOT EXISTS "booking_settings_weekly_hours" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "day" "enum_booking_settings_weekly_hours_day" NOT NULL,
      "start" varchar NOT NULL,
      "end" varchar NOT NULL
    );
    CREATE TABLE IF NOT EXISTS "booking_settings_date_overrides" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "type" "enum_booking_settings_date_overrides_type" DEFAULT 'unavailable' NOT NULL,
      "label" varchar,
      "from" timestamp(3) with time zone NOT NULL,
      "to" timestamp(3) with time zone NOT NULL,
      "start" varchar,
      "end" varchar
    );
    CREATE TABLE IF NOT EXISTS "booking_settings_notify_emails" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "email" varchar NOT NULL
    );
  `);

  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE "booking_settings_weekly_hours" ADD CONSTRAINT "booking_settings_weekly_hours_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."booking_settings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      ALTER TABLE "booking_settings_date_overrides" ADD CONSTRAINT "booking_settings_date_overrides_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."booking_settings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    DO $$ BEGIN
      ALTER TABLE "booking_settings_notify_emails" ADD CONSTRAINT "booking_settings_notify_emails_parent_id_fk"
        FOREIGN KEY ("_parent_id") REFERENCES "public"."booking_settings"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
    CREATE INDEX IF NOT EXISTS "booking_settings_weekly_hours_order_idx" ON "booking_settings_weekly_hours" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "booking_settings_weekly_hours_parent_id_idx" ON "booking_settings_weekly_hours" USING btree ("_parent_id");
    CREATE INDEX IF NOT EXISTS "booking_settings_date_overrides_order_idx" ON "booking_settings_date_overrides" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "booking_settings_date_overrides_parent_id_idx" ON "booking_settings_date_overrides" USING btree ("_parent_id");
    CREATE INDEX IF NOT EXISTS "booking_settings_notify_emails_order_idx" ON "booking_settings_notify_emails" USING btree ("_order");
    CREATE INDEX IF NOT EXISTS "booking_settings_notify_emails_parent_id_idx" ON "booking_settings_notify_emails" USING btree ("_parent_id");
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_bookings_fk";
    DROP INDEX IF EXISTS "payload_locked_documents_rels_bookings_id_idx";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "bookings_id";
    DROP TABLE IF EXISTS "booking_settings_notify_emails" CASCADE;
    DROP TABLE IF EXISTS "booking_settings_date_overrides" CASCADE;
    DROP TABLE IF EXISTS "booking_settings_weekly_hours" CASCADE;
    DROP TABLE IF EXISTS "booking_settings" CASCADE;
    DROP TABLE IF EXISTS "bookings" CASCADE;
    DROP TYPE IF EXISTS "public"."enum_booking_settings_meeting_provider";
    DROP TYPE IF EXISTS "public"."enum_booking_settings_date_overrides_type";
    DROP TYPE IF EXISTS "public"."enum_booking_settings_weekly_hours_day";
    DROP TYPE IF EXISTS "public"."enum_bookings_status";
  `);
}
