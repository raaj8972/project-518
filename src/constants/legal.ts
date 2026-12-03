import { BRAND_NAME, BRAND_YEAR } from './brand';

export const LEGAL_LAST_UPDATED = '3 December 2026';

export const LEGAL_ENTITY = {
  name: `${BRAND_NAME} Organizing Committee`,
  institution: 'IQ City Medical College',
  location: 'IQ City Medical College Hospital, Durgapur, West Bengal',
  website: 'https://ricorrenza.fun',
  email: 'ricorrenza.theiqcityfestival@gmail.com',
} as const;

export const GRIEVANCE_OFFICER = {
  designation: `${BRAND_NAME} Grievance & Data Protection Desk (Organizing Committee)`,
  institution: 'IQ City Medical College, Durgapur, West Bengal',
  email: 'ricorrenza.theiqcityfestival@gmail.com',
  responseTime: 'Acknowledgement within 48 hours; resolution within 7 working days',
  inAppSupportPath: '/dashboard/messages?type=technical',
} as const;

export const FESTIVAL_ONLY_DATA_PROMISE = {
  headline: 'Festival-Only Use & Zero Third-Party Sharing',
  summary:
    `All personal data collected on this platform is used strictly to organise, verify, and operate ${BRAND_NAME} (the official annual college festival of IQ City Medical College) and directly related post-fest college activities — such as event participation, entry passes, round results, winners, certificates, festival archives, and official college fest communications.`,
  noSharingGuarantee:
    'Your phone number, email address, IQMG college ID, photos, and registration records are NEVER sold, rented, or shared with advertisers, marketing agencies, data brokers, or any external third party outside the college festival.',
} as const;

export const REFUND_CANCELLATION_POLICY = {
  headline: 'No Refund & No Cancellation Once Completed',
  summary:
    'All event registrations and UPI registration fee payments are final. Once a registration or payment/UTR submission is completed, no refunds and no cancellations are permitted.',
  details: [
    'Review event rules, schedule timings, team member availability, batch quotas, and fee amounts before confirming registration or sending a UPI payment.',
    'Once a registration or UTR transaction reference is submitted, the entry cannot be cancelled or refunded.',
    'Digital entry passes and confirmation statuses are delivered electronically in your Student Dashboard (/dashboard/passes) and via confirmation emails after coordinator/payment verification.',
    'Submitting an incorrect, duplicate, or fabricated UTR reference will result in immediate rejection of the registration without refund.',
  ],
} as const;

export const DATA_COLLECTION_INVENTORY = [
  {
    category: 'Account & Identity Data',
    fields: 'Full name, Google account email address, Google profile avatar, batch/year, college/institution name, and IQMG college ID number.',
    purpose: 'To authenticate student accounts, verify that participants belong to IQ City Medical College via the official roster, prevent duplicate accounts, and approve participation.',
    storage: 'Stored in Supabase PostgreSQL with Row-Level Security (RLS). Your IQMG record, phone, and private profile row are readable only by your own account, authorized festival admins, and your assigned batch CR.',
  },
  {
    category: 'Phone Number & Contact Details',
    fields: 'Mobile phone number (and optional WhatsApp number on sports forms if enabled).',
    purpose: 'Solely for urgent festival/event coordination by authorized event coordinators or organizing committee members (for example, reporting time changes or gate/pass verification issues).',
    storage: 'Protected by database RLS so other students, visitors, and unrelated teams cannot view or scrape your phone number. Never displayed publicly and never shared with external parties.',
  },
  {
    category: 'Event, Sports & Audition Submissions',
    fields: 'Selected events, team name and accepted team members, audition instrument/role, motivation text, portfolio URL, department/roll number, and uploaded participant photographs.',
    purpose: 'To manage event quotas, check schedule clashes, evaluate band auditions or sports entries, and run festival rounds and awards.',
    storage: 'Stored in Supabase PostgreSQL; participant registration photos and chat attachments are stored in private storage buckets accessible only via short-lived authenticated signed URLs.',
  },
  {
    category: 'UPI Payment Verification Details',
    fields: 'UPI UTR / Transaction Reference Number, payable fee amount, event ID, and submission timestamp (we do not collect or store card numbers, bank passwords, or UPI PINs).',
    purpose: 'To allow event coordinators and admins to verify paid event registrations and issue active entry passes.',
    storage: 'Stored in the protected payment_submissions table accessible only to your own account, the assigned event coordinator, and authorized admins.',
  },
  {
    category: 'Entry Passes, Gate Scans & Support Messages',
    fields: 'Digital pass token, valid date, gate check-in timestamps, support chat messages with coordinators/tech help, and student shoutouts/Rico Stars rank.',
    purpose: 'To validate campus/venue entry at festival gates, resolve participant queries, and display verified festival rankings and shoutouts.',
    storage: 'Entry passes and scans are protected by RLS and cached in IndexedDB only on authorized security scanner devices for offline gate operation. Support chat messages carry an automatic expiry timestamp.',
  },
  {
    category: 'Staff & Administrative Security Records',
    fields: 'Admin/staff email, role permissions, WebAuthn passkey credentials, TOTP 2FA status, and rate-limit IP hashes.',
    purpose: 'To authenticate authorized festival staff, enforce role-scoped portal permissions, and defend login/API routes against brute-force abuse.',
    storage: 'Stored in server-only / RLS-locked security tables and Upstash Redis rate-limit counters.',
  },
] as const;

