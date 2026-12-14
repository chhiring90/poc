import {
  sql,
  type MigrateDownArgs,
  type MigrateUpArgs,
} from "@payloadcms/db-postgres";

// Contact form: the `enquiries` collection (briefs from visitors who don't
// book a call) and `bookings.answers` (the contact page answers of visitors
// who do). Additive and idempotent, so it is safe after a `next dev` push.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "bookings" ADD COLUMN IF NOT EXISTS "answers" varchar;

    CREATE TABLE IF NOT EXISTS "enquiries" (
      "id" serial PRIMARY KEY NOT NULL,
      "name" varchar NOT NULL,
      "email" varchar NOT NULL,
      "company" varchar,
      "answers" varchar,
      "message" varchar,
      "delivery_log" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "enquiries_email_idx" ON "enquiries" USING btree ("email");
    CREATE INDEX IF NOT EXISTS "enquiries_updated_at_idx" ON "enquiries" USING btree ("updated_at");
    CREATE INDEX IF NOT EXISTS "enquiries_created_at_idx" ON "enquiries" USING btree ("created_at");

    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "enquiries_id" integer;
    CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_enquiries_id_idx" ON "payload_locked_documents_rels" USING btree ("enquiries_id");
    DO $$ BEGIN
      ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_enquiries_fk"
        FOREIGN KEY ("enquiries_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;
  `);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_enquiries_fk";
    DROP INDEX IF EXISTS "payload_locked_documents_rels_enquiries_id_idx";
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "enquiries_id";
    DROP TABLE IF EXISTS "enquiries" CASCADE;
    ALTER TABLE "bookings" DROP COLUMN IF EXISTS "answers";
  `);
}
