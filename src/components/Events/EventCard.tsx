import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightIcon, CheckCircledIcon, ClockIcon, LockClosedIcon } from '@radix-ui/react-icons';
import { EventPoster } from './EventPoster';
import { EventDetailsModal } from './EventDetailsModal';
import { canRegisterNow, getCountdown, getEventLimitStatus, getSecondsToClose, getSecondsToOpen, type EventRegistrationSlots } from '../../utils/eventUtils';
import { useSecondClock } from '../../hooks/useSecondClock';

interface EventCardProps {
  event: any; index: number; isOwner: boolean; isFlipped: boolean;
  onFlip: (id: number) => void; onRegister: (id: number) => void; onOpenRules: (id: number) => void;
  isRulesExpanded: boolean; onToggleRules: (id: number) => void;
  eventWinners: any[]; coordinators: any[]; posterFit: 'contain' | 'cover';
  updateEvent: (id: number, data: any) => Promise<void>;
  onOpenProfile?: (userId: string) => void;
  isInCart?: boolean; isRegistered?: boolean; isPaymentPending?: boolean;
  slots?: EventRegistrationSlots | null;
  studentBatch?: string | null;
}

export const EventCard = React.memo(function EventCard({ event, index, isOwner, isFlipped, onFlip, onRegister, onOpenRules, eventWinners, coordinators, posterFit, updateEvent, onOpenProfile, isRegistered = false, isPaymentPending = false, slots = null, studentBatch = null }: EventCardProps) {
  const navigate = useNavigate();
  const [origin, setOrigin] = useState({ x: '50vw', y: '50vh' });
  const opensIn = getSecondsToOpen(event);
  const closesIn = getSecondsToClose(event);
  useSecondClock((opensIn !== null && opensIn > 0) || (closesIn !== null && closesIn > 0));
  const open = canRegisterNow(event);
  const limitStatus = getEventLimitStatus(event, slots, studentBatch);
  const countdown = getCountdown(event);
  const label = isRegistered
    ? 'Registered'
    : isPaymentPending
      ? 'Payment pending'
      : opensIn && opensIn > 0
        ? `Opens in ${countdown}`
        : !open
          ? 'Registration closed'
          : limitStatus.isTotalFull
            ? 'Event full'
            : !limitStatus.isBatchAllowed || limitStatus.isBatchClosed
              ? (studentBatch ? `Closed for ${studentBatch}` : 'Batch restricted')
              : limitStatus.isBatchFull
                ? (studentBatch ? `Full for ${studentBatch}` : 'Batch full')
                : limitStatus.viewerBatchRemaining != null && limitStatus.viewerBatchLimit != null
                  ? `Open · ${limitStatus.viewerBatchRemaining}/${limitStatus.viewerBatchLimit} left (${limitStatus.viewerBatchKey})`
                  : limitStatus.totalRemaining != null && limitStatus.totalLimit != null
                    ? `Open · ${limitStatus.totalRemaining}/${limitStatus.totalLimit} spots left`
                    : 'Registration open';
  const effectivelyOpen = open && !limitStatus.isFullForViewer;
  const StatusIcon = isRegistered ? CheckCircledIcon : isPaymentPending || (opensIn && opensIn > 0) ? ClockIcon : effectivelyOpen ? ArrowRightIcon : LockClosedIcon;
  return <article id={`event-${event.id}`} className="arena-event" style={{ '--arena-index': Math.min(index, 5) } as React.CSSProperties}>
    <button type="button" className="arena-event-trigger" aria-label={`Open details for ${event.title}`} aria-haspopup="dialog" aria-expanded={isFlipped} onClick={e => {
      const rect = e.currentTarget.getBoundingClientRect();
      setOrigin({ x: `${e.detail ? e.clientX : rect.left + rect.width / 2}px`, y: `${e.detail ? e.clientY : rect.top + rect.height / 2}px` });
      onFlip(event.id);
    }}>
      <EventPoster event={event} index={index} posterFit={posterFit} />
    </button>
    <div className="arena-event-caption"><span className={effectivelyOpen ? 'arena-status is-open' : 'arena-status'}><StatusIcon />{label}</span><span className="arena-card-hint">Enter arena <ArrowRightIcon /></span></div>
    {isFlipped && <EventDetailsModal event={event} coordinators={coordinators} eventWinners={eventWinners} origin={origin} onClose={() => onFlip(event.id)} onOpenRules={() => onOpenRules(event.id)} onRegister={() => {
      if (isRegistered || isPaymentPending) navigate('/dashboard/events');
      else onRegister(event.id);
    }} isRegistered={isRegistered} isPaymentPending={isPaymentPending} isOwner={isOwner} updateEvent={updateEvent} onOpenProfile={onOpenProfile} slots={slots} studentBatch={studentBatch} />}
  </article>;
});
