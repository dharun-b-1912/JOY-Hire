-- A vacancy is often closed once its seat is filled. While a free replacement is owed on it, candidates must still be addable.
drop policy applications_insert on public.applications;
create policy applications_insert on public.applications for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter')
  and exists (select 1 from public.vacancies v where v.id = vacancy_id
    and (v.status = 'open'
      or exists (select 1 from public.replacement_cases c where c.vacancy_id = v.id and c.status = 'open'))));