export const THIRD_PARTY_AND_STORAGE_DISCLOSURES = [
  {
    tool: 'Supabase (Database, Auth, Storage & Realtime)',
    role: 'Primary database, Google OAuth session handling, private file storage, and real-time status updates.',
  },
  {
    tool: 'Google OAuth & Google Fonts',
    role: 'Student/admin Google sign-in authentication and web font delivery.',
  },
  {
    tool: 'Cloudflare R2 & Upstash Redis',
    role: 'Media asset delivery/storage and server-side API rate limiting.',
  },
  {
    tool: 'SMTP / Resend Email Delivery',
    role: 'Transactional confirmation, rejection, schedule update, and admin invitation emails.',
  },
  {
    tool: 'Google Gemini AI (Admin/Coordinator Tools Only)',
    role: 'Used strictly on authorized backend staff workflows (such as roster PDF parsing or grouping). Never used for behavioral profiling or targeted ads.',
  },
  {
    tool: 'YouTube (youtube-nocookie.com), Spotify & Instagram Embeds',
    role: 'External artist media previews on public pages; subject to those providers’ terms when interacted with.',
  },
  {
    tool: 'Browser Storage (No Advertising / Tracking Cookies)',
    role: 'We do not run Google Analytics, Meta Pixel, or ad trackers. Essential browser storage (localStorage, sessionStorage, IndexedDB on gate scanners, and Service Worker cache) is used solely to keep you logged in, preserve form drafts/event cart, remember UI preferences, and support offline pass scanning.',
  },
] as const;

export const PRE_FORM_NOTICE_COPY = {
  brandLine: `${BRAND_NAME} ${BRAND_YEAR} · ${LEGAL_ENTITY.institution}`,
  festivalOnlyShort:
    'Your details (name, email, phone number, college ID) are collected solely for the RICORRENZA college festival and related post-fest activities. Your phone number and data are never shared with or sold to any third party.',
  noRefundShort:
    'Once registration or UPI payment is completed, no refunds and no cancellations are permitted.',
  checkboxLabelDefault:
    'I confirm I am a college participant aged 18+ and agree to the use of my details strictly for the RICORRENZA college festival and fest-related updates as described in the Privacy Policy and Terms & Conditions.',
  checkboxLabelWithPayment:
    'I confirm I am aged 18+, agree to the Privacy Policy and Terms & Conditions (festival-only data use, no third-party sharing), and accept that registrations and payments are strictly non-refundable and non-cancellable once done.',
} as const;
