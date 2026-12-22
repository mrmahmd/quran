-- الرجوع الكامل عن new-look-trial.sql. يمس جدولي التجربة ووظائفها فقط، ولا يمس درجات أو تقارير أو طلابًا.
-- آراء المعلمين في الشكل الجديد تُحذف معه: احفظها أولًا إن أردتها.
-- للإيقاف السريع لا حاجة إليه: أغلق التجربة من «الإعدادات»، فيعود الجميع إلى الشكل الحالي.
begin;
drop function public.save_new_look(text, smallint, text);
drop function public.set_new_look_invited(text, boolean);
drop function public.set_new_look_audience(text);
drop function public.new_look_allowed();
drop table public.new_look_teachers;
drop table public.new_look_settings;
commit;
