import { SITE_FEATURES, isSportsContent } from '../constants/siteFeatures';
import type {
  EventCategory,
  GalleryImage,
  GalleryProfileCategory,
  GalleryProfileTheme,
  GallerySettings,
} from '../types/data';

export const GALLERY_PROFILE_THEMES: readonly GalleryProfileTheme[] = [
  'violet',
  'emerald',
  'cyan',
  'amber',
  'rose',
] as const;

export interface GalleryProfileItem {
  id: string;
  label: string;
  subtitle: string;
  theme: GalleryProfileTheme;
  enabled: boolean;
}

const DEFAULT_SUBTITLES: Record<string, string> = {
  cultural: 'Performances & Fests',
  sports: 'Arena & Athletics',
  academic: 'Scholars & Talks',
};

const DEFAULT_THEMES: Record<string, GalleryProfileTheme> = {
  cultural: 'violet',
  technical: 'cyan',
  sports: 'emerald',
  academic: 'cyan',
};

export function isValidProfileTheme(value: unknown): value is GalleryProfileTheme {
  return typeof value === 'string' && (GALLERY_PROFILE_THEMES as readonly string[]).includes(value);
}

export function normalizeProfileList(
  profiles: readonly Partial<GalleryProfileCategory>[] | null | undefined,
  includeDisabled = false
): GalleryProfileItem[] {
  if (!Array.isArray(profiles)) return [];
  const seen = new Set<string>();
  const normalized: GalleryProfileItem[] = [];

  for (const raw of profiles) {
    if (!raw || typeof raw !== 'object') continue;
    const label = String(raw.label ?? raw.id ?? '').trim();
    const id = String(raw.id ?? raw.label ?? '').trim() || label;
    if (!id || !label) continue;
    if (!SITE_FEATURES.sports && (isSportsContent(id) || isSportsContent(label))) continue;
    const dedupeKey = id.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const enabled = raw.enabled !== false;
    if (!includeDisabled && !enabled) continue;

    const index = normalized.length;
    const theme = isValidProfileTheme(raw.theme)
      ? raw.theme
      : DEFAULT_THEMES[dedupeKey] || GALLERY_PROFILE_THEMES[index % GALLERY_PROFILE_THEMES.length];
    const subtitle = typeof raw.subtitle === 'string'
      ? raw.subtitle.trim()
      : DEFAULT_SUBTITLES[dedupeKey] || 'Highlights';

    normalized.push({ id, label, subtitle, theme, enabled });
  }

  return normalized;
}

export function deriveGalleryProfilesFromGlobalCategories(
  eventCategories: readonly Pick<EventCategory, 'name' | 'description' | 'order_position'>[] = []
): GalleryProfileItem[] {
  const sorted = [...eventCategories].sort((a, b) => {
    const oa = a.order_position == null ? Number.MAX_SAFE_INTEGER : Number(a.order_position);
    const ob = b.order_position == null ? Number.MAX_SAFE_INTEGER : Number(b.order_position);
    return oa - ob;
  });
  const seen = new Set<string>();
  const derived: GalleryProfileItem[] = [];

  for (const cat of sorted) {
    const name = String(cat?.name || '').trim();
    if (!name) continue;
    if (!SITE_FEATURES.sports && isSportsContent(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const index = derived.length;
    const desc = typeof cat.description === 'string' ? cat.description.trim() : '';
    derived.push({
      id: name,
      label: name,
      subtitle: desc && desc !== name ? desc : DEFAULT_SUBTITLES[key] || 'Highlights',
      theme: DEFAULT_THEMES[key] || (['violet', 'cyan', 'amber', 'rose', 'emerald'] as GalleryProfileTheme[])[index % 5],
      enabled: true,
    });
  }

  return derived;
}

export function deriveGalleryProfilesFromImages(
  images: readonly Pick<GalleryImage, 'category'>[] = []
): GalleryProfileItem[] {
  const seen = new Set<string>();
  const derived: GalleryProfileItem[] = [];

  for (const image of images) {
    const raw = String(image?.category || '').trim();
    if (!raw) continue;
    if (!SITE_FEATURES.sports && isSportsContent(raw)) continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const index = derived.length;
    derived.push({
      id: raw,
      label: raw,
      subtitle: DEFAULT_SUBTITLES[key] || 'Highlights',
      theme: DEFAULT_THEMES[key] || GALLERY_PROFILE_THEMES[index % GALLERY_PROFILE_THEMES.length],
      enabled: true,
    });
  }

  if (derived.length === 0) {
    return [{
      id: 'Cultural',
      label: 'Cultural',
      subtitle: DEFAULT_SUBTITLES.cultural,
      theme: 'violet',
      enabled: true,
    }];
  }

  return derived;
}

export function resolveGalleryProfiles(
  settings: Partial<GallerySettings> | null | undefined,
  images: readonly Pick<GalleryImage, 'category'>[] = [],
  options: {
    includeDisabled?: boolean;
    eventCategories?: readonly Pick<EventCategory, 'name' | 'description' | 'order_position'>[];
  } = {}
): GalleryProfileItem[] {
  if (Array.isArray(settings?.profile_categories)) {
    return normalizeProfileList(settings.profile_categories, options.includeDisabled === true);
  }
  const fromGlobal = deriveGalleryProfilesFromGlobalCategories(options.eventCategories);
  if (fromGlobal.length > 0) {
    return fromGlobal;
  }
  return deriveGalleryProfilesFromImages(images);
}

export function shouldShowGalleryProfiles(
  settings: Partial<GallerySettings> | null | undefined,
  profiles: readonly GalleryProfileItem[]
): boolean {
  if (settings?.show_profile_selector === false) return false;
  return profiles.some(profile => profile.enabled !== false);
}
