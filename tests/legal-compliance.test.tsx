// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrivacyPolicy } from '../src/pages/PrivacyPolicy';
import { TermsAndConditions } from '../src/pages/TermsAndConditions';
import { Footer } from '../src/components/Footer';
import StudentDashboardShell from '../src/components/dashboard/StudentDashboardShell';
import StudentLogin from '../src/pages/StudentLogin';
import { PaymentStep } from '../src/components/PaymentStep';
import Settings from '../src/pages/dashboard/Settings';
import ActiveEvents from '../src/pages/dashboard/ActiveEvents';
import { AuditionModal } from '../src/components/AuditionModal';
import { MembershipModal } from '../src/components/MembershipModal';
import { AnnualSportsRegistrationModal } from '../src/components/AnnualSportsRegistrationModal';
import SponsorshipContact from '../src/components/Sponsors/SponsorshipContact';

const mocks = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
  addAudition: vi.fn(),
  addMembership: vi.fn(),
  addAnnualRegistration: vi.fn(),
  paymentInsert: vi.fn(),
  cancelRpc: vi.fn(),
  supabaseFrom: vi.fn(),
  isAuthenticated: false,
  user: { id: 'stu-1', email: 'student@iqcity.test' },
  profile: {
    id: 'stu-1',
    full_name: 'Aarav Sen',
    phone: '9876543210',
    batch: '2024',
    college: 'IQ City Medical College',
    is_approved: true,
  },
}));

