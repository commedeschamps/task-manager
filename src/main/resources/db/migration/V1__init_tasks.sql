create table if not exists tasks (
  id bigserial primary key,
  title varchar(200) not null,
  description text,
  status varchar(20) not null,
  priority varchar(20) not null,
  created_at timestamp not null,
  updated_at timestamp not null,
  due_date date,
  completed_at timestamp
);
