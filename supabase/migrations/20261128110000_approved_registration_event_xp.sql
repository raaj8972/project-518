-- Award event XP from approved registrations; no manual attendance is needed.
CREATE OR REPLACE VIEW public.student_verified_event_scores AS
WITH qualified AS(
 SELECT r.user_id,r.event_id,rr.round_id,
 bool_or(lower(er.name) ~ '(^|[^a-z])final(e|s)?([^a-z]|$)' AND lower(er.name) !~ '(semi|quarter)[ -]?final') is_final,
 max(CASE rr.prize_rank WHEN '1st' THEN 50 WHEN '2nd' THEN 30 WHEN '3rd' THEN 20 ELSE 0 END) prize
 FROM public.registrations r JOIN public.registration_rounds rr ON rr.registration_id=r.id AND rr.status='qualified'
 JOIN public.event_rounds er ON er.id=rr.round_id AND er.event_id=r.event_id
 JOIN public.events closed_event ON closed_event.id=r.event_id AND closed_event.registration_open IS FALSE
 WHERE r.status='approved' AND r.deleted_at IS NULL AND r.user_id IS NOT NULL
 GROUP BY r.user_id,r.event_id,rr.round_id
), approved_events AS(
 SELECT DISTINCT r.user_id,r.event_id
 FROM public.registrations r
 WHERE r.status='approved' AND r.deleted_at IS NULL AND r.user_id IS NOT NULL
)
SELECT a.user_id,a.event_id,e.festival_year,e.title,
 count(q.round_id)::integer qualified_rounds,
 (count(q.round_id) FILTER(WHERE NOT q.is_final))::integer nonfinal_rounds,
 (count(q.round_id) FILTER(WHERE q.is_final))::integer final_rounds,
 coalesce(max(q.prize),0)::integer prize_points,
 (100+count(q.round_id)*50)::integer xp,
 (20+count(q.round_id) FILTER(WHERE NOT q.is_final)*10+count(q.round_id) FILTER(WHERE q.is_final)*20+coalesce(max(q.prize),0))::integer r_points
FROM approved_events a JOIN public.events e ON e.id=a.event_id LEFT JOIN qualified q ON q.user_id=a.user_id AND q.event_id=a.event_id
GROUP BY a.user_id,a.event_id,e.festival_year,e.title;

REVOKE ALL ON public.student_verified_event_scores FROM anon,authenticated;
