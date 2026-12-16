-- Last-Super-Admin tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: USER_TESTS_PASSED
do $test$
declare
  u1 constant uuid := '00000000-0000-4000-8000-0000000000f1';
  u2 constant uuid := '00000000-0000-4000-8000-0000000000f2';
  failed text[] := '{}';
  t text;
begin
  insert into auth.users (id, email) values (u1, 'u1@test.invalid'), (u2, 'u2@test.invalid');
  insert into public.profiles (id, full_name, role) values (u1, 'One', 'super_admin');
  update public.profiles set is_active = false where id <> u1 and role = 'super_admin' and is_active;

  foreach t in array array[
    format('update public.profiles set role = ''recruiter'' where id = %L', u1),
    format('update public.profiles set is_active = false where id = %L', u1),
    format('delete from public.profiles where id = %L', u1)
  ] loop
    begin
      execute t;
      failed := failed || ('allowed: ' || t);
      raise exception 'undo' using errcode = 'UT001';
    exception
      when sqlstate 'UT001' then null;
      when others then
        if sqlerrm !~ 'at least one active Super Admin' then failed := failed || sqlerrm; end if;
    end;
  end loop;

  insert into public.profiles (id, full_name, role) values (u2, 'Two', 'super_admin');
  begin
    update public.profiles set role = 'recruiter' where id = u1;
  exception when others then
    failed := failed || ('could not demote one of two: ' || sqlerrm);
  end;

  if cardinality(failed) > 0 then
    raise exception 'USER_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'USER_TESTS_PASSED';
end
$test$;