vi.mock('../src/components/SEO', () => ({ SEO: () => null }));
vi.mock('../src/context/DataContext', () => {
  const data = {
    homepageSettings: null,
    socialMediaSettings: {},
    addAudition: mocks.addAudition,
    addMembership: mocks.addMembership,
    coreCommittees: [{ id: 'tech', name: 'Tech Committee' }],
    siteSettings: { registration_participant_types: ['1st Year', '2nd Year'] },
  };
  return { useData: () => data };
});
vi.mock('../src/context/CoreDataContext', () => {
  const coreData = { homepageSettings: null, siteSettings: {} };
  return {
    useOptionalCoreData: () => coreData,
    useCoreData: () => coreData,
  };
});
vi.mock('../src/context/StudentAuthContext', () => ({
  useStudentAuth: () => ({
    user: mocks.user,
    profile: mocks.profile,
    isAuthenticated: mocks.isAuthenticated,
    isProfileComplete: false,
    isApproved: false,
    loading: false,
    signInWithGoogle: mocks.signInWithGoogle,
    signOut: mocks.signOut,
  }),
}));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock('../src/context/AnnualSportsContext', () => {
  const sportsData = {
    annualEvents: [{ id: 'sp-1', title: 'Cricket', team_min_members: 1, team_max_members: 11, payment_enabled: true }],
    annualRegistrations: [],
    addAnnualRegistration: mocks.addAnnualRegistration,
  };
  return { useAnnualSports: () => sportsData };
});
vi.mock('../src/components/dashboard/StudentDashboardTour', () => ({ default: () => null }));
vi.mock('../src/components/CartDrawer', () => ({ CartButton: () => null }));
vi.mock('../src/components/dashboard/CollegeIdentityCard', () => ({ default: () => null }));
vi.mock('../src/components/ImageCropper', () => ({ ImageCropper: () => null }));
vi.mock('../src/components/shared/EventWhatsAppGroup', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/ProfileModal', () => ({ default: () => null }));
vi.mock('../src/services/studentRewards', () => ({ getStudentScoreboard: vi.fn().mockResolvedValue({ students: [] }) }));
vi.mock('../src/services/rankingData', () => ({ subscribeRankingData: vi.fn().mockReturnValue(() => {}) }));
vi.mock('../src/lib/sponsorIconCatalog', () => ({ SponsorIconCatalog: {} }));
vi.mock('../src/utils/sportBranding', () => ({ getSportTheme: () => ({ gradient: '', primary: '' }) }));
vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('react-hot-toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../src/lib/supabase', () => ({
  supabase: {
    rpc: mocks.cancelRpc,
    from: mocks.supabaseFrom,
  },
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  localStorage.clear();
  if (typeof HTMLDialogElement !== 'undefined') {
    HTMLDialogElement.prototype.showModal ??= vi.fn();
    HTMLDialogElement.prototype.close ??= vi.fn();
  }
  Element.prototype.scrollIntoView ??= vi.fn();
  mocks.isAuthenticated = false;
  mocks.paymentInsert.mockResolvedValue({ error: null });
  mocks.addAudition.mockResolvedValue({});
  mocks.addMembership.mockResolvedValue({});
  mocks.addAnnualRegistration.mockResolvedValue({ id: 'ann-1' });
  mocks.cancelRpc.mockResolvedValue({ error: null });
  mocks.supabaseFrom.mockImplementation((table: string) => {
    if (table === 'payment_submissions') {
      return {
        insert: mocks.paymentInsert,
        select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
      };
    }
    const q: any = {
      select: () => q,
      eq: () => q,
      in: () => q,
      order: () => q,
      then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return q;
  });

  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function renderNode(node: React.ReactNode, initialPath = '/') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[initialPath]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        {node}
      </MemoryRouter>,
    );
  });
}

describe('Legal & Privacy Compliance', () => {
  it('publishes itemized data inventory, festival-only & zero-sharing promise, and grievance contact on Privacy Policy', async () => {
    await renderNode(<PrivacyPolicy />, '/privacy-policy');
    const text = host.textContent || '';
    expect(text).toContain('Privacy Policy');
    expect(text).toContain('strictly to organise');
    expect(text).toContain('college festival');
    expect(text).toContain('post-fest');
    expect(text).toMatch(/never sold/i);
    expect(text).toContain('phone');
    expect(text).toContain('IQMG');
    expect(text).toContain('ricorrenza.theiqcityfestival@gmail.com');
    expect(text).toContain('Response Time');
    expect(text).not.toContain('Verifiable Parental Consent');
  });

  it('publishes strict No Refund & No Cancellation once done and 18+ college fest scope in Terms & Refund pages', async () => {
    await renderNode(<TermsAndConditions focusSection="refund" />, '/refund-policy');
    const text = host.textContent || '';
    expect(text).toContain('Terms & Conditions');
    expect(text).toContain('Refund & Cancellation Policy');
    expect(text).toContain('cannot be cancelled or refunded');
    expect(text).toContain('18+');
    expect(text).toContain('ricorrenza.theiqcityfestival@gmail.com');
  });

  it('exposes Privacy Policy, Terms, and No-Refund links in Footer and StudentDashboardShell', async () => {
    await renderNode(<Footer />, '/');
    expect(host.querySelector('a[href="/privacy-policy"]')).toBeTruthy();
    expect(host.querySelector('a[href="/terms"]')).toBeTruthy();
    expect(host.querySelector('a[href="/refund-policy"]')).toBeTruthy();
    expect(host.textContent).toContain('ricorrenza.theiqcityfestival@gmail.com');

    await renderNode(
      <StudentDashboardShell
        studentId="stu-1"
        profile={{ full_name: 'Aarav', avatar_url: null, batch: '2024' }}
        xpData={null}
        pendingInvitesCount={0}
        signOut={vi.fn()}
      >
        <div>Body</div>
      </StudentDashboardShell>,
      '/dashboard',
    );
    expect(host.querySelector('.sd-footer a[href="/privacy-policy"]')).toBeTruthy();
    expect(host.querySelector('.sd-footer a[href="/terms"]')).toBeTruthy();
  });

  it('shows non-blocking Privacy & Terms links on StudentLogin so existing accounts sign in smoothly', async () => {
    await renderNode(<StudentLogin />, '/student/login');
    expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(host.querySelector('a[href="/privacy-policy"]')).toBeTruthy();
    expect(host.querySelector('a[href="/terms"]')).toBeTruthy();

    const googleBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('LOGIN WITH GOOGLE'),
    )!;
    await act(async () => {
      googleBtn.click();
    });
    expect(mocks.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('navigates cleanly across Footer, StudentLogin, PrivacyPolicy, Terms, RefundPolicy, and Back to RICORRENZA links', async () => {
    function RouteProbe() {
      const loc = useLocation();
      return <output data-testid="loc">{loc.pathname}</output>;
    }

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/student/login']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <RouteProbe />
          <Routes>
            <Route path="/" element={<Footer />} />
            <Route path="/student/login" element={<StudentLogin />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsAndConditions />} />
            <Route path="/refund-policy" element={<TermsAndConditions focusSection="refund" />} />
          </Routes>
        </MemoryRouter>,
      );
    });

    await act(async () => {
      host.querySelector<HTMLAnchorElement>('a[href="/privacy-policy"]')!.click();
    });
    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/privacy-policy');
    expect(host.querySelector('h1')?.textContent).toContain('Privacy Policy');

    await act(async () => {
      host.querySelector<HTMLAnchorElement>('.legal-page__nav a[href="/terms"]')!.click();
    });
    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/terms');
    expect(host.querySelector('h1')?.textContent).toContain('Terms & Conditions');

    await act(async () => {
      host.querySelector<HTMLAnchorElement>('.legal-page__back')!.click();
    });
    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/');
    expect(host.querySelector('a[href="/refund-policy"]')).toBeTruthy();

    await act(async () => {
      host.querySelector<HTMLAnchorElement>('a[href="/refund-policy"]')!.click();
    });
    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/refund-policy');
    expect(host.textContent).toContain('Refund & Cancellation Policy');
  });

  it('gates PaymentStep UTR submission behind unticked no-refund & festival data consent', async () => {
    const onSuccess = vi.fn();
    await renderNode(
      <PaymentStep
        eventId="1"
        eventTitle="Concert Night"
        registrationId="reg-1"
        upiId="coord@upi"
        upiName="Coord"
        amount={200}
        userId="stu-1"
        onSuccess={onSuccess}
      />,
    );

    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(checkbox.checked).toBe(false);
    expect(host.textContent).toContain('no refunds or cancellations');

    const utrInput = host.querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(utrInput, 'UTR99887766');
      utrInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const submitBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Submit UTR'),
    )!;
    await act(async () => {
      submitBtn.click();
    });
    expect(mocks.paymentInsert).not.toHaveBeenCalled();

    await act(async () => {
      checkbox.click();
    });
    await act(async () => {
      submitBtn.click();
    });
    expect(mocks.paymentInsert).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('blocks unticked consent on AuditionModal, MembershipModal, and AnnualSportsRegistrationModal', async () => {
    await renderNode(<AuditionModal isOpen={true} onClose={vi.fn()} />);
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    const submitAudition = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => {
      submitAudition.click();
    });
    expect(mocks.addAudition).not.toHaveBeenCalled();

    await renderNode(<MembershipModal isOpen={true} onClose={vi.fn()} />);
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    const submitMem = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => {
      submitMem.click();
    });
    expect(mocks.addMembership).not.toHaveBeenCalled();

    await renderNode(
      <AnnualSportsRegistrationModal
        isOpen={true}
        onClose={vi.fn()}
        registrationTargetId="sp-1"
        registrationTargetTitle="Cricket"
      />,
    );
    const sportsCheckbox = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(sportsCheckbox).toBeTruthy();
    expect(sportsCheckbox.checked).toBe(false);
    const submitSports = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Confirm Registration'),
    )!;
    await act(async () => {
      submitSports.click();
    });
    expect(mocks.addAnnualRegistration).not.toHaveBeenCalled();
  });

  it('displays festival-only notice in Settings without adding a consent-withdrawal UI', async () => {
    const ctx = {
      user: { id: 'stu-1', email: 'student@iqcity.test' },
      profile: { full_name: 'Aarav Sen', phone: '9876543210', batch: '2024', college: 'IQ City' },
      updateProfile: vi.fn().mockResolvedValue({ error: null }),
      refreshProfile: vi.fn(),
      batchOptions: ['2024'],
      showCollege: false,
      handlePhotoUpload: vi.fn(),
      handleCropComplete: vi.fn(),
      uploadingPhoto: false,
    };
    await act(async () => {
      root.render(
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route element={<Outlet context={ctx} />}>
              <Route path="/" element={<Settings />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      );
    });
    const text = host.textContent || '';
    expect(text).toContain('Privacy Policy');
    expect(text).toContain('Terms');
    expect(text).toContain('No-Refund Policy');
    expect(text).not.toContain('Withdraw Consent');
    expect(text).not.toContain('Delete Account');
  });

  it('hides Cancel button on ActiveEvents once payment UTR is submitted', async () => {
    mocks.supabaseFrom.mockImplementation((table: string) => {
      if (table === 'payment_submissions') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [{ registration_id: 'reg-paid', utr_number: 'UTR123456', verified_at: null }],
                error: null,
              }),
          }),
        };
      }
      const q: any = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return q;
    });

    const ctx = {
      registrations: [
        {
          id: 'reg-paid',
          event_id: 'ev-paid',
          event_title: 'DJ Night',
          status: 'payment_submitted',
          is_active: false,
          event: { id: 'ev-paid', title: 'DJ Night', payment_enabled: true, payment_amount: 500 },
        },
        {
          id: 'reg-unpaid',
          event_id: 'ev-free',
          event_title: 'Quiz',
          status: 'pending',
          is_active: false,
          event: { id: 'ev-free', title: 'Quiz', payment_enabled: false },
        },
      ],
      dataLoading: false,
      fetchUserRegistrations: vi.fn(),
    };

    await act(async () => {
      root.render(
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route element={<Outlet context={ctx} />}>
              <Route path="/" element={<ActiveEvents />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(host.textContent).toContain('No Refund / No Cancel');
    const cancelButtons = [...host.querySelectorAll<HTMLButtonElement>('button')].filter(
      (b) => b.textContent?.trim() === 'Cancel',
    );
    expect(cancelButtons).toHaveLength(1);
  });

  it('uses official festival contact instead of dummy placeholder email or phone in SponsorshipContact', async () => {
    await renderNode(
      <SponsorshipContact
        sponsorshipSettings={{}}
        enabledContactSections={[]}
        brandName="RICORRENZA"
        brandYear="2026"
        onBrochureDownload={vi.fn()}
      />,
    );
    const text = host.textContent || '';
    expect(text).toContain('ricorrenza.theiqcityfestival@gmail.com');
    expect(text).not.toContain('college.edu');
    expect(text).not.toContain('+91 98765 43210');
  });
});
