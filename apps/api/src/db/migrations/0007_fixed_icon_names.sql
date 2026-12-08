-- Studies saved before #24 get the current name of their uploaded fixed and start icon images, as the API now
-- stores it on save, so renaming the media later doesn't change the export. The link is built as `mediaLink`
-- builds it, with the file name encoded as encodeURIComponent encodes it.
CREATE TEMPORARY TABLE "icon_names" AS
SELECT m."account_id",
  '/api/files/' || m."account_id" || '/' || (
    SELECT string_agg(
      CASE WHEN c ~ '^[A-Za-z0-9_.!~*''()-]$' THEN c ELSE regexp_replace(upper(encode(convert_to(c, 'UTF8'), 'hex')), '(..)', '%\1', 'g') END,
      '' ORDER BY i)
    FROM regexp_split_to_table(m."filename", '') WITH ORDINALITY AS t(c, i)
  ) AS "link",
  m."name"
FROM "media" m
WHERE m."type" = 'image';
--> statement-breakpoint
UPDATE "studies" s SET "settings" = jsonb_set(s."settings", '{mapping1,fixedIcon,name}', to_jsonb(n."name"))
FROM "icon_names" n
WHERE n."account_id" = s."account_id" AND s."settings" #>> '{mapping1,fixedIcon,image,link}' = n."link" AND s."settings" #> '{mapping1,fixedIcon,name}' IS NULL;
--> statement-breakpoint
UPDATE "studies" s SET "settings" = jsonb_set(s."settings", '{mapping1,startIcon,name}', to_jsonb(n."name"))
FROM "icon_names" n
WHERE n."account_id" = s."account_id" AND s."settings" #>> '{mapping1,startIcon,image,link}' = n."link" AND s."settings" #> '{mapping1,startIcon,name}' IS NULL;
--> statement-breakpoint
UPDATE "studies" s SET "settings" = jsonb_set(s."settings", '{mapping2,fixedIcon,name}', to_jsonb(n."name"))
FROM "icon_names" n
WHERE n."account_id" = s."account_id" AND s."settings" #>> '{mapping2,fixedIcon,image,link}' = n."link" AND s."settings" #> '{mapping2,fixedIcon,name}' IS NULL;
--> statement-breakpoint
UPDATE "studies" s SET "settings" = jsonb_set(s."settings", '{mapping2,startIcon,name}', to_jsonb(n."name"))
FROM "icon_names" n
WHERE n."account_id" = s."account_id" AND s."settings" #>> '{mapping2,startIcon,image,link}' = n."link" AND s."settings" #> '{mapping2,startIcon,name}' IS NULL;
--> statement-breakpoint
DROP TABLE "icon_names";
