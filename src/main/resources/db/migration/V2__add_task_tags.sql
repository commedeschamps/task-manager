create table if not exists task_tags (
  task_id bigint not null references tasks(id) on delete cascade,
  tag varchar(30) not null,
  primary key (task_id, tag)
);

create index if not exists idx_task_tags_tag on task_tags (lower(tag));
create index if not exists idx_tasks_status on tasks (status);
create index if not exists idx_tasks_priority on tasks (priority);
create index if not exists idx_tasks_due_date on tasks (due_date);
