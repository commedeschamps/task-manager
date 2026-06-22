alter table tasks
  add constraint chk_tasks_title_not_blank check (btrim(title) <> ''),
  add constraint chk_tasks_description_length check (description is null or char_length(description) <= 2000),
  add constraint chk_tasks_status check (status in ('TO_DO', 'IN_PROGRESS', 'DONE')),
  add constraint chk_tasks_priority check (priority in ('LOW', 'MEDIUM', 'HIGH'));

create index if not exists idx_tasks_created_at on tasks (created_at);
