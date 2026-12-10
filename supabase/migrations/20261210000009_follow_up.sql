-- Follow-up: tasks given to someone else that the owner wants to keep an eye on.
alter table public.tasks add column if not exists follow boolean not null default false;

-- A repeating task keeps its follow-up mark on the next occurrence.
create or replace function private.handle_task_done()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tz text;
  base_local timestamp;
  today date;
  nd date;
  new_due timestamptz;
  nid uuid := gen_random_uuid();
begin
  if new.status = 'done' and old.status is distinct from 'done'
     and new.recurrence is not null and new.next_occurrence_id is null and new.deleted_at is null then
    select p.time_zone into tz from public.profiles p where p.id = new.created_by;
    tz := coalesce(tz, 'UTC');
    base_local := coalesce(new.due_at, now()) at time zone tz;
    today := (now() at time zone tz)::date;
    nd := private.next_recurring_date(base_local::date, new.recurrence, today);
    if nd is null then
      return new;
    end if;
    new_due := case
      when new.due_at is null then (nd + time '09:00') at time zone tz
      else (nd + base_local::time) at time zone tz
    end;

    insert into public.tasks (id, workspace_id, created_by, assignee_id, assignee_name, title, details, kind, status,
                              priority, due_at, due_has_time, remind_minutes, source_kind, source_text, category,
                              recurrence, series_id, occurrence_of, position, follow)
    values (nid, new.workspace_id, new.created_by, new.assignee_id, new.assignee_name, new.title, new.details, new.kind, 'open',
            new.priority, new_due, new.due_has_time, new.remind_minutes, new.source_kind, new.source_text, new.category,
            new.recurrence, coalesce(new.series_id, new.id), new.id, new.position, new.follow);

    insert into public.task_steps (task_id, title, position)
    select nid, s.title, s.position from public.task_steps s where s.task_id = new.id and s.deleted_at is null;

    insert into public.comments (task_id, author_id, kind, body)
    values (nid, new.created_by, 'event', 'repeat:created');

    update public.tasks set next_occurrence_id = nid where id = new.id;
  end if;
  return new;
end $$;
