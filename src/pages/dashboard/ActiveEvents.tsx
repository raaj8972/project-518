import { getStudentScoreboard } from '../../services/studentRewards';
import EventWhatsAppGroup from '../../components/shared/EventWhatsAppGroup';
import { subscribeRankingData } from '../../services/rankingData';
import type { TopStarProfile } from '../../hooks/useTopStars';
import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOutletContext, useNavigate } from 'react-router-dom';
import {
  Calendar, ChevronDown, ChevronUp, Trophy, Users, CheckCircle, XCircle,
  Clock, ArrowRight, Star, Medal, Award, User, AlertCircle, IndianRupee, X, Loader2
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { PaymentStep } from '../../components/PaymentStep';
import { useStudentAuth } from '../../context/StudentAuthContext';
import { BRAND_NAME } from '../../constants/brand';
import ProfileModal from '../../components/dashboard/ProfileModal';
import { toast } from 'react-hot-toast';

interface DashboardContextType {
  registrations: any[];
  dataLoading: boolean;
  fetchUserRegistrations?: () => Promise<void>;
}

interface EventRound {
  id: string;
  event_id: string;
  round_number: number;
  name: string;
  is_active: boolean;
  created_at: string;
}

interface RegistrationRound {
  id: string | null;
  registration_id: string;
  round_id: string;
  status: 'pending' | 'qualified' | 'disqualified';
  prize_rank: '1st' | '2nd' | '3rd' | 'Special Mention' | null;
  feedback: string | null;
  round_number?: number;
  round_name?: string;
}

interface CoParticipant {
  id: string;
  full_name: string;
  batch: string | null;
  avatar_url: string | null;
  aura_color: string | null;
  user_id: string | null;
  registration_id: string;
  team_name: string | null;
  latest_status: 'pending' | 'qualified' | 'disqualified';
  latest_round_number: number | null;
  round_statuses: RegistrationRound[];
}

interface RosterSummary {
  registration_closed: boolean;
  total_rounds: number;
  total_count: number;
  counts: { registered: number; qualified: number; eliminated: number };
  page_size: number;
  loaded_count: number;
}

interface RosterPayload extends RosterSummary {
  rounds: EventRound[];
  my_statuses: RegistrationRound[];
  participants: CoParticipant[];
}

const RANK_COLORS: Record<string, { bg: string; text: string; icon: React.ElementType; label: string }> = {
  '1st':             { bg: 'rgba(251,191,36,0.15)',  text: '#fbbf24', icon: Trophy,  label: '🥇 1st Place' },
  '2nd':             { bg: 'rgba(156,163,175,0.15)', text: '#9ca3af', icon: Medal,   label: '🥈 2nd Place' },
  '3rd':             { bg: 'rgba(180,83,9,0.15)',    text: '#b45309', icon: Award,   label: '🥉 3rd Place' },
  'Special Mention': { bg: 'rgba(99,102,241,0.15)',  text: '#818cf8', icon: Star,    label: '⭐ Special Mention' },
};

const STATUS_STYLE: Record<string, { bg: string; text: string; label: string; icon: React.ElementType }> = {
  pending:      { bg: 'rgba(255,255,255,0.06)', text: '#9ca3af', label: 'Awaiting Result', icon: Clock },
  qualified:    { bg: 'rgba(34,197,94,0.12)',   text: '#4ade80', label: 'Qualified ✓',     icon: CheckCircle },
  disqualified: { bg: 'rgba(239,68,68,0.12)',   text: '#f87171', label: 'Eliminated',       icon: XCircle },
};

const ActiveEvents: React.FC = () => {
  const { registrations, dataLoading, fetchUserRegistrations } = useOutletContext<DashboardContextType>();
  const { user } = useStudentAuth();
  const navigate = useNavigate();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rounds, setRounds] = useState<Record<string, EventRound[]>>({});
  const [myRoundStatus, setMyRoundStatus] = useState<Record<string, RegistrationRound[]>>({});
  const [coParticipants, setCoParticipants] = useState<Record<string, CoParticipant[]>>({});
  const [rosterSummaries, setRosterSummaries] = useState<Record<string, RosterSummary>>({});
  const [loadingMoreRoster, setLoadingMoreRoster] = useState<string | null>(null);
  const [plannedRoundCounts, setPlannedRoundCounts] = useState<Record<string, number>>({});
  const [plannedRoundsByEvent, setPlannedRoundsByEvent] = useState<Record<string, EventRound[]>>({});
  const [loadingExpand, setLoadingExpand] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<any | null>(null);
  const [payments, setPayments] = useState<Record<string, any>>({});
  const [paymentTarget, setPaymentTarget] = useState<any | null>(null);
  const [fetchingPaymentDetails, setFetchingPaymentDetails] = useState<string | null>(null);
  const [globalRanks, setGlobalRanks] = useState<Record<string, TopStarProfile & { likes: number; score: number }>>({});

  // Fetch global ranks list
  useEffect(() => {
    const fetchRanks = async () => {
      try {
        const { students } = await getStudentScoreboard();
        const ranksMap: Record<string, TopStarProfile & { likes: number; score: number }> = {};
        students.forEach(student => { ranksMap[student.id] = { ...student, likes: student.likes_count, score: student.hype_score }; });
        setGlobalRanks(ranksMap);

      } catch (err) {
        console.error('Error fetching global ranks:', err);
      }
    };
    void fetchRanks();
    return subscribeRankingData(() => { void fetchRanks(); });
  }, []);

  const handlePayNow = async (reg: any) => {
    setFetchingPaymentDetails(reg.id);
    try {
      const { data: eventData, error } = await supabase
        .from('events')
        .select('id, title, payment_enabled, payment_amount, coordinator_upi_id, coordinator_upi_name')
        .eq('id', reg.event_id)
        .single();
      
      if (!error && eventData) {
        reg.event = {
          ...reg.event,
          ...eventData
        };
      }
    } catch (err) {
      console.error('Failed to fetch latest event payment details:', err);
    } finally {
      setFetchingPaymentDetails(null);
      setPaymentTarget(reg);
    }
  };

  // Fetch payment submissions for student registrations
  useEffect(() => {
    if (!user) return;
    const fetchPayments = async () => {
      const { data } = await supabase
        .from('payment_submissions')
        .select('*')
        .eq('user_id', user.id);
      if (data) {
        const map: Record<string, any> = {};
        data.forEach(p => {
          map[p.registration_id] = p;
        });
        setPayments(map);
      }
    };
    fetchPayments();
  }, [user, registrations]);

  const handleCancelRegistration = async (regId: string) => {
    const confirmCancel = window.confirm("Are you sure you want to cancel this registration?");
    if (!confirmCancel) return;

    try {
      const { error } = await supabase.rpc('cancel_registration', { p_reg_id: regId });
      if (error) {
        toast.error(`Failed to cancel: ${error.message}`);
      } else {
        toast.success("Registration cancelled successfully!");
        if (fetchUserRegistrations) await fetchUserRegistrations();
      }
    } catch (e: any) {
      toast.error(e.message || "An error occurred");
    }
  };

  // Only show approved registrations as "active"
  const approvedRegs = registrations.filter(r => r.status === 'approved' && r.is_active === true);
  const rejectedRegs = registrations.filter(r => r.status === 'rejected');
  const approvedEventIdsKey = [...new Set(approvedRegs.map(reg => String(reg.event_id || reg.event?.id || '')).filter(Boolean))].join(',');

  useEffect(() => {
    const eventIds = approvedEventIdsKey.split(',').filter(Boolean);
    if (!eventIds.length) {
      setPlannedRoundCounts({});
      setPlannedRoundsByEvent({});
      return;
    }
    let active = true;
    void supabase.from('event_rounds').select('id,event_id,round_number,name,is_active,created_at').in('event_id', eventIds).then(({ data, error }) => {
      if (!active || error) return;
      const counts: Record<string, number> = {};
      const eventPlans: Record<string, EventRound[]> = {};
      (data || []).forEach(round => {
        const eventKey = String(round.event_id);
        counts[eventKey] = Math.max(counts[eventKey] || 0, Number(round.round_number) || 0);
        (eventPlans[eventKey] ||= []).push(round);
      });
      Object.values(eventPlans).forEach(plan => plan.sort((left, right) => left.round_number - right.round_number));
      setPlannedRoundCounts(counts);
      setPlannedRoundsByEvent(eventPlans);
    });
    return () => { active = false; };
  }, [approvedEventIdsKey]);

  const loadEventDetails = useCallback(async (reg: any) => {
    if (!user) return;
    const eventId = reg.event_id || reg.event?.id;
    const regId = reg.id;
    if (!eventId) return;

    setLoadingExpand(regId);
    try {
      const { data, error } = await supabase.rpc('get_student_event_round_roster', {
        p_registration_id: regId,
        p_offset: 0,
        p_limit: 50,
      });
      if (error) throw error;
      const page = data as RosterPayload;
      const roster = (page.participants || []).map(participant => ({
        ...participant,
        id: participant.user_id || participant.registration_id,
      }));
      setRounds(previous => ({ ...previous, [regId]: page.rounds || [] }));
      setMyRoundStatus(previous => ({ ...previous, [regId]: page.my_statuses || [] }));
      setCoParticipants(previous => ({ ...previous, [regId]: roster.filter(participant => participant.registration_id !== regId) }));
      setRosterSummaries(previous => ({
        ...previous,
        [regId]: {
          registration_closed: page.registration_closed,
          total_rounds: page.total_rounds,
          total_count: page.total_count,
          counts: page.counts,
          page_size: page.page_size,
          loaded_count: roster.length,
        },
      }));
    } catch (err) {
      console.error('[ActiveEvents] load error:', err);
      toast.error('Could not load this event’s participant results.');
    } finally {
      setLoadingExpand(null);
    }
  }, [user]);

  const loadMoreEventRoster = async (reg: any) => {
    const regId = reg.id;
    const summary = rosterSummaries[regId];
    if (!summary || summary.loaded_count >= summary.total_count || loadingMoreRoster) return;
    setLoadingMoreRoster(regId);
    try {
      const { data, error } = await supabase.rpc('get_student_event_round_roster', {
        p_registration_id: regId,
        p_offset: summary.loaded_count,
        p_limit: summary.page_size,
      });
      if (error) throw error;
      const page = data as RosterPayload;
      const roster = (page.participants || []).map(participant => ({
        ...participant,
        id: participant.user_id || participant.registration_id,
      }));
      setCoParticipants(previous => ({
        ...previous,
        [regId]: [...(previous[regId] || []), ...roster.filter(participant => participant.registration_id !== regId)],
      }));
      setRosterSummaries(previous => ({
        ...previous,
        [regId]: { ...previous[regId], loaded_count: summary.loaded_count + roster.length },
      }));
    } catch (err) {
      console.error('[ActiveEvents] roster page error:', err);
      toast.error('Could not load more participants.');
    } finally {
      setLoadingMoreRoster(null);
    }
  };

  const toggleExpand = async (reg: any) => {
    const regId = reg.id;
    if (expandedId === regId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(regId);
    if (!rounds[regId]) {
      await loadEventDetails(reg);
    }
  };

  // Realtime: subscribe to round changes when expanded
  useEffect(() => {
    if (!expandedId) return;
    const reg = approvedRegs.find(r => r.id === expandedId);
    if (!reg) return;
    const eventId = reg.event_id || reg.event?.id;
    if (!eventId) return;

    const channel = supabase.channel(`event-rounds-${expandedId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'registration_rounds', filter: `registration_id=eq.${expandedId}` }, () => {
        loadEventDetails(reg);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_rounds', filter: `event_id=eq.${String(eventId)}` }, () => {
        loadEventDetails(reg);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [expandedId, approvedRegs, loadEventDetails]);

  const getRoundStatus = (regId: string, roundId: string): RegistrationRound | undefined => {
    return myRoundStatus[regId]?.find(s => s.round_id === roundId);
  };

  const getMyWinner = (regId: string): RegistrationRound | undefined => {
    return myRoundStatus[regId]?.find(s => s.prize_rank != null);
  };

  if (dataLoading) {
    return (
      <div className="space-y-4">
        {[0, 1, 2].map(i => (
          <div key={i} className="neu-card rounded-2xl h-40 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <motion.div
      key="active-events"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="neu-card p-6 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black text-gray-600 uppercase tracking-widest mb-1">My Registrations</p>
          <h1 className="text-2xl font-black text-white tracking-tight">Active Events</h1>
          <p className="text-gray-500 text-sm mt-1">
            {approvedRegs.length} confirmed event{approvedRegs.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => navigate('/events')}
          className="neu-nav-item px-5 py-2.5 flex items-center gap-2 text-indigo-400 hover:text-indigo-300 transition-colors w-fit"
        >
          <span className="text-xs font-black uppercase tracking-widest">Discover Events</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Registered events that are NOT yet active */}
      {registrations.filter(r => r.status !== 'rejected' && !r.is_active).length > 0 && (
        <div className="space-y-3">
          <h4 className="text-[10px] font-black uppercase tracking-widest text-amber-500">Pending Activations</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {registrations.filter(r => r.status !== 'rejected' && !r.is_active).map((reg) => {
              const isPayment = reg.status === 'payment_pending';
              const pDetails = payments[reg.id];
              const hasSubmittedPayment = Boolean(pDetails) || reg.status === 'payment_submitted' || reg.status === 'paid';
              return (
                <div key={reg.id} className={`neu-card p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                  isPayment || hasSubmittedPayment ? 'border-orange-500/30 bg-orange-500/[0.02]' : 'border-amber-500/20 bg-amber-500/[0.02]'
                }`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                      {isPayment || hasSubmittedPayment ? (
                        <>
                          <IndianRupee size={10} className="text-orange-400 animate-pulse" />
                          <span className="text-orange-400">
                            {hasSubmittedPayment ? 'Verifying Payment' : 'Payment Required'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Clock size={10} className="text-amber-400 animate-pulse" />
                          <span className="text-amber-400">Pending Approval</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-black text-white truncate mt-1">{reg.event?.title || reg.event_title}</h3>
                    {reg.is_team_registration && reg.team_name && (
                      <p className="text-[9px] text-gray-500 font-bold mt-0.5">Team: {reg.team_name}</p>
                    )}
                    <p className="text-[9px] text-amber-400/80 font-bold mt-1.5 flex items-center gap-1.5">
                      <Clock size={10} className="animate-pulse" />
                      {isPayment || hasSubmittedPayment
                        ? 'Approval will be processed within 24 hours after payment.'
                        : 'Approval will be processed within 24 hours.'}
                    </p>
                    {pDetails && (
                      <div className="mt-1 text-[9px] text-gray-400 font-mono">
                        UTR: <span className="text-white font-bold">{pDetails.utr_number}</span>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isPayment && !pDetails && (
                      <button
                        disabled={fetchingPaymentDetails === reg.id}
                        onClick={() => handlePayNow(reg)}
                        className="px-3 py-1.5 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-[10px] font-black uppercase tracking-wider text-white rounded-xl transition-all cursor-pointer font-bold flex items-center gap-1.5"
                      >
                        {fetchingPaymentDetails === reg.id ? (
                          <Loader2 size={10} className="animate-spin" />
                        ) : null}
                        <span>Pay Now</span>
                      </button>
                    )}
                    {hasSubmittedPayment ? (
                      <span className="px-3 py-1.5 border border-amber-500/25 bg-amber-500/10 text-[10px] font-black uppercase tracking-wider text-amber-300 rounded-xl">
                        No Refund / No Cancel
                      </span>
                    ) : (
                      <button
                        onClick={() => handleCancelRegistration(reg.id)}
                        className="px-3 py-1.5 border border-rose-500/25 hover:bg-rose-500/10 text-[10px] font-black uppercase tracking-wider text-rose-400 rounded-xl transition-all cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active event cards */}
      {(approvedRegs.length > 0 || rejectedRegs.length > 0) ? (
        <div className="space-y-4">
          {/* Approved & Active events */}
          {approvedRegs.map((reg, idx) => {
            const isOpen = expandedId === reg.id;
            const isLoading = loadingExpand === reg.id;
            const eventIdKey = String(reg.event_id || reg.event?.id || '');
            const eventRounds = rounds[reg.id] ?? plannedRoundsByEvent[eventIdKey] ?? [];
            const plannedRoundCount = eventRounds.reduce((max, round) => Math.max(max, round.round_number), plannedRoundCounts[eventIdKey] || 0);
            const rosterSummary = rosterSummaries[reg.id];
            const rawParticipants = coParticipants[reg.id] || [];
            const participants = [...rawParticipants];


            const winner = getMyWinner(reg.id);
            const eventTitle = reg.event?.title || reg.event_title || 'Untitled Event';
            const eventImage = reg.event?.image_url || reg.event?.image;

            const getLatestQualificationText = () => {
              const latest = (myRoundStatus[reg.id] || [])
                .filter(status => status.status === 'qualified' || status.status === 'disqualified')
                .map(status => ({ status, round: eventRounds.find(round => round.id === status.round_id) }))
                .filter(item => item.round)
                .sort((left, right) => (left.round?.round_number || 0) - (right.round?.round_number || 0))
                .pop();
              if (!latest?.round) return null;
              if (latest.status.status === 'disqualified') {
                return { text: `Eliminated · Round ${latest.round.round_number}`, color: 'text-red-300 bg-red-500/10 border-red-500/20' };
              }
              return { text: `Qualified · Round ${latest.round.round_number}`, color: 'text-green-300 bg-green-500/10 border-green-500/20' };
            };
            const latestQual = getLatestQualificationText();

            return (
              <motion.div
                key={reg.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.06 }}
              >
                <div className="neu-card rounded-2xl overflow-hidden border border-white/[0.04] bg-white/[0.01]">
                  {/* Winner celebration banner */}
                  {winner && winner.prize_rank && (
                    <div
                      className="px-4 py-2 sm:px-6 sm:py-3 flex items-center gap-3 text-xs sm:text-sm font-black"
                      style={{ background: RANK_COLORS[winner.prize_rank]?.bg, color: RANK_COLORS[winner.prize_rank]?.text }}
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      You won {RANK_COLORS[winner.prize_rank]?.label} in {eventTitle}!
                      {winner.feedback && <span className="font-normal text-[10px] opacity-70 ml-2 hidden sm:inline">"{winner.feedback}"</span>}
                    </div>
                  )}

                  {/* Card Main Row (Compact Horizontal Flex) */}
                  <div className="p-3 sm:p-5 flex items-center gap-3 sm:gap-5">
                    {/* Left: Thumbnail Image */}
                    {eventImage && (
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-[#0e1117]">
                        <img src={eventImage} alt={eventTitle} className="w-full h-full object-cover" />
                      </div>
                    )}

                    {/* Middle: Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-lg font-black text-white tracking-tight leading-tight truncate">{eventTitle}</h3>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black text-green-400 bg-green-500/10 border border-green-500/20 uppercase tracking-widest shrink-0">
                          <CheckCircle className="w-3 h-3" /> Approved
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {reg.event?.category && (
                          <span className="text-indigo-400 font-black uppercase tracking-widest text-[9px] sm:text-[10px]">
                            {typeof reg.event.category === 'object' ? reg.event.category.name : reg.event.category}
                          </span>
                        )}
                        {reg.team_name && (
                          <span className="text-gray-500 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest">
                            Team: <span className="text-gray-400">{reg.team_name}</span>
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-violet-400/15 bg-violet-400/[0.05] px-2 py-1 text-[9px] font-bold text-violet-300">
                          {plannedRoundCount > 0 ? `${plannedRoundCount} round${plannedRoundCount !== 1 ? 's' : ''}` : 'Rounds not planned yet'}
                        </span>
                        {eventRounds.slice(0, 3).map(round => (
                          <span key={round.id} title={`Round ${round.round_number}: ${round.name}`} className="max-w-36 truncate rounded-full border border-white/[0.08] bg-white/[0.025] px-2 py-1 text-[9px] text-gray-400">
                            {`R${round.round_number} · ${round.name}`}
                          </span>
                        ))}
                        {eventRounds.length > 3 && <span className="text-[9px] text-gray-500">+{eventRounds.length - 3} more</span>}
                      </div>

                      {latestQual && (
                        <div className={`mt-2 px-2.5 py-1 rounded-lg border text-[8px] sm:text-[9px] font-black uppercase tracking-wider flex items-center gap-1 w-fit ${latestQual.color}`}>
                          <Trophy className="w-3 h-3 text-indigo-400 shrink-0" />
                          <span>{latestQual.text}</span>
                        </div>
                      )}
                    </div>

                    {/* Right: Expand Toggle Button */}
                    <button
                      onClick={() => toggleExpand(reg)}
                      className="neu-icon-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-gray-400 hover:text-white transition-colors shrink-0 rounded-lg bg-white/5 border border-white/5"
                    >
                      {isLoading
                        ? <motion.div animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} className="w-3.5 h-3.5 border-2 border-indigo-400/30 border-t-indigo-400 rounded-full" />
                        : isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      }
                    </button>
                  </div>

                  <div className="event-group-inset"><EventWhatsAppGroup eventId={reg.event_id} eventTitle={eventTitle} approved /></div>

                  {/* Expanded panel */}
                  <AnimatePresence>
                    {isOpen && !isLoading && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 pb-6 space-y-6" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>

                          {/* ── Round Timeline ── */}
                          {eventRounds.length > 0 ? (
                            <div className="pt-5">
                              <p className="text-[10px] font-black text-gray-600 uppercase tracking-widest mb-3 flex items-center gap-2">
                                <Trophy className="w-3 h-3" /> Round Roadmap
                              </p>
                              <div 
                                data-lenis-prevent
                                className="space-y-2 max-h-60 overflow-y-auto pr-1.5 overscroll-contain visible-scrollbar"
                              >
                                {eventRounds.map((round, ri) => {
                                  const myStatus = getRoundStatus(reg.id, round.id);
                                  const st = STATUS_STYLE[myStatus?.status || 'pending'];
                                  const Icon = st.icon;
                                  const hasRank = myStatus?.prize_rank;
                                  const rankInfo = hasRank ? RANK_COLORS[myStatus!.prize_rank!] : null;
                                  const RankIcon = rankInfo?.icon;

                                  return (
                                    <div key={round.id} className="flex items-center gap-3">
                                      {/* Step connector */}
                                      <div className="flex flex-col items-center">
                                        <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] font-black"
                                          style={{ background: st.bg, border: `1px solid ${st.text}30`, color: st.text }}>
                                          {ri + 1}
                                        </div>
                                        {ri < eventRounds.length - 1 && (
                                          <div className="w-px h-4 bg-white/10 mt-1" />
                                        )}
                                      </div>

                                      <div className="flex-1 flex items-center justify-between p-3 rounded-xl"
                                        style={{ background: st.bg, border: `1px solid ${st.text}20` }}>
                                        <div>
                                          <p className="text-xs font-black text-white">{round.name}</p>
                                          {myStatus?.feedback && (
                                            <p className="text-[11px] text-gray-500 mt-0.5">"{myStatus.feedback}"</p>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                          {hasRank && rankInfo && RankIcon && (
                                            <span className="flex items-center gap-1 text-[10px] font-black px-2 py-1 rounded-lg"
                                              style={{ background: rankInfo.bg, color: rankInfo.text }}>
                                              <RankIcon className="w-3 h-3" />
                                              {rankInfo.label}
                                            </span>
                                          )}
                                          <div className="flex items-center gap-1 text-[10px] font-black" style={{ color: st.text }}>
                                            <Icon className="w-3.5 h-3.5" />
                                            {st.label}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <div className="pt-5">
                              <p className="text-[10px] font-black text-gray-600 uppercase tracking-widest mb-2">Round Status</p>
                              <p className="text-gray-600 text-sm">No rounds set yet — coordinator will update soon.</p>
                            </div>
                          )}

                          {/* ── Event roster and outcomes ── */}
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-2">
                                <Users className="w-3.5 h-3.5" /> Event participants ({rosterSummary?.total_count ?? participants.length + 1})
                              </p>
                              {rosterSummary && <span className="text-[10px] text-gray-600">Showing {rosterSummary.loaded_count} of {rosterSummary.total_count}</span>}
                            </div>

                            {rosterSummary && (
                              <>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Participant result totals">
                                  {[
                                    { label: rosterSummary.registration_closed ? 'Awaiting' : 'Registered', value: rosterSummary.counts.registered, tone: 'border-white/10 bg-white/[0.03] text-gray-300' },
                                    { label: 'Qualified', value: rosterSummary.counts.qualified, tone: 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-300' },
                                    { label: 'Eliminated', value: rosterSummary.counts.eliminated, tone: 'border-rose-400/20 bg-rose-400/[0.06] text-rose-300' },
                                    { label: 'Rounds planned', value: rosterSummary.total_rounds, tone: 'border-[#c9a783]/20 bg-[#c9a783]/[0.06] text-[#dfc09f]' },
                                  ].map(stat => (
                                    <div key={stat.label} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${stat.tone}`}>
                                      <span className="text-[10px]">{stat.label}</span>
                                      <strong className="text-sm">{stat.value}</strong>
                                    </div>
                                  ))}
                                </div>
                                {!rosterSummary.registration_closed && (
                                  <p className="rounded-xl border border-amber-400/15 bg-amber-400/[0.04] px-3 py-2 text-[11px] text-amber-200/80">
                                    Round outcomes will appear here after registration closes.
                                  </p>
                                )}
                              </>
                            )}

                            <div data-lenis-prevent className="grid max-h-[32rem] grid-cols-1 gap-2 overflow-y-auto pr-1.5 overscroll-contain visible-scrollbar sm:grid-cols-2">
                              {(() => {
                                const selfInfo = user ? globalRanks[user.id] : null;
                                const selfLatest = latestQual;
                                return (
                                  <div className="rounded-xl border border-indigo-500/20 px-3 py-3" style={{ background: 'rgba(99,102,241,0.08)' }}>
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex min-w-0 items-center gap-2">
                                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-indigo-500/30 bg-indigo-500/20 text-[10px] font-black text-indigo-300">You</div>
                                        <div className="min-w-0">
                                          <p className="truncate text-xs font-black text-white">{reg.full_name || user?.user_metadata?.full_name || 'You'}</p>
                                          <p className="text-[9px] text-indigo-300/70">Your entry</p>
                                          {reg.team_name && <p className="truncate text-[9px] text-gray-500">{reg.team_name}</p>}
                                        </div>
                                      </div>
                                      <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-bold ${selfLatest?.color || 'border-white/10 bg-white/5 text-gray-300'}`}>
                                        {selfLatest?.text || (rosterSummary?.registration_closed ? 'Awaiting result' : 'Registered')}
                                      </span>
                                    </div>
                                    {selfInfo && <p className="mt-2 text-[9px] text-gray-500">Leaderboard #{selfInfo.rank || '—'}</p>}
                                  </div>
                                );
                              })()}

                              {participants.map(participant => {
                                const rankInfo = (participant.user_id ? globalRanks[participant.user_id] : null) || {
                                  id: participant.user_id || participant.registration_id,
                                  full_name: participant.full_name,
                                  username: null,
                                  avatar_url: participant.avatar_url,
                                  aura_color: participant.aura_color,
                                  background_url: null,
                                  batch: participant.batch,
                                  rank: 0,
                                  tier: 'bronze',
                                  xp: 0,
                                  likes: 0,
                                  likes_count: 0,
                                  score: 0,
                                  hype_score: 0,
                                };
                                const statusInfo = participant.latest_status === 'qualified'
                                  ? { label: `Qualified${participant.latest_round_number ? ` · R${participant.latest_round_number}` : ''}`, style: 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-300' }
                                  : participant.latest_status === 'disqualified'
                                    ? { label: `Eliminated${participant.latest_round_number ? ` · R${participant.latest_round_number}` : ''}`, style: 'border-rose-400/20 bg-rose-400/[0.06] text-rose-300' }
                                    : { label: rosterSummary?.registration_closed ? 'Awaiting result' : 'Registered', style: 'border-white/10 bg-white/[0.03] text-gray-300' };
                                return (
                                  <button
                                    key={participant.registration_id}
                                    onClick={() => participant.user_id ? setSelectedProfile({ ...participant, ...rankInfo }) : null}
                                    disabled={!participant.user_id}
                                    className="rounded-xl border border-white/[0.06] px-3 py-3 text-left transition hover:border-indigo-500/30 hover:bg-indigo-500/5 disabled:cursor-default"
                                    style={{ background: 'rgba(255,255,255,0.03)' }}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex min-w-0 items-center gap-2">
                                        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-white/5">
                                          {participant.avatar_url ? <img src={participant.avatar_url} alt="" className="h-full w-full object-cover" /> : <User className="h-4 w-4 text-gray-600" />}
                                        </div>
                                        <div className="min-w-0">
                                          <p className="truncate text-xs font-bold text-white">{participant.full_name}</p>
                                          <p className="truncate text-[9px] text-gray-500">{participant.team_name || participant.batch || 'Approved entry'}</p>
                                        </div>
                                      </div>
                                      <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-bold ${statusInfo.style}`}>{statusInfo.label}</span>
                                    </div>
                                    {participant.round_statuses.length > 0 && (
                                      <div className="mt-2 flex flex-wrap gap-1.5">
                                        {participant.round_statuses.map(roundStatus => {
                                          const shortStatus = roundStatus.status === 'qualified' ? 'Qualified' : roundStatus.status === 'disqualified' ? 'Eliminated' : 'Pending';
                                          const tone = roundStatus.status === 'qualified' ? 'border-emerald-400/15 text-emerald-300' : roundStatus.status === 'disqualified' ? 'border-rose-400/15 text-rose-300' : 'border-white/[0.08] text-gray-500';
                                          return <span key={roundStatus.round_id} title={`${roundStatus.round_name || `Round ${roundStatus.round_number}`}: ${shortStatus}`} className={`rounded-md border px-1.5 py-0.5 text-[8px] ${tone}`}>R{roundStatus.round_number} · {shortStatus}</span>;
                                        })}
                                      </div>
                                    )}
                                    {rankInfo.rank > 0 && <p className="mt-2 text-[9px] text-gray-500">Leaderboard #{rankInfo.rank}</p>}
                                  </button>
                                );
                              })}
                            </div>

                            {rosterSummary && rosterSummary.loaded_count < rosterSummary.total_count && (
                              <button
                                onClick={() => void loadMoreEventRoster(reg)}
                                disabled={loadingMoreRoster === reg.id}
                                className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-xs font-semibold text-gray-300 transition hover:bg-white/[0.06] disabled:opacity-50"
                              >
                                {loadingMoreRoster === reg.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                {loadingMoreRoster === reg.id ? 'Loading participants…' : `Load more participants (${rosterSummary.loaded_count}/${rosterSummary.total_count})`}
                              </button>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            );
          })}

          {/* Kicked Out / Deactivated events */}
          {rejectedRegs.map((reg, idx) => {
            const eventTitle = reg.event?.title || reg.event_title || 'Untitled Event';
            const eventImage = reg.event?.image_url || reg.event?.image;

            return (
              <motion.div
                key={reg.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 0.65, y: 0 }}
                transition={{ delay: (approvedRegs.length + idx) * 0.06 }}
              >
                <div className="neu-card rounded-2xl overflow-hidden border border-rose-500/20" style={{ background: 'rgba(239,68,68,0.02)' }}>
                  {/* Warning banner */}
                  <div className="px-4 py-2 sm:px-6 sm:py-3 flex items-center gap-3 text-xs font-black bg-rose-500/10 border-b border-rose-500/20 text-rose-400">
                    <XCircle className="w-3.5 h-3.5 flex-shrink-0 animate-pulse" />
                    Deactivated / Kicked Out
                  </div>

                  {/* Card Main Row (Compact Horizontal Flex) */}
                  <div className="p-3 sm:p-5 flex items-center gap-3 sm:gap-5">
                    {/* Left: Thumbnail Image */}
                    {eventImage && (
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-rose-500/10 shrink-0 bg-[#0e1117] grayscale opacity-40">
                        <img src={eventImage} alt={eventTitle} className="w-full h-full object-cover" />
                      </div>
                    )}

                    {/* Middle: Info */}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm sm:text-lg font-black text-gray-400 tracking-tight leading-tight line-through truncate">{eventTitle}</h3>
                      
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {reg.event?.category && (
                          <span className="text-gray-500 font-bold uppercase tracking-widest text-[9px] sm:text-[10px]">
                            {typeof reg.event.category === 'object' ? reg.event.category.name : reg.event.category}
                          </span>
                        )}
                        {reg.is_team_registration && reg.team_name && (
                          <span className="text-gray-600 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest">
                            Team: <span className="text-gray-500">{reg.team_name}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Locked notice message details */}
                  <div className="px-3 pb-4 sm:px-5 sm:pb-5">
                    <div className="p-3 rounded-xl border border-rose-500/10 flex items-start gap-2.5 text-xs text-rose-400 font-medium"
                      style={{ background: 'rgba(239,68,68,0.03)' }}>
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <div>
                        <span>Your participation in this event has been deactivated. You cannot access rounds, results, or participant list. </span>
                        {reg.rejection_reason ? (
                          <div className="mt-2 p-2 bg-rose-500/10 border border-rose-500/20 text-rose-300 font-semibold rounded-lg">
                            Reason: "{reg.rejection_reason}"
                          </div>
                        ) : (
                          <strong className="block mt-1 font-black uppercase tracking-wider text-[10px]">Please ask the Event Coordinator for details.</strong>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="neu-card p-16 rounded-2xl flex flex-col items-center text-center">
          <div className="neu-icon-btn w-16 h-16 flex items-center justify-center mb-6">
            <Calendar className="w-7 h-7 text-gray-600" />
          </div>
          <h3 className="text-xl font-black text-white mb-2 tracking-tight">No Active Events</h3>
          <p className="text-gray-600 max-w-sm mb-8 text-sm leading-relaxed">
            {registrations.filter(r => r.status === 'approved' && !r.is_active).length > 0
              ? 'Your registrations are pending coordinator activation. Check back soon!'
              : `You haven't registered for any events yet. Don't miss out on ${BRAND_NAME}!`
            }
          </p>
          <button
            onClick={() => navigate('/events')}
            className="student-festival-primary px-8 py-3 rounded-xl font-black text-sm uppercase tracking-widest text-white transition-all flex items-center gap-2"
            style={{ background: 'linear-gradient(135deg, #6366f1, #7c3aed)', boxShadow: '0 8px 24px rgba(99,102,241,0.4)' }}
          >
            Explore Events <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Profile modal */}
      <AnimatePresence>
        {selectedProfile && (
          <ProfileModal
            profile={{
              id: selectedProfile.user_id,
              username: selectedProfile.username || null,
              full_name: selectedProfile.full_name,
              avatar_url: selectedProfile.avatar_url,
              aura_color: selectedProfile.aura_color,
              background_url: null,
              batch: selectedProfile.batch,
              tier: selectedProfile.tier || 'bronze',
              xp: selectedProfile.xp || 0,
              likes_count: selectedProfile.likes || 0,
              hype_score: selectedProfile.score || 0,
              rank: selectedProfile.rank || 0,
              points_breakdown: selectedProfile.points_breakdown,
              participated_events: selectedProfile.participated_events,
              rounds_cleared: selectedProfile.rounds_cleared,
            }}
            onClose={() => setSelectedProfile(null)}
            onLike={() => {}}
            isLiked={false}
          />
        )}
      </AnimatePresence>

      {/* Payment Submission Modal */}
      <AnimatePresence>
        {paymentTarget && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPaymentTarget(null)}
              className="fixed inset-0 z-[500] bg-black/80 backdrop-blur-md"
            />
            {/* Modal Content */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed inset-x-4 top-[10%] bottom-[10%] md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-[501] w-full max-w-lg bg-[#0d0d0f]/95 border border-purple-500/30 rounded-[2rem] shadow-[0_0_50px_rgba(168,85,247,0.15)] flex flex-col overflow-hidden max-h-[80vh]"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <IndianRupee className="w-5 h-5 text-orange-400" />
                  <h3 className="text-lg font-black text-white">Payment Submission</h3>
                </div>
                <button
                  onClick={() => setPaymentTarget(null)}
                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center transition-all cursor-pointer"
                >
                  <X size={16} className="text-gray-400" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <PaymentStep
                  eventId={paymentTarget.event_id}
                  eventTitle={paymentTarget.event?.title || paymentTarget.event_title}
                  registrationId={paymentTarget.id}
                  upiId={paymentTarget.event?.coordinator_upi_id || ''}
                  upiName={paymentTarget.event?.coordinator_upi_name || 'Event Coordinator'}
                  amount={paymentTarget.event?.payment_amount || 0}
                  userId={user?.id}
                  onSuccess={async () => {
                    toast.success("Payment details submitted successfully! Verification pending.");
                    setPaymentTarget(null);
                    if (fetchUserRegistrations) await fetchUserRegistrations();
                  }}
                />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <style dangerouslySetInnerHTML={{ __html: `
        .visible-scrollbar {
          -webkit-overflow-scrolling: touch !important;
          overscroll-behavior-y: contain !important;
        }
        .visible-scrollbar::-webkit-scrollbar {
          width: 5px !important;
          height: 5px !important;
          display: block !important;
        }
        .visible-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.02) !important;
          border-radius: 4px !important;
        }
        .visible-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(99, 102, 241, 0.35) !important;
          border-radius: 4px !important;
        }
        .visible-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(99, 102, 241, 0.55) !important;
        }
      `}} />
    </motion.div>
  );
};

export default ActiveEvents;
