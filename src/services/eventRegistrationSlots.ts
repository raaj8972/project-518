import { supabase } from '../lib/supabase';
import type { EventRegistrationSlots } from '../utils/eventUtils';

export async function fetchEventRegistrationSlots(eventId: string | number): Promise<EventRegistrationSlots | null> {
  if (typeof supabase.rpc !== 'function') return null;
  try {
    const { data, error } = await supabase.rpc('event_registration_slots', { p_event_id: String(eventId) });
    if (error || !data || typeof data !== 'object' || Object.keys(data).length === 0) return null;
    return data as EventRegistrationSlots;
  } catch {
    return null;
  }
}

export async function fetchPublicEventRegistrationSlots(): Promise<Record<string, EventRegistrationSlots>> {
  if (typeof supabase.rpc !== 'function') return {};
  try {
    const { data, error } = await supabase.rpc('get_public_event_registration_slots');
    if (error || !data || typeof data !== 'object') return {};
    return data as Record<string, EventRegistrationSlots>;
  } catch {
    return {};
  }
}
