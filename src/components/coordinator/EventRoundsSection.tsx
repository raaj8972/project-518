import { supabase } from '../../lib/supabase';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';

interface EventRound {
  id: string;
  event_id: string;
  round_number: number;
  name: string;
  is_active: boolean;
}

interface RegistrationRound {
  id: string;
  registration_id: string;
  round_id: string;
  status: 'pending' | 'qualified' | 'disqualified';
  prize_rank: string | null;
  feedback: string | null;
}

interface DisplayGroup {
  id: string;
  team_name: string;
  members: any[];
  isTeam: boolean;
}

const PRIZE_RANKS = ['1st', '2nd', '3rd', 'Special Mention'] as const;
const PRIZE_COLORS: Record<string, string> = {
  '1st': '#fbbf24',
  '2nd': '#c4c4cc',
  '3rd': '#d28b55',
  'Special Mention': '#d9c4a8',
};

interface Props {
  session: { eventId: number | string; eventTitle: string } | null;
  approvedRegs: any[];
  registrationOpen: boolean | null;
  push: (toast: { message: string; type: 'success' | 'error' | 'info' }) => void;
}

export const EventRoundsSection: React.FC<Props> = ({ session, approvedRegs, registrationOpen, push }) => {
  const [rounds, setRounds] = useState<EventRound[]>([]);
  const [roundStatuses, setRoundStatuses] = useState<Record<string, RegistrationRound[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [plannedRoundCount, setPlannedRoundCount] = useState('1');
  const [plannedRoundNames, setPlannedRoundNames] = useState<string[]>(['Round 1']);
  const [savingRoundPlan, setSavingRoundPlan] = useState(false);
  const [selectedRound, setSelectedRound] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedbackEditing, setFeedbackEditing] = useState<Record<string, string>>({});
  const [participantFilter, setParticipantFilter] = useState<'all' | 'pending' | 'qualified' | 'disqualified'>('all');
  const [participantSearch, setParticipantSearch] = useState('');
  const apiUrl = import.meta.env.VITE_SUPABASE_URL;
  const eventId = session?.eventId ? String(session.eventId) : null;
  const resultsLocked = registrationOpen !== false;

  const authenticatedFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const { data: { session: authSession } } = await supabase.auth.getSession();
    if (!authSession) throw new Error('Your session expired. Please sign in again.');
    const headers = new Headers(init.headers);
    headers.set('apikey', import.meta.env.VITE_SUPABASE_ANON_KEY);
    headers.set('Authorization', `Bearer ${authSession.access_token}`);
    return fetch(url, { ...init, headers });
  }, []);

  const fetchRounds = useCallback(async () => {
    if (!eventId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const roundsResponse = await authenticatedFetch(
        `${apiUrl}/rest/v1/event_rounds?event_id=eq.${eventId}&order=round_number.asc`,
      );
      if (!roundsResponse.ok) throw new Error(await roundsResponse.text());
      const roundsData = await roundsResponse.json() as EventRound[];
      setRounds(roundsData);
      const lastPlannedRound = roundsData.reduce((max, round) => Math.max(max, round.round_number), 0);
      const planLength = Math.max(1, lastPlannedRound);
      setPlannedRoundCount(String(planLength));
      setPlannedRoundNames(Array.from({ length: planLength }, (_, index) =>
        roundsData.find(round => round.round_number === index + 1)?.name || `Round ${index + 1}`,
      ));
      setSelectedRound(current => roundsData.some(round => round.id === current)
        ? current
        : roundsData[roundsData.length - 1]?.id || null);

      if (roundsData.length === 0) {
        setRoundStatuses({});
        return;
      }
      const roundIds = roundsData.map(round => round.id).join(',');
      const statusResponse = await authenticatedFetch(
        `${apiUrl}/rest/v1/registration_rounds?round_id=in.(${roundIds})`,
      );
      if (!statusResponse.ok) throw new Error(await statusResponse.text());
      const statusData = await statusResponse.json() as RegistrationRound[];
      const grouped: Record<string, RegistrationRound[]> = {};
      statusData.forEach(status => {
        (grouped[status.round_id] ||= []).push(status);
      });
      setRoundStatuses(grouped);
    } catch (error) {
      console.error('[EventRounds] fetch error:', error);
      setLoadError('Rounds could not be loaded. Check your session and retry.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, authenticatedFetch, eventId]);

  useEffect(() => {
    void fetchRounds();
  }, [fetchRounds]);

  const saveRoundPlan = async (event: React.FormEvent) => {
    event.preventDefault();
    const targetCount = Number(plannedRoundCount);
    if (!eventId || savingRoundPlan) return;
    if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > 30) {
      push({ message: 'Choose between 1 and 30 rounds.', type: 'error' });
      return;
    }
    const currentCount = rounds.reduce((max, round) => Math.max(max, round.round_number), 0);
    if (targetCount < currentCount) {
      push({ message: `The plan already has ${currentCount} rounds. Delete extra rounds before reducing the count.`, type: 'info' });
      return;
    }
    const roundNames = plannedRoundNames.slice(0, targetCount).map(name => name.trim());
    if (roundNames.length !== targetCount || roundNames.some(name => !name || name.length > 60)) {
      push({ message: 'Add a name for every round (up to 60 characters each).', type: 'error' });
      return;
    }
    setSavingRoundPlan(true);
    try {
      const { data, error } = await supabase.rpc('save_event_round_plan', {
        p_event_id: eventId,
        p_round_count: targetCount,
        p_round_names: roundNames,
      });
      if (error) throw error;
      await fetchRounds();
      push({ message: `Round plan saved with ${Number(data) || targetCount} rounds.`, type: 'success' });
    } catch (error: any) {
      push({ message: error.message || 'Could not save this round plan.', type: 'error' });
    } finally {
      setSavingRoundPlan(false);
    }
  };

  const deleteRound = async (round: EventRound) => {
    if (!window.confirm(`Delete “${round.name}” and its saved results?`)) return;
    try {
      const response = await authenticatedFetch(`${apiUrl}/rest/v1/event_rounds?id=eq.${round.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(await response.text());
      await fetchRounds();
      push({ message: `${round.name} deleted.`, type: 'info' });
    } catch (error: any) {
      push({ message: error.message || 'Could not delete this round.', type: 'error' });
    }
  };

  const displayGroups = useMemo<DisplayGroup[]>(() => {
    const teams: Record<string, DisplayGroup> = {};
    const individuals: DisplayGroup[] = [];
    (approvedRegs || []).forEach(registration => {
      const registrationId = registration.reg_id || registration.id;
      if (registration.team_name) {
        const key = registration.team_name.toLowerCase().trim();
        if (!teams[key]) teams[key] = {
          id: registrationId,
          team_name: registration.team_name,
          members: [],
          isTeam: true,
        };
        teams[key].members.push(registration);
      } else {
        individuals.push({ id: registrationId, team_name: '', members: [registration], isTeam: false });
      }
    });
    return [...Object.values(teams), ...individuals];
  }, [approvedRegs]);

  const getRegStatus = (registrationId: string, roundId: string) =>
    roundStatuses[roundId]?.find(status => status.registration_id === registrationId);

  const selectedRoundData = rounds.find(round => round.id === selectedRound) || null;
  const visibleOutcome = (group: DisplayGroup, roundId: string) => {
    const saved = getRegStatus(group.id, roundId);
    return resultsLocked ? { status: 'pending' as const, saved } : { status: saved?.status || 'pending' as const, saved };
  };

  const resultCounts = useMemo(() => {
    if (!selectedRound || resultsLocked) return { qualified: 0, eliminated: 0, registered: displayGroups.reduce((total, group) => total + group.members.length, 0) };
    return displayGroups.reduce((counts, group) => {
      const status = getRegStatus(group.id, selectedRound)?.status;
      if (status === 'qualified') counts.qualified += group.members.length;
      else if (status === 'disqualified') counts.eliminated += group.members.length;
      else counts.registered += group.members.length;
      return counts;
    }, { qualified: 0, eliminated: 0, registered: 0 });
  }, [displayGroups, roundStatuses, resultsLocked, selectedRound]);

  const filteredGroups = useMemo(() => displayGroups.filter(group => {
    const query = participantSearch.trim().toLowerCase();
    const matchesSearch = !query || group.team_name.toLowerCase().includes(query) || group.members.some(member => String(member.full_name || '').toLowerCase().includes(query));
    if (!matchesSearch) return false;
    if (participantFilter === 'all') return true;
    const status = resultsLocked ? 'pending' : getRegStatus(group.id, selectedRound || '')?.status || 'pending';
    return status === participantFilter;
  }), [displayGroups, participantFilter, participantSearch, resultsLocked, roundStatuses, selectedRound]);

  const upsertStatus = async (
    group: DisplayGroup,
    roundId: string,
    status: 'qualified' | 'disqualified' | 'pending',
    prizeRank?: string | null,
    feedback?: string,
  ) => {
    if (resultsLocked) {
      push({ message: 'Round results unlock after registration closes.', type: 'info' });
      return;
    }
    if (updatingId) return;
    setUpdatingId(group.id);
    try {
      const firstMember = group.members[0];
      const teamId = firstMember?.team_id;
      const targetIds = group.isTeam
        ? approvedRegs.filter(registration => {
          if (teamId && registration.team_id === teamId) return true;
          return registration.team_name?.toLowerCase().trim() === group.team_name.toLowerCase().trim();
        }).map(registration => registration.reg_id || registration.id)
        : [group.id];
      const targetRegIds = [...new Set([...targetIds, group.id])];
      await Promise.all(targetRegIds.map(async registrationId => {
        const payload: Record<string, unknown> = {
          registration_id: registrationId,
          round_id: roundId,
          status,
          updated_at: new Date().toISOString(),
        };
        if (prizeRank !== undefined) payload.prize_rank = prizeRank || null;
        if (feedback !== undefined) payload.feedback = feedback || null;
        const response = await authenticatedFetch(`${apiUrl}/rest/v1/registration_rounds?on_conflict=registration_id,round_id`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error(await response.text());
      }));
      await fetchRounds();
    } catch (error: any) {
      push({ message: error.message || 'Could not save this result.', type: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5" aria-label="Loading event rounds" aria-busy="true">
        <div className="h-40 animate-pulse rounded-3xl border border-white/10 bg-black/30" />
        <div className="h-24 animate-pulse rounded-3xl border border-white/10 bg-black/30" />
        <div className="h-56 animate-pulse rounded-3xl border border-white/10 bg-black/30" />
      </div>
    );
  }

  const panelClass = 'rounded-3xl border border-[#5b493a]/70 bg-[#0c0b10]/80 shadow-[0_16px_48px_rgba(0,0,0,0.22)] backdrop-blur-xl';
  const stateLabel = registrationOpen === null ? 'Checking registration' : registrationOpen ? 'Registration open' : 'Registration closed';
  const roundCount = rounds.reduce((max, round) => Math.max(max, round.round_number), 0);
  const targetRoundCount = Number(plannedRoundCount);
  const validRoundNames = Number.isInteger(targetRoundCount) && targetRoundCount >= 1 && targetRoundCount <= 30
    && plannedRoundNames.length >= targetRoundCount
    && plannedRoundNames.slice(0, targetRoundCount).every(name => name.trim().length > 0 && name.trim().length <= 60);
  const roundPlanNeedsSave = Number(plannedRoundCount) !== roundCount
    || rounds.length < Number(plannedRoundCount)
    || rounds.some(round => round.name !== plannedRoundNames[round.round_number - 1]?.trim());

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#f5f1ed]">Event rounds</h2>
          <p className="mt-1 text-sm text-[#a7a3ab]">Plan the stages and track every approved participant.</p>
        </div>
        <span className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium ${registrationOpen === false ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200' : 'border-[#c7a16f]/30 bg-[#c7a16f]/10 text-[#e5c7a4]'}`}>
          <span className={`h-2 w-2 rounded-full ${registrationOpen === false ? 'bg-emerald-300' : 'bg-[#d9b48b]'}`} />
          {stateLabel}
        </span>
      </header>

      <section className={`rounded-2xl border px-4 py-4 sm:px-5 ${registrationOpen === false ? 'border-emerald-400/25 bg-[#101b17]/75' : 'border-[#c7a16f]/30 bg-[#191511]/75'}`} role="status" aria-live="polite">
        <div className="flex items-start gap-3">
          <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${registrationOpen === false ? 'bg-emerald-300/10 text-emerald-200' : 'bg-[#d2ae86]/10 text-[#e3c39d]'}`}>
            {registrationOpen === false ? <CheckCircle2 className="h-5 w-5" /> : <LockKeyhole className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className={`text-sm font-semibold ${registrationOpen === false ? 'text-emerald-100' : 'text-[#f4eee8]'}`}>
              {registrationOpen === false ? 'Registration is closed. You can record round results.' : 'Close registration before recording results.'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#aaa5ac]">
              {registrationOpen === false
                ? 'Qualify or eliminate participants for the selected round. XP and awards recalculate from saved results.'
                : 'You can set the total rounds now. Result controls unlock only after registration closes.'}
            </p>
          </div>
        </div>
      </section>

      {loadError && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rose-400/25 bg-rose-400/[0.07] p-4 text-sm text-rose-100 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span>{loadError}</span>
          <button onClick={() => void fetchRounds()} className="w-fit rounded-xl border border-rose-300/20 px-3 py-2 text-xs font-semibold hover:bg-rose-300/10">Retry</button>
        </div>
      )}

      <section className={`${panelClass} p-4 sm:p-5`}>
        <form onSubmit={event => void saveRoundPlan(event)} className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#aa9278]">Round plan</p>
              <label htmlFor="planned-round-count" className="mt-1 block text-base font-semibold text-[#f2ede7]">How many rounds will this event have?</label>
              <p className="mt-1 text-xs text-[#9e9aa2]">Set each round name; students will see the plan in Active Events.</p>
            </div>
            <div className="flex gap-2">
              <input
                id="planned-round-count"
                type="number"
                min={Math.max(1, roundCount)}
                max={30}
                inputMode="numeric"
                value={plannedRoundCount}
                onChange={event => {
                  const nextCount = event.target.value;
                  setPlannedRoundCount(nextCount);
                  const parsedCount = Number(nextCount);
                  if (Number.isInteger(parsedCount) && parsedCount >= 1 && parsedCount <= 30) {
                    setPlannedRoundNames(previous => Array.from({ length: parsedCount }, (_, index) => previous[index] || `Round ${index + 1}`));
                  }
                }}
                className="min-h-11 w-24 rounded-xl border border-[#5b493a]/70 bg-[#07070a]/80 px-3 text-center text-sm text-[#f3eee8] focus:border-[#c8a27b]/60 focus:outline-none focus:ring-2 focus:ring-[#c8a27b]/15"
                aria-label="Total number of rounds"
              />
              <button
                type="submit"
                disabled={savingRoundPlan || !roundPlanNeedsSave || !validRoundNames}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d0af8e]/35 bg-[#c4a17f]/10 px-4 text-sm font-semibold text-[#ead0b1] transition hover:bg-[#c4a17f]/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {savingRoundPlan ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Save plan
              </button>
            </div>
          </div>
          {Number.isInteger(targetRoundCount) && targetRoundCount >= 1 && targetRoundCount <= 30 && (
            <div className="border-t border-white/[0.07] pt-4">
              <p className="mb-3 text-xs font-medium text-[#b7a99b]">Round names</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {plannedRoundNames.slice(0, targetRoundCount).map((name, index) => (
                  <label key={index} className="flex min-w-0 items-center gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2">
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#927e69]">R{index + 1}</span>
                    <input
                      value={name}
                      maxLength={60}
                      onChange={event => setPlannedRoundNames(previous => previous.map((roundName, roundIndex) => roundIndex === index ? event.target.value : roundName))}
                      aria-label={`Name for round ${index + 1}`}
                      placeholder={`Round ${index + 1}, e.g. Prelims`}
                      className="min-w-0 flex-1 bg-transparent py-1 text-sm text-[#eee9e4] placeholder:text-[#716d75] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </form>
      </section>

      {rounds.length === 0 ? (
        <section className={`${panelClass} border-dashed p-8 text-center sm:p-12`}>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#c4a17f]/10 text-[#c7a98a]"><Trophy className="h-7 w-7" /></div>
          <h3 className="mt-4 text-lg font-semibold text-[#f1ece7]">Your round plan is empty</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#9e9aa2]">Set the number of rounds and name each stage above.</p>
        </section>
      ) : (
        <section className={`${panelClass} overflow-hidden`}>
          <div className="border-b border-white/[0.07] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-lg font-semibold text-[#f2ede7]">Participants & results</h3>
                <p className="mt-1 text-xs text-[#9e9aa2]">{approvedRegs.length} approved participants · {roundCount} rounds planned</p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 xl:flex-1" role="group" aria-label="Filter participants by result">
                {[
                  { id: 'all', label: 'All participants', count: approvedRegs.length },
                  { id: 'pending', label: resultsLocked ? 'Registered' : 'Awaiting', count: resultCounts.registered },
                  { id: 'qualified', label: 'Qualified', count: resultCounts.qualified },
                  { id: 'disqualified', label: 'Eliminated', count: resultCounts.eliminated },
                ].map(filter => {
                  const selected = participantFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setParticipantFilter(filter.id as typeof participantFilter)}
                      className={`flex min-w-0 min-h-10 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[11px] font-medium transition ${selected ? 'border-[#c9a783]/40 bg-[#c9a783]/10 text-[#eed0ad]' : 'border-white/[0.08] bg-white/[0.02] text-[#aaa5ad] hover:border-white/15 hover:text-[#eee6df]'}`}
                    >
                      <span className="truncate">{filter.label}</span>
                      <span className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] ${selected ? 'bg-[#c9a783]/15 text-[#efd4b5]' : 'bg-white/[0.06] text-[#aaa5ad]'}`}>{filter.count}</span>
                    </button>
                  );
                })}
              </div>
              <label className="flex min-h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-black/20 px-3 text-[#89848d] xl:w-64 xl:shrink-0">
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <input
                  value={participantSearch}
                  onChange={event => setParticipantSearch(event.target.value)}
                  placeholder="Search students or teams"
                  aria-label="Search students or teams"
                  className="min-w-0 flex-1 bg-transparent py-2 text-xs text-[#eee9e4] placeholder:text-[#716d75] focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose a round">
              {rounds.map(round => {
                const isSelected = selectedRound === round.id;
                return (
                  <div key={round.id} className={`flex shrink-0 items-center rounded-2xl border ${isSelected ? 'border-[#c9a783]/45 bg-[#c9a783]/10' : 'border-white/[0.07] bg-white/[0.025]'}`}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedRound(round.id)}
                      className={`rounded-l-2xl px-4 py-3 text-left transition ${isSelected ? 'text-[#f0d1ad]' : 'text-[#aaa5ad] hover:text-[#eee6df]'}`}
                    >
                      <span className="block text-[10px] uppercase tracking-[0.14em] opacity-70">Round {round.round_number}</span>
                      <span className="mt-0.5 block max-w-36 truncate text-sm font-semibold">{round.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${round.name}`}
                      title={`Delete ${round.name}`}
                      onClick={() => void deleteRound(round)}
                      className="mr-1 flex h-9 w-9 items-center justify-center rounded-xl text-[#77727b] transition hover:bg-rose-400/10 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {selectedRoundData && (
            <div className="p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#aa9278]">Round {selectedRoundData.round_number}</p>
                  <h4 className="mt-1 text-base font-semibold text-[#f3eee9]">{selectedRoundData.name}</h4>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium ${resultsLocked ? 'border-[#c7a16f]/25 bg-[#c7a16f]/[0.07] text-[#dfc09f]' : 'border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-200'}`}>
                  {resultsLocked ? <LockKeyhole className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  {resultsLocked ? 'Results locked' : 'Entry open'}
                </span>
              </div>

              {filteredGroups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-5 py-10 text-center">
                  <Users className="mx-auto h-7 w-7 text-[#77727b]" />
                  <p className="mt-3 text-sm font-medium text-[#d5cfc9]">{displayGroups.length ? 'No participants match this filter' : 'No approved participants yet'}</p>
                  <p className="mt-1 text-xs text-[#918c95]">{displayGroups.length ? 'Try another result filter or search.' : 'Approved entries will appear here.'}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredGroups.map(group => {
                    const { status: currentStatus, saved } = visibleOutcome(group, selectedRoundData.id);
                    const isUpdating = updatingId === group.id;
                    const statusStyle = currentStatus === 'qualified'
                      ? 'border-emerald-300/25 bg-emerald-300/[0.06]'
                      : currentStatus === 'disqualified'
                        ? 'border-rose-300/25 bg-rose-300/[0.05]'
                        : 'border-white/[0.08] bg-[#111015]/70';
                    return (
                      <article key={group.id} className={`rounded-2xl border p-4 sm:p-5 ${statusStyle}`}>
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1">
                            {group.isTeam && (
                              <div className="mb-3 flex flex-wrap items-center gap-2">
                                <span className="rounded-lg border border-[#c7a16f]/25 bg-[#c7a16f]/[0.08] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#e4c5a4]">{group.team_name}</span>
                                <span className="text-[11px] text-[#96919a]">{group.members.length} {group.members.length === 1 ? 'member' : 'members'}</span>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-2">
                              {group.members.map(member => (
                                <div key={member.reg_id || member.id} className="rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2">
                                  <p className="text-sm font-medium text-[#eee9e4]">{member.full_name || 'Participant'}</p>
                                  {!group.isTeam && <p className="mt-0.5 text-[11px] text-[#96919a]">{member.batch || member.college || 'Individual entry'}</p>}
                                </div>
                              ))}
                            </div>
                            {!resultsLocked && currentStatus === 'qualified' && (
                              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-4">
                                <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#96919a]">Award</span>
                                {PRIZE_RANKS.map(rank => {
                                  const selected = saved?.prize_rank === rank;
                                  return (
                                    <button
                                      key={rank}
                                      type="button"
                                      onClick={() => void upsertStatus(group, selectedRoundData.id, 'qualified', selected ? null : rank)}
                                      className="rounded-xl border px-3 py-2 text-xs font-medium transition hover:bg-white/[0.04]"
                                      style={{ color: selected ? PRIZE_COLORS[rank] : '#aaa5ad', borderColor: selected ? `${PRIZE_COLORS[rank]}66` : 'rgba(255,255,255,0.09)', background: selected ? `${PRIZE_COLORS[rank]}14` : 'transparent' }}
                                    >
                                      {rank === '1st' ? '🥇 ' : rank === '2nd' ? '🥈 ' : rank === '3rd' ? '🥉 ' : '⭐ '}{rank}
                                    </button>
                                  );
                                })}
                                <input
                                  type="text"
                                  maxLength={240}
                                  aria-label={`Judges' note for ${group.isTeam ? group.team_name : group.members[0]?.full_name || 'participant'}`}
                                  placeholder="Optional judges’ note"
                                  value={feedbackEditing[group.id] ?? saved?.feedback ?? ''}
                                  onChange={event => setFeedbackEditing(previous => ({ ...previous, [group.id]: event.target.value }))}
                                  onBlur={() => {
                                    const note = feedbackEditing[group.id];
                                    if (note !== undefined && note !== (saved?.feedback || '')) {
                                      void upsertStatus(group, selectedRoundData.id, 'qualified', saved?.prize_rank || null, note);
                                    }
                                  }}
                                  className="min-w-40 flex-1 rounded-xl border border-white/[0.09] bg-black/25 px-3 py-2 text-xs text-[#eee9e4] placeholder:text-[#77727b] focus:border-[#c7a16f]/50 focus:outline-none"
                                />
                              </div>
                            )}
                            {resultsLocked && saved && saved.status !== 'pending' && (
                              <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#d4b28e]">
                                <LockKeyhole className="h-3.5 w-3.5" /> Saved result hidden until registration closes.
                              </p>
                            )}
                          </div>

                          <div className="w-full shrink-0 sm:w-auto sm:min-w-64">
                            {resultsLocked ? (
                              <div className="grid grid-cols-2 gap-2">
                                <button disabled className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 text-xs font-medium text-[#77727b] disabled:cursor-not-allowed">
                                  <LockKeyhole className="h-3.5 w-3.5" /> Qualify
                                </button>
                                <button disabled className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 text-xs font-medium text-[#77727b] disabled:cursor-not-allowed">
                                  <LockKeyhole className="h-3.5 w-3.5" /> Eliminate
                                </button>
                              </div>
                            ) : isUpdating ? (
                              <div className="flex min-h-11 items-center justify-center rounded-xl border border-white/[0.08] text-[#c7a16f]" role="status" aria-label="Saving result"><RefreshCw className="h-4 w-4 animate-spin" /></div>
                            ) : (
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => void upsertStatus(group, selectedRoundData.id, currentStatus === 'qualified' ? 'pending' : 'qualified')}
                                  aria-pressed={currentStatus === 'qualified'}
                                  className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition ${currentStatus === 'qualified' ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' : 'border-white/[0.08] text-[#b8b2ba] hover:border-emerald-300/25 hover:bg-emerald-300/[0.06] hover:text-emerald-200'}`}
                                >
                                  <CheckCircle2 className="h-4 w-4" />{currentStatus === 'qualified' ? 'Qualified' : 'Qualify'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void upsertStatus(group, selectedRoundData.id, currentStatus === 'disqualified' ? 'pending' : 'disqualified')}
                                  aria-pressed={currentStatus === 'disqualified'}
                                  className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition ${currentStatus === 'disqualified' ? 'border-rose-300/30 bg-rose-300/10 text-rose-200' : 'border-white/[0.08] text-[#b8b2ba] hover:border-rose-300/25 hover:bg-rose-300/[0.06] hover:text-rose-200'}`}
                                >
                                  <XCircle className="h-4 w-4" />{currentStatus === 'disqualified' ? 'Eliminated' : 'Eliminate'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default EventRoundsSection;
