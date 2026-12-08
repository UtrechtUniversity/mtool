-- Studies made before the practice warning text setting play the practice fail audio.
UPDATE "studies" SET "settings" = jsonb_set("settings", '{practice}', ("settings"->'practice') || '{"failFeedback": "audio", "failText": ""}'::jsonb) WHERE NOT "settings"->'practice' ? 'failFeedback';
