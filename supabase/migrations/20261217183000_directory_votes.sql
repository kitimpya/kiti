-- Separate public sentiment from contest results. Use the national round clock.
create table kiti_private.directory_votes (
 round_id uuid not null references kiti_private.rounds(id),
 voter text not null,
 leader integer not null,
 choice text not null check(choice in ('in','out')),
 created_at timestamptz not null default now(),
 primary key(round_id,voter,leader)
);
alter table kiti_private.directory_votes enable row level security;
revoke all on kiti_private.directory_votes from public,anon,authenticated;
create unique index directory_one_in on kiti_private.directory_votes(round_id,voter) where choice='in';

create function public.kiti_directory_vote(p_round uuid default null,p_slug text default null,p_choice text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid; deadline timestamptz; vh text; lid integer;
begin
 if not coalesce(kiti_private.setting('public_voting_enabled')::boolean,false) then raise exception 'Voting is paused.'; end if;
 if kiti_private.request_net()->>'country' is distinct from 'KE' then raise exception 'Voting is available in Kenya only.'; end if;
 select r.id,r.closes_at into rid,deadline from kiti_private.rounds r join kiti_private.contests c on c.id=r.contest_id
 where c.seat='president' and c.status='active' and r.status='open' and now()>=r.opens_at and now()<r.closes_at order by r.opens_at desc,r.id limit 1;
 if rid is null then raise exception 'Voting is closed.'; end if;
 vh:=kiti_private.voter_hash(rid);
 if vh is null then raise exception 'Could not verify connection.'; end if;
 if p_round is not null or p_slug is not null or p_choice is not null then
  if rid is distinct from p_round or p_choice is null or p_choice not in ('in','out') then raise exception 'Refresh to check this round.'; end if;
  select source_row into lid from kiti_private.leader_directory where slug=p_slug and is_public;
  if lid is null then raise exception 'Leader unavailable.'; end if;
  insert into kiti_private.directory_votes(round_id,voter,leader,choice) values(rid,vh,lid,p_choice);
 end if;
 return jsonb_build_object('round',rid,'closes',deadline,'used',exists(select from kiti_private.directory_votes where round_id=rid and voter=vh and choice='in'),
 'votes',(select jsonb_object_agg(l.slug,v.choice) from kiti_private.directory_votes v join kiti_private.leader_directory l on l.source_row=v.leader where v.round_id=rid and v.voter=vh and l.is_public));
exception when unique_violation then raise exception 'Already voted for this leader or used your Vote In.';
end $$;
revoke all on function public.kiti_directory_vote(uuid,text,text) from public;
grant execute on function public.kiti_directory_vote(uuid,text,text) to anon,authenticated;
