CREATE TABLE "practice_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"task" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practice_tasks_accountId_name_unique" UNIQUE("account_id","name")
);
--> statement-breakpoint
ALTER TABLE "practice_tasks" ADD CONSTRAINT "practice_tasks_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- An own Practice task of #26 becomes a saved Practice task named after its study, with the study's ID, which the study then refers to.
-- Study names are only unique per researcher in the app, so a name already taken by an earlier task gets the first free number.
DO $$
DECLARE
	"own" record;
	"candidate" text;
	"n" integer;
BEGIN
	FOR "own" IN SELECT "id", "account_id", "created_at", "settings"->>'topic' AS "topic", "settings"->'practice'->'task' AS "task" FROM "studies" WHERE "settings"->'practice' ? 'task' ORDER BY "created_at", "id" LOOP
		"candidate" := "own"."topic";
		"n" := 1;
		WHILE EXISTS (SELECT 1 FROM "practice_tasks" WHERE "account_id" = "own"."account_id" AND "name" = "candidate") LOOP
			"n" := "n" + 1;
			"candidate" := "own"."topic" || ' (' || "n" || ')';
		END LOOP;
		INSERT INTO "practice_tasks" ("id", "account_id", "name", "task", "created_at") VALUES ("own"."id", "own"."account_id", "candidate", "own"."task", "own"."created_at");
	END LOOP;
END $$;--> statement-breakpoint
UPDATE "studies" SET "settings" = jsonb_set("settings", '{practice}', (("settings"->'practice') - 'task'::text) || jsonb_build_object('taskId', "id"::text)) WHERE "settings"->'practice' ? 'task';
