-- Round 4 of Khairkom nominations is open to every student (decision of the administration, 2026-12-14).
-- A student nominated in rounds 1-3 may be nominated again in round 4. The earlier nominations stay
-- visible (khairkom_round_four_status, khairkom_check_identity) but no longer block the save.
-- Apply after khairkom-fourth-round.sql. The unblock table and functions are kept unchanged.
create or replace function quran_private.assert_khairkom_not_prior(p_term uuid, p_student uuid, p_identity text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  return;
end; $$;
revoke all on function quran_private.assert_khairkom_not_prior(uuid,uuid,text) from public,anon,authenticated;
