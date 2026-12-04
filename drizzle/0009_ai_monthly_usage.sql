CREATE TABLE "ai_monthly_usage" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "month_key" text NOT NULL,
  "cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
  "input_tokens" integer DEFAULT 0 NOT NULL,
  "output_tokens" integer DEFAULT 0 NOT NULL,
  "request_count" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "ai_monthly_usage_user_id_month_key_unique" UNIQUE("user_id", "month_key")
);
--> statement-breakpoint
ALTER TABLE "ai_monthly_usage" ADD CONSTRAINT "ai_monthly_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
