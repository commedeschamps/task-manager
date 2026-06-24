ALTER TABLE app_users ADD COLUMN username VARCHAR(32);

WITH normalized AS (
    SELECT
        id,
        COALESCE(
            NULLIF(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9._-]+', '-', 'g'), ''),
            'user'
        ) AS base_username
    FROM app_users
)
UPDATE app_users AS users
SET username = left(normalized.base_username, greatest(1, 31 - length(users.id::text))) || '_' || users.id::text
FROM normalized
WHERE normalized.id = users.id;

ALTER TABLE app_users ALTER COLUMN username SET NOT NULL;
ALTER TABLE app_users ADD CONSTRAINT uq_app_users_username UNIQUE (username);
ALTER TABLE app_users ADD CONSTRAINT chk_app_users_username
    CHECK (username ~ '^[a-z0-9._-]{3,32}$');
CREATE INDEX idx_app_users_username ON app_users (username);

ALTER TABLE app_users DROP CONSTRAINT IF EXISTS uq_app_users_email;
DROP INDEX IF EXISTS idx_app_users_email;
ALTER TABLE app_users DROP COLUMN email;
ALTER TABLE app_users DROP COLUMN display_name;
