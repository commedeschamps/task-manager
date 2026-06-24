INSERT INTO app_users (email, password_hash, display_name, role, enabled)
VALUES ('legacy@task-manager.invalid', 'legacy-account-disabled', 'Legacy data', 'USER', FALSE)
ON CONFLICT (email) DO NOTHING;

ALTER TABLE tasks ADD COLUMN user_id BIGINT;

UPDATE tasks
SET user_id = (SELECT id FROM app_users WHERE email = 'legacy@task-manager.invalid')
WHERE user_id IS NULL;

ALTER TABLE tasks ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE tasks
    ADD CONSTRAINT fk_tasks_user FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE;

CREATE INDEX idx_tasks_user_id ON tasks (user_id);
CREATE INDEX idx_tasks_user_status ON tasks (user_id, status);
CREATE INDEX idx_tasks_user_created_at ON tasks (user_id, created_at);
