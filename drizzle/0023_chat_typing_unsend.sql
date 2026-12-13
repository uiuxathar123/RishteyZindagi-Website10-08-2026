ALTER TABLE "chat_participants" ADD COLUMN "typing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "deleted_at" timestamp with time zone;