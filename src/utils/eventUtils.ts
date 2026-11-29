
// Structured rules helpers (mirrored from admin logic)
export type RuleBlock = { kind: 'points'; style?: 'bullet' | 'number'; title?: string; items: string[] };
export type RuleSection = { heading?: string; blocks?: RuleBlock[] };
export type RuleSectionV1 = { heading?: string; subheading?: string; points?: string[] };
export const STRUCTURED_MARK = '__SR__';

export const isStructuredRules = (rules: string[] | null | undefined): boolean => 
  Array.isArray(rules) && rules.length === 1 && typeof rules[0] === 'string' && rules[0].startsWith(STRUCTURED_MARK);

export const normalizeV1toV2 = (list: RuleSectionV1[]): RuleSection[] => 
  (list || []).map((s) => ({ 
    heading: s.heading, 
    blocks: [ ...(s.points && s.points.length ? [{ kind: 'points', style: 'number', title: s.subheading, items: s.points }] as RuleBlock[] : []) ] 
  }));

export const unpackStructured = (rules: string[] | null | undefined): RuleSection[] => {
  try {
    if (!isStructuredRules(rules)) return [];
    const s = (rules as string[])[0].slice(STRUCTURED_MARK.length);
    const parsed = JSON.parse(s);
    if (parsed?.v === 2 && Array.isArray(parsed?.sections)) return parsed.sections as RuleSection[];
    if (Array.isArray(parsed?.sections)) return normalizeV1toV2(parsed.sections as RuleSectionV1[]);
    return [];
  } catch { return []; }
};

export const computeRulesCount = (rules: string[] | null | undefined): number => {
  if (!rules || rules.length === 0) return 0;
  try {
    if (isStructuredRules(rules)) {
      const sections = unpackStructured(rules);
      return sections.reduce((acc, sec) => {
        const blocks = sec.blocks || [];
        return acc + blocks.reduce((bacc, b) => bacc + (b.items ? b.items.length : 0), 0);
      }, 0);
    }
  } catch (e) {
    // fall through
  }
  return (rules || []).filter((r) => !!String(r).trim()).length;
};

// Countdown Helpers
export const getOpenAtMs = (e: any): number | null => {
  if (!e?.registration_timer_enabled || !e?.registration_opens_at) return null;
  const ts = new Date(e.registration_opens_at).getTime();
  return Number.isNaN(ts) ? null : ts;
};

export const getSecondsToOpen = (e: any): number | null => {
  const openAt = getOpenAtMs(e);
  if (openAt == null) return null;
  const diff = openAt - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / 1000);
};

export const isBeforeOpen = (e: any): boolean => {
  const openAt = getOpenAtMs(e);
  if (openAt == null) return false;
  return Date.now() < openAt;
};

export const canRegisterNow = (e: any): boolean => {
  if (e?.registration_open !== true || e?.visible === false) return false;
  if (!e.registration_timer_enabled) return true;
  const now = Date.now();
  for (const [field, opening] of [['registration_opens_at', true], ['registration_closes_at', false]] as const) {
    if (!e[field]) continue;
    const boundary = new Date(e[field]).getTime();
    if (!Number.isFinite(boundary) || (opening ? now < boundary : now >= boundary)) return false;
  }
  return true;
};

export const getCountdown = (e: any): string | null => {
  if (!e?.registration_timer_enabled || !e?.registration_opens_at) return null;
  const openAt = new Date(e.registration_opens_at).getTime();
  if (Number.isNaN(openAt)) return null;
  const now = Date.now();
  const diff = openAt - now;
  if (diff <= 0) return 'now';
  const d = Math.floor(diff / (24*60*60*1000));
  const h = Math.floor((diff % (24*60*60*1000)) / (60*60*1000));
  const m = Math.floor((diff % (60*60*1000)) / (60*1000));
  const s = Math.floor((diff % (60*1000)) / 1000);
  const parts = [] as string[];
  if (d) parts.push(`${d}d`);
  if (h || parts.length) parts.push(`${h}h`);
  if (m || parts.length) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
};

export const getClosingCountdown = (e: any): string | null => {
  if (!e?.registration_timer_enabled || !e?.registration_closes_at) return null;
  const closeAt = new Date(e.registration_closes_at).getTime();
  if (Number.isNaN(closeAt)) return null;
  const now = Date.now();
  const diff = closeAt - now;
  if (diff <= 0) return 'closed';
  const d = Math.floor(diff / (24*60*60*1000));
  const h = Math.floor((diff % (24*60*60*1000)) / (60*60*1000));
  const m = Math.floor((diff % (60*60*1000)) / (60*1000));
  const s = Math.floor((diff % (60*1000)) / 1000);
  const parts = [] as string[];
  if (d) parts.push(`${d}d`);
  if (h || parts.length) parts.push(`${h}h`);
  if (m || parts.length) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
};

export const getOpensAtTooltip = (e: any): string => {
  const iso = e?.registration_opens_at as string | null | undefined;
  if (!iso) return 'Opens at —';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Opens at —';
  const ist = d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const local = d.toLocaleString();
  const utc = d.toUTCString();
  return `Opens at — IST: ${ist} • Local: ${local} • UTC: ${utc} • Note: countdown uses your device time`;
};

export const getClosesAtTooltip = (e: any): string => {
  const iso = e?.registration_closes_at as string | null | undefined;
  if (!iso) return 'Closes at —';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Closes at —';
  const ist = d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const local = d.toLocaleString();
  const utc = d.toUTCString();
  return `Closes at — IST: ${ist} • Local: ${local} • UTC: ${utc} • Note: countdown uses your device time`;
};

export const COUNTDOWN_PALETTE = ['#f87171', '#ef4444', '#dc2626', '#b91c1c', '#991b1b', '#fb923c', '#f97316', '#ea580c', '#f59e0b', '#d97706'];
export const hexToRgba = (hex: string, alpha: number): string => {
  const h = hex.replace('#','');
  const bigint = parseInt(h, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const getCountdownStylesForSecs = (secs: number | null | undefined) => {
  const s = Math.max(1, Math.min(10, Number(secs) || 10));
  const idx = (10 - s) % COUNTDOWN_PALETTE.length;
  const color = COUNTDOWN_PALETTE[idx];
  const glow = hexToRgba(color, 0.45);
  const filter = `drop-shadow(0 10px 24px rgba(0,0,0,0.65)) drop-shadow(0 0 22px ${glow})`;
  return { color, filter };
};

export const isLastTenSeconds = (e: any): boolean => {
  const secs = getSecondsToOpen(e);
  return typeof secs === 'number' && secs >= 1 && secs <= 10 && isBeforeOpen(e);
};

export const getFieldDisplay = (value: string | null | undefined): { text: string; isUnannounced: boolean } => {
  if (!value || !value.trim()) {
    return { text: '- Yet to be announced', isUnannounced: true };
  }
  const trimmed = value.trim();
  const placeholders = ['-', '—', 'tba', 't.b.a', 'to be announced', 'tbd', 'to be decided', 'na', 'n/a', 'not available'];
  if (placeholders.includes(trimmed.toLowerCase())) {
    return { text: '- Yet to be announced', isUnannounced: true };
  }
  return { text: trimmed, isUnannounced: false };
};

export const getCoordinators = (eventId: number, allCoordinators: any[]): any[] => {
  return (allCoordinators || []).filter((c: any) => c.event_id === eventId);
};

export const getSecondsToClose = (e: any): number | null => {
  if (!e?.registration_timer_enabled || !e?.registration_closes_at) return null;
  const ts = new Date(e.registration_closes_at).getTime();
  if (Number.isNaN(ts)) return null;
  const diff = ts - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / 1000);
};

export const yearLabelFor = (raw: any): string | null => {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const l = s.toLowerCase();
  const n = parseInt(s, 10);
  if (!Number.isNaN(n) && n > 0 && n < 10) {
    const ord = (k: number) => k === 1 ? '1st' : k === 2 ? '2nd' : k === 3 ? '3rd' : `${k}th`;
    return `${ord(n)} yr`;
  }
  if (l.includes('intern')) return 'Intern';
  if (l === 'pg' || l === 'pgt' || l.includes('post') || l.includes('pg ')) return 'PG';
  if (l.startsWith('i') || l.includes('first')) return '1st yr';
  if (l.startsWith('ii') || l.includes('second') || l.includes('2nd')) return '2nd yr';
  if (l.startsWith('iii') || l.includes('third') || l.includes('3rd')) return '3rd yr';
  return s;
};

export interface EventRegistrationSlots {
  total_limit: number | null;
  total_used: number;
  total_remaining: number | null;
  total_students?: number;
  allowed_batches?: string[];
  batch_limits: Record<string, number>;
  batch_used: Record<string, number>;
  batch_remaining: Record<string, number>;
}

export interface EventLimitStatus {
  hasAnyLimit: boolean;
  allowedBatches: string[];
  isBatchAllowed: boolean;
  totalLimit: number | null;
  totalUsed: number;
  totalRemaining: number | null;
  isTotalFull: boolean;
  batchLimits: Record<string, number>;
  batchUsed: Record<string, number>;
  batchRemaining: Record<string, number>;
  viewerBatchKey: string | null;
  viewerBatchLimit: number | null;
  viewerBatchUsed: number;
  viewerBatchRemaining: number | null;
  isBatchClosed: boolean;
  isBatchFull: boolean;
  isFullForViewer: boolean;
  fullReason: string | null;
}

const normalizeBatch = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export function findBatchEntry<T>(map: Record<string, T> | null | undefined, batch: string | null | undefined): [string, T] | null {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
  const target = normalizeBatch(batch);
  if (!target) return null;
  for (const [key, val] of Object.entries(map)) {
    if (normalizeBatch(key) === target) return [key, val];
  }
  return null;
}

export function normalizeQuotaMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    const num = Number(v);
    if (key && Number.isInteger(num) && num >= 0) out[key] = num;
  }
  return out;
}

export function getEventLimitStatus(
  event: any,
  slots?: EventRegistrationSlots | null,
  studentBatch?: string | null
): EventLimitStatus {
  const rawAllowed = Array.isArray(slots?.allowed_batches) && slots.allowed_batches.length
    ? slots.allowed_batches
    : Array.isArray(event?.registration_participant_types)
      ? event.registration_participant_types
      : [];
  const allowedBatches = rawAllowed.filter((b: unknown): b is string => typeof b === 'string' && Boolean(b.trim()));

  const batchLimits = normalizeQuotaMap(
    slots?.batch_limits && Object.keys(slots.batch_limits).length > 0
      ? slots.batch_limits
      : event?.registration_participant_quotas
  );

  const batchUsed: Record<string, number> = {};
  if (slots?.batch_used && typeof slots.batch_used === 'object') {
    for (const [k, v] of Object.entries(slots.batch_used)) {
      const n = Number(v);
      if (k.trim() && Number.isFinite(n) && n >= 0) batchUsed[k.trim()] = n;
    }
  }

  const batchRemaining: Record<string, number> = {};
  for (const [batchKey, limit] of Object.entries(batchLimits)) {
    const usedMatch = findBatchEntry(batchUsed, batchKey);
    const used = usedMatch ? usedMatch[1] : 0;
    const remMatch = findBatchEntry(slots?.batch_remaining, batchKey);
    batchRemaining[batchKey] = remMatch != null && Number.isFinite(Number(remMatch[1]))
      ? Math.max(0, Number(remMatch[1]))
      : Math.max(limit - used, 0);
  }

  const rawLimit = slots?.total_limit !== undefined ? slots.total_limit : event?.max_participants;
  const totalLimit = rawLimit != null && Number.isFinite(Number(rawLimit)) ? Number(rawLimit) : null;
  const totalUsed = slots?.total_used != null && Number.isFinite(Number(slots.total_used))
    ? Math.max(0, Number(slots.total_used))
    : Math.max(0, Number(event?.current_registrations) || 0);
  const totalRemaining = totalLimit != null
    ? (slots?.total_remaining != null ? Math.max(0, Number(slots.total_remaining)) : Math.max(totalLimit - totalUsed, 0))
    : null;
  const isTotalFull = totalLimit != null && (totalLimit <= 0 || totalUsed >= totalLimit);

  const normViewer = normalizeBatch(studentBatch);
  const isBatchAllowed = !normViewer || allowedBatches.length === 0
    || allowedBatches.some((b: string) => normalizeBatch(b) === normViewer);

  const limitMatch = findBatchEntry(batchLimits, studentBatch);
  const viewerBatchKey = limitMatch ? limitMatch[0] : (studentBatch?.trim() || null);
  const viewerBatchLimit = limitMatch ? limitMatch[1] : null;
  const usedMatch = findBatchEntry(batchUsed, studentBatch);
  const viewerBatchUsed = usedMatch ? usedMatch[1] : 0;
  const viewerBatchRemaining = viewerBatchLimit != null
    ? Math.max(viewerBatchLimit - viewerBatchUsed, 0)
    : null;

  const isBatchClosed = viewerBatchLimit !== null && viewerBatchLimit <= 0;
  const isBatchFull = viewerBatchLimit !== null && viewerBatchLimit > 0 && slots != null && viewerBatchUsed >= viewerBatchLimit;
  const isFullForViewer = !isBatchAllowed || isTotalFull || isBatchClosed || isBatchFull;

  let fullReason: string | null = null;
  if (!isBatchAllowed && studentBatch) {
    fullReason = `Registration for this event is not open for ${studentBatch}.`;
  } else if (isTotalFull) {
    fullReason = totalLimit && totalLimit > 0
      ? `This event is full — all ${totalLimit} spots are taken.`
      : 'This event is full.';
  } else if (isBatchClosed && viewerBatchKey) {
    fullReason = `Registration is closed for ${viewerBatchKey}.`;
  } else if (isBatchFull && viewerBatchKey && viewerBatchLimit != null) {
    fullReason = `Registration full for ${viewerBatchKey} — all ${viewerBatchLimit} spots are taken.`;
  }

  const hasAnyLimit = totalLimit != null || Object.keys(batchLimits).length > 0 || allowedBatches.length > 0;

  return {
    hasAnyLimit,
    allowedBatches,
    isBatchAllowed,
    totalLimit,
    totalUsed,
    totalRemaining,
    isTotalFull,
    batchLimits,
    batchUsed,
    batchRemaining,
    viewerBatchKey,
    viewerBatchLimit,
    viewerBatchUsed,
    viewerBatchRemaining,
    isBatchClosed,
    isBatchFull,
    isFullForViewer,
    fullReason,
  };
}
