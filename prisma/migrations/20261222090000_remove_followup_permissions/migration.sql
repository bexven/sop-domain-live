-- Data only (no schema change): the WhatsApp follow-up module was removed, but its permission keys were still stored
-- on roles and people ("1 · 2 permissions" with nothing ticked). Only keys starting with "followup." are taken out.
UPDATE "PermissionRole"
SET "permissions" = ARRAY(SELECT p FROM unnest("permissions") AS p WHERE p NOT LIKE 'followup.%'), "updatedAt" = NOW()
WHERE EXISTS (SELECT 1 FROM unnest("permissions") AS p WHERE p LIKE 'followup.%');

UPDATE "User"
SET "permissions" = ARRAY(SELECT p FROM unnest("permissions") AS p WHERE p NOT LIKE 'followup.%')
WHERE EXISTS (SELECT 1 FROM unnest("permissions") AS p WHERE p LIKE 'followup.%');

UPDATE "User"
SET "extraPermissions" = ARRAY(SELECT p FROM unnest("extraPermissions") AS p WHERE p NOT LIKE 'followup.%')
WHERE EXISTS (SELECT 1 FROM unnest("extraPermissions") AS p WHERE p LIKE 'followup.%');
