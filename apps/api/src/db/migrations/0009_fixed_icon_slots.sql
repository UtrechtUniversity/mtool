-- Mapping screens have a fixed icon start at the left, center in the middle and end at the right since #365, each at the top, center or
-- bottom. The start icon moves to the left and the fixed icon, the end icon, to the right, both at the height they had. A fixed icon in
-- the center becomes the center icon, since that is where participants saw it, unless there is a start icon or the direction check is on:
-- then it is the end point of the path and keeps its End badge, direction check and export at the right.
CREATE FUNCTION pg_temp.fixed_icon_column(icon jsonb, side text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT icon || jsonb_build_object('position', CASE
    WHEN icon->>'position' LIKE 'top%' THEN 'top-' || side
    WHEN icon->>'position' LIKE 'bottom%' THEN 'bottom-' || side
    WHEN side = 'center' THEN 'center'
    ELSE side || '-center' END)
$$;
--> statement-breakpoint
CREATE FUNCTION pg_temp.fixed_icon_slots(m jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN m->'fixedIcon'->>'position' = 'center' AND m->'fixedIcon'->'image'->>'link' <> ''
      AND coalesce(m->'startIcon'->'image'->>'link', '') = ''
      AND coalesce(m->>'directionCheck', 'false') <> 'true' THEN
      m || jsonb_build_object('centerIcon', m->'fixedIcon', 'fixedIcon', jsonb_build_object('image', jsonb_build_object('link', ''), 'position', 'right-center', 'movable', false))
    ELSE m || jsonb_build_object('fixedIcon', pg_temp.fixed_icon_column(m->'fixedIcon', 'right'))
  END
  || CASE WHEN jsonb_typeof(m->'startIcon') = 'object' THEN jsonb_build_object('startIcon', pg_temp.fixed_icon_column(m->'startIcon', 'left')) ELSE '{}'::jsonb END
$$;
--> statement-breakpoint
UPDATE "studies" SET "settings" = jsonb_set("settings", '{mapping1}', pg_temp.fixed_icon_slots("settings"->'mapping1'))
WHERE jsonb_typeof("settings"->'mapping1') = 'object';
--> statement-breakpoint
UPDATE "studies" SET "settings" = jsonb_set("settings", '{mapping2}', pg_temp.fixed_icon_slots("settings"->'mapping2'))
WHERE jsonb_typeof("settings"->'mapping2') = 'object';
--> statement-breakpoint
DROP FUNCTION pg_temp.fixed_icon_slots(jsonb);
--> statement-breakpoint
DROP FUNCTION pg_temp.fixed_icon_column(jsonb, text);
