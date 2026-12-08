-- Studies made before the weighted arrows setting offered arrow strengths 1 to 3, so they keep them.
UPDATE "studies" SET "settings" = "settings" || '{"weightedArrows": true}'::jsonb WHERE NOT "settings" ? 'weightedArrows';
