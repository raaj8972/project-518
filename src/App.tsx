import { SITE_FEATURES } from './constants/siteFeatures';
import React, { useMemo, useState, useEffect, useLayoutEffect, useSyncExternalStore, lazy, PropsWithChildren, ReactElement } from 'react';
console.log('[App.tsx] Module loaded');
import { createBrowserRouter, RouterProvider, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { pendingLandingPath } from './utils/dataScope';
import { HelmetProvider } from 'react-helmet-async';
// components (lazy loaded)
const Navbar = lazy(() => import('./components/Navbar').then(m => ({ default: m.Navbar })));
const Footer = lazy(() => import('./components/Footer').then(m => ({ default: m.Footer })));

import { AuthProvider, useAuth } from './context/AuthContext';
import { StudentEventToolsProvider } from './context/StudentEventToolsContext';
import { StudentAuthProvider } from './context/StudentAuthContext';
import { DataProvider } from './context/DataContext';
import { useCoreData } from './context/CoreDataContext';
import { CombinedDataProvider, useSystemStatus } from './context/CombinedDataProvider';
import { ToastProvider } from './components/ToastProvider';
import { SavingProgressProvider } from './context/SavingProgressContext';
import { ConnectionStatusBanner } from './components/ConnectionStatusBanner';
import { NotificationsPanel } from './components/NotificationsPanel';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineIndicator from './components/OfflineIndicator';
import { NoiseOverlay } from './components/ui/NoiseOverlay';
import { BollywoodThemeOverlay } from './components/ui/BollywoodThemeOverlay';
import { AudioController } from './components/ui/AudioController';

import { SmoothScroll } from './components/ui/SmoothScroll';

import LockedPageGuard from './components/LockedPageGuard';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { SiteSpiderEffects } from './components/ui/spider/SiteSpiderEffects';
import { SpiderWebTransition } from './components/ui/spider/SpiderWebTransition';
import { recordDocumentRoute } from './components/cinematic/documentIntro';
import { FestivalLoadingPreview } from './components/ui/FestivalLoadingPreview';
import { FestivalSceneProvider, useFestivalSceneReadiness } from './components/ui/festival/FestivalSceneReadiness';
import { isPortalRoute, isFestivalRoute } from './utils/portalRoutes';
import { EventCartProvider } from './context/EventCartContext';

// lazy loads
const Home = lazy(() => import('./pages/Home').then(m => ({ default: m.Home }))) as unknown as React.ComponentType<any>;
const CinematicHome = lazy(() => import('./components/cinematic/CinematicHome'));
const Events = lazy(() => import('./pages/Events').then(m => ({ default: (m as any).Events }))) as unknown as React.ComponentType<any>;
const Schedule = lazy(() => import('./pages/Schedule').then(m => ({ default: (m as any).Schedule }))) as unknown as React.ComponentType<any>;
const Gallery = lazy(() => import('./pages/Gallery').then(m => ({ default: (m as any).Gallery }))) as unknown as React.ComponentType<any>;
const HomeBound = lazy(() => import('./pages/HomeBound').then(m => ({ default: (m as any).HomeBound }))) as unknown as React.ComponentType<any>;
const RicoFamily = lazy(() => import('./pages/RicoFamily').then(m => ({ default: (m as any).RicoFamily }))) as unknown as React.ComponentType<any>;
const Sponsors = lazy(() => import('./pages/Sponsors').then(m => ({ default: (m as any).Sponsors }))) as unknown as React.ComponentType<any>;
const Sports = lazy(() => import('./pages/Sports').then(m => ({ default: (m as any).Sports }))) as unknown as React.ComponentType<any>;
const Login = lazy(() => import('./pages/Login').then(m => ({ default: (m as any).Login }))) as unknown as React.ComponentType<any>;
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then(m => ({ default: (m as any).AdminDashboard }))) as unknown as React.ComponentType<any>;
const CoordinatorLogin = lazy(() => import('./pages/CoordinatorLogin').then(m => ({ default: (m as any).CoordinatorLogin }))) as unknown as React.ComponentType<any>;
const CoordinatorDashboard = lazy(() => import('./components/coordinator/CoordinatorDashboard').then(m => ({ default: (m as any).CoordinatorDashboard }))) as unknown as React.ComponentType<any>;
const DashboardLayout = lazy(() => import('./layouts/DashboardLayout')) as unknown as React.ComponentType<any>;
const DashboardGuide = lazy(() => import('./pages/dashboard/Guide'));
const DashboardNotifications = lazy(() => import('./pages/dashboard/Notifications'));
const DashboardOverview = lazy(() => import('./pages/dashboard/Overview')) as unknown as React.ComponentType<any>;
const DashboardAnnouncements = lazy(() => import('./pages/dashboard/Announcements')) as unknown as React.ComponentType<any>;
const DashboardMessages = lazy(() => import('./pages/dashboard/Messages')) as unknown as React.ComponentType<any>;
const DashboardPasses = lazy(() => import('./pages/dashboard/Passes')) as unknown as React.ComponentType<any>;
const DashboardEvents = lazy(() => import('./pages/dashboard/Events')) as unknown as React.ComponentType<any>;
const DashboardSports = lazy(() => import('./pages/dashboard/Sports')) as unknown as React.ComponentType<any>;
const DashboardSettings = lazy(() => import('./pages/dashboard/Settings')) as unknown as React.ComponentType<any>;
const DashboardVibes = lazy(() => import('./pages/dashboard/Vibes')) as unknown as React.ComponentType<any>;
const DashboardSocialFeed = lazy(() => import('./pages/dashboard/SocialFeed')) as unknown as React.ComponentType<any>;
const DashboardCommunity = lazy(() => import('./pages/dashboard/Community')) as unknown as React.ComponentType<any>;
const DashboardActiveEvents = lazy(() => import('./pages/dashboard/ActiveEvents')) as unknown as React.ComponentType<any>;
const DashboardTeams = lazy(() => import('./pages/dashboard/Teams')) as unknown as React.ComponentType<any>;
const StudentLogin = lazy(() => import('./pages/StudentLogin')) as unknown as React.ComponentType<any>;
const CouncilLogin = lazy(() => import('./pages/CouncilLogin').then(m => ({ default: (m as any).default }))) as unknown as React.ComponentType<any>;
const CouncilDashboard = lazy(() => import('./pages/CouncilDashboard').then(m => ({ default: (m as any).default }))) as unknown as React.ComponentType<any>;
const SecurityLogin = lazy(() => import('./pages/SecurityLogin').then(m => ({ default: (m as any).default }))) as unknown as React.ComponentType<any>;
const SecurityDashboard = lazy(() => import('./pages/SecurityDashboard').then(m => ({ default: (m as any).default }))) as unknown as React.ComponentType<any>;
const ComingSoon = lazy(() => import('./pages/ComingSoon').then(m => ({ default: (m as any).ComingSoon }))) as unknown as React.ComponentType<any>;
const NotFound = lazy(() => import('./pages/NotFound').then(m => ({ default: (m as any).NotFound }))) as unknown as React.ComponentType<any>;
const MasterGate = lazy(() => import('./pages/MasterGate').then(m => ({ default: (m as any).MasterGate }))) as unknown as React.ComponentType<any>;
const ForgotPassword = lazy(() => import('./pages/ForgotPassword')) as unknown as React.ComponentType<any>;
const StudentForgotPassword = lazy(() => import('./pages/StudentForgotPassword').then(m => ({ default: m.StudentForgotPassword }))) as unknown as React.ComponentType<any>;
const StudentResetPassword = lazy(() => import('./pages/StudentResetPassword').then(m => ({ default: m.StudentResetPassword }))) as unknown as React.ComponentType<any>;
const AcceptAdminInvite = lazy(() => import('./pages/AcceptAdminInvite'));
const ResetPassword = lazy(() => import('./pages/ResetPassword')) as unknown as React.ComponentType<any>;
const CRLogin = lazy(() => import('./pages/CRLogin').then(m => ({ default: m.CRLogin }))) as unknown as React.ComponentType<any>;
const CRDashboard = lazy(() => import('./pages/CRDashboard').then(m => ({ default: m.CRDashboard }))) as unknown as React.ComponentType<any>;
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions'));

// Minimal Error Boundary
class RouteErrorBoundary extends React.Component<PropsWithChildren<{}>, { hasError: boolean; message?: string; isChunkError?: boolean }> {
  constructor(props: PropsWithChildren<{}>) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error: any) {
    const msg = error?.message || 'Something went wrong.';
    const isChunkError = msg.includes('Failed to fetch dynamically imported module') || msg.includes('network');
    return { hasError: true, message: msg, isChunkError };
  }
  render() {
    if (this.state.hasError) {
      if (this.state.isChunkError || !navigator.onLine) {
        return (
          <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-[#0a0a0a] text-white">
            <h2 className="text-2xl font-bold mb-2">Network Error</h2>
            <p className="text-gray-400 mb-6">Check your connection and try again.</p>
            <button onClick={() => window.location.reload()} className="px-6 py-2 bg-red-600 text-white rounded-lg">Try Again</button>
          </div>
        );
      }
      return <div className="flex items-center justify-center py-24 text-red-600">{this.state.message}</div>;
    }
    return this.props.children as ReactElement;
  }
}

const AppShell: React.FC = () => {
  const location = useLocation();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { user } = useAuth();
  const core = useCoreData();
  const { setSettled } = useFestivalSceneReadiness();
  useSystemStatus();
  const [msg, setMsg] = useState<string | null>(null);

  const isAdminOrOwner = useMemo(() => ['owner', 'admin'].includes(user?.user_metadata?.role), [user]);


  useEffect(() => {
    const handleRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason?.message || String(e.reason);
      if (reason.toLowerCase().includes('abort')) return;
      console.error('Unhandled Rejection:', reason);
      if (isAdminOrOwner) setMsg(reason);
    };
    window.addEventListener('unhandledrejection', handleRejection);
    return () => window.removeEventListener('unhandledrejection', handleRejection);
  }, [isAdminOrOwner]);



  const prevPathname = React.useRef(location.pathname);
  useEffect(() => {
    document.body.style.overflow = '';
    document.body.classList.remove('dg-scroll-lock');
    if (prevPathname.current !== location.pathname) {
      prevPathname.current = location.pathname;
      if (!location.hash) {
        window.dispatchEvent(new CustomEvent('rico:scroll-to', { detail: { top: 0 } }));
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    }
  }, [location.pathname, location.hash]);

  const gateActive = useMemo(() => {
    if (core.siteSettings?.site_closed) return true;
    if (!core.siteSettings?.coming_soon_enabled) return false;
    const untilStr = core.siteSettings?.coming_soon_until as any;
    if (!untilStr) return true;
    return Date.now() < new Date(untilStr).getTime();
  }, [core.siteSettings]);

  const isAdminRoute = location.pathname.startsWith('/admin');
  const isLoginRoute = location.pathname === '/login';
  const isStudentLoginRoute = location.pathname.startsWith('/student/login') || 
                               location.pathname.startsWith('/student/forgot-password') || 
                               location.pathname.startsWith('/student/reset-password');
  const isDashboardRoute = location.pathname.startsWith('/dashboard');
  const isStaffRoute = ['/coordinator', '/cr/', '/security-', '/sports-admin', '/forgot-password', '/reset-password', '/master-node-access'].some(path => location.pathname.startsWith(path));
  const isLegalRoute = ['/privacy-policy', '/privacy', '/terms', '/terms-and-conditions', '/refund-policy'].includes(location.pathname.toLowerCase());

  const landingPath = pendingLandingPath(location.pathname, (core.siteSettings as any)?.default_landing_page, isAdminOrOwner);
  useEffect(() => {
    if (core.isLoaded && gateActive && !isAdminOrOwner) setSettled(true);
  }, [core.isLoaded, gateActive, isAdminOrOwner, setSettled]);
  useEffect(() => {
    if (!core.isLoaded || !landingPath) return;
    try { sessionStorage.setItem('rico_landed', 'true'); } catch { /* Optional browser storage. */ }
    navigate(landingPath, { replace: true });
  }, [core.isLoaded, landingPath, navigate]);

  // Dynamic Favicon Update: Automatically syncs the browser favicon with the branded logo
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const hs = core.homepageSettings as any;
    const logoUrl = hs?.brand_logo_url;
    if (!logoUrl) return;

    // Build the versioned URL for cache-busting
    const ver = hs?.updated_at || Date.now();
    const finalUrl = logoUrl.includes('?') 
      ? `${logoUrl}&v=${ver}` 
      : `${logoUrl}?v=${ver}`;

    // Update all relevant favicon links in the head
    const faviconSelectors = [
      'link[rel="icon"]',
      'link[rel="shortcut icon"]',
      'link[rel="apple-touch-icon"]'
    ];

    faviconSelectors.forEach(selector => {
      const links = document.querySelectorAll(selector);
      links.forEach(link => {
        link.setAttribute('href', finalUrl);
      });
    });

    console.log('[App] Favicon updated to:', finalUrl);
  }, [core.homepageSettings?.brand_logo_url, (core.homepageSettings as any)?.updated_at]);

  return (
    <RouteErrorBoundary>
      <div className={`min-h-screen bg-[#0a0a0a]${isFestivalRoute(location.pathname) ? ' festival-site-shell' : ''}`}>
        <SpiderWebTransition enabled={theme === 'spiderman' && core.isLoaded && isFestivalRoute(location.pathname)} />
        <NoiseOverlay />
        <BollywoodThemeOverlay />
        <AudioController />
        
        {msg && isAdminOrOwner && (
          <div className="fixed top-0 inset-x-0 z-[10000] bg-rose-600/95 text-white text-sm px-4 py-2 flex justify-between">
            <span>{msg}</span>
            <button onClick={() => setMsg(null)} className="ml-4 underline">Dismiss</button>
          </div>
        )}

        {gateActive && isAdminOrOwner && (
          <div className="fixed top-0 inset-x-0 z-[10001] bg-amber-500 text-black text-[10px] font-black uppercase tracking-[0.2em] py-1 text-center shadow-lg border-b border-amber-400/50 flex items-center justify-center gap-4 select-none pointer-events-none">
            <span className="animate-pulse">●</span> 
            PUBLIC ACCESS DISABLED — SITE-WIDE MAINTENANCE MODE ACTIVE
            <span className="animate-pulse">●</span>
          </div>
        )}
        
        <ConnectionStatusBanner />
        <NotificationsPanel />
        <React.Suspense fallback={<div className="h-20 bg-[#0a0a0a]" />}>
          <Navbar />
        </React.Suspense>

        
        <main id="main-content" className={`relative${!isPortalRoute(location.pathname) ? ' festival-public-content' : ''}`}>
          {(!core.isLoaded && !isStaffRoute && !isAdminRoute && !isLoginRoute && !isStudentLoginRoute && !isDashboardRoute && !isLegalRoute) || landingPath ? (theme === 'spiderman' ? <FestivalLoadingPreview /> : null) : gateActive && !isStaffRoute && !isAdminRoute && !isLoginRoute && !isStudentLoginRoute && !isDashboardRoute && !isLegalRoute && !isAdminOrOwner ? (
            <React.Suspense fallback={<div className="min-h-screen" />}><ComingSoon /></React.Suspense>
          ) : (
            <Outlet />
          )}
        </main>
        
        <React.Suspense fallback={<div className="h-64 bg-[#0a0a0a]" />}>
          <Footer />
        </React.Suspense>

      </div>
    </RouteErrorBoundary>
  );
};


const InnerRouter: React.FC = () => {
  const router = useMemo(() => createBrowserRouter([
    {
      path: '/',
      element: <AppShell />,
      children: [
        { index: true, element: <React.Suspense fallback={<FestivalLoadingPreview />}><LockedPageGuard pageKey="home"><CinematicHome><Home /></CinematicHome></LockedPageGuard></React.Suspense> },
        { path: 'events', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="events"><Events /></LockedPageGuard></React.Suspense> },
        { path: 'schedule', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="schedule"><Schedule /></LockedPageGuard></React.Suspense> },
        { path: 'gallery', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="gallery"><Gallery /></LockedPageGuard></React.Suspense> },
        { path: 'home-bound', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="home-bound"><HomeBound /></LockedPageGuard></React.Suspense> },
        { path: 'rico-family', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="rico-family"><RicoFamily /></LockedPageGuard></React.Suspense> },
        { path: 'sponsors', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="sponsors"><Sponsors /></LockedPageGuard></React.Suspense> },
        { path: 'sports', element: SITE_FEATURES.sports ? <React.Suspense fallback={<div className="p-8">Loading…</div>}><LockedPageGuard pageKey="sports"><Sports /></LockedPageGuard></React.Suspense> : <Navigate to="/" replace /> },
        { path: 'login', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><Login /></React.Suspense> },
        { path: 'student/login', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><StudentLogin /></React.Suspense> },
        { 
          path: 'dashboard', 
          element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><DashboardLayout /></React.Suspense>,
          children: [
            { index: true, element: <React.Suspense fallback={null}><DashboardOverview /></React.Suspense> },
            { path: 'guide', element: <React.Suspense fallback={null}><DashboardGuide /></React.Suspense> },
            { path: 'notifications', element: <React.Suspense fallback={null}><DashboardNotifications /></React.Suspense> },
            { path: 'announcements', element: <React.Suspense fallback={null}><DashboardAnnouncements /></React.Suspense> },
            { path: 'messages', element: <React.Suspense fallback={null}><DashboardMessages /></React.Suspense> },
            { path: 'passes', element: <React.Suspense fallback={null}><DashboardPasses /></React.Suspense> },
            { path: 'events', element: <React.Suspense fallback={null}><DashboardEvents /></React.Suspense> },
            { path: 'sports', element: SITE_FEATURES.sports ? <React.Suspense fallback={null}><DashboardSports /></React.Suspense> : <Navigate to="/dashboard" replace /> },
            { path: 'vibes', element: <React.Suspense fallback={null}><DashboardVibes /></React.Suspense> },
            { path: 'socialfeed', element: <React.Suspense fallback={null}><DashboardSocialFeed /></React.Suspense> },
            { path: 'community', element: <React.Suspense fallback={null}><DashboardCommunity /></React.Suspense> },
            { path: 'active-events', element: <React.Suspense fallback={null}><DashboardActiveEvents /></React.Suspense> },
            { path: 'teams', element: <React.Suspense fallback={null}><DashboardTeams /></React.Suspense> },
            { path: 'settings', element: <React.Suspense fallback={null}><DashboardSettings /></React.Suspense> },
          ]
        },
        { path: 'coordinator', element: <React.Suspense fallback={null}><CoordinatorLogin /></React.Suspense> },
        { path: 'coordinator/dashboard', element: <React.Suspense fallback={null}><CoordinatorDashboard /></React.Suspense> },
        { path: 'cr/login', element: <React.Suspense fallback={null}><CRLogin /></React.Suspense> },
        { path: 'cr/dashboard', element: <React.Suspense fallback={null}><CRDashboard /></React.Suspense> },
        { path: 'admin/*', element: <React.Suspense fallback={null}><AdminDashboard /></React.Suspense> },
        { path: 'sports-admin', element: <Navigate to="/login" replace /> },
        { path: 'security-login', element: <React.Suspense fallback={null}><SecurityLogin /></React.Suspense> },
        { path: 'security-dashboard', element: <React.Suspense fallback={null}><SecurityDashboard /></React.Suspense> },
        { path: 'health', element: <React.Suspense fallback={<FestivalLoadingPreview />}><LockedPageGuard pageKey="home"><CinematicHome><Home /></CinematicHome></LockedPageGuard></React.Suspense> },
        { path: 'master-node-access', element: <React.Suspense fallback={null}><MasterGate /></React.Suspense> },
        { path: 'forgot-password', element: <React.Suspense fallback={null}><ForgotPassword /></React.Suspense> },
        { path: 'student/forgot-password', element: <React.Suspense fallback={null}><StudentForgotPassword /></React.Suspense> },
        { path: 'student/reset-password', element: <React.Suspense fallback={null}><StudentResetPassword /></React.Suspense> },
        { path: 'reset-password', element: <React.Suspense fallback={null}><ResetPassword /></React.Suspense> },
        { path: 'privacy-policy', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><PrivacyPolicy /></React.Suspense> },
        { path: 'privacy', element: <Navigate to="/privacy-policy" replace /> },
        { path: 'terms', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><TermsAndConditions /></React.Suspense> },
        { path: 'terms-and-conditions', element: <Navigate to="/terms" replace /> },
        { path: 'refund-policy', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><TermsAndConditions focusSection="refund" /></React.Suspense> },
        { path: '*', element: <React.Suspense fallback={<div className="p-8">Loading…</div>}><NotFound /></React.Suspense> }
      ]
    },
    { path: 'accept-admin-invite', element: <React.Suspense fallback={null}><AcceptAdminInvite /></React.Suspense> },
    { path: 'council', element: <React.Suspense fallback={null}><CouncilLogin /></React.Suspense> },
    { path: 'council-dashboard', element: <React.Suspense fallback={null}><CouncilDashboard /></React.Suspense> }
  ], {
    future: { v7_startTransition: true, v7_relativeSplatPath: true }
  } as any), []);

  const { isReady, setPathname } = useSystemStatus();
  const { theme } = useTheme();
  useEffect(() => router.subscribe(state => setPathname(state.location.pathname)), [router, setPathname]);

  // Subscribe to the router so entering a portal unmounts effects immediately on navigation.
  const pathname = useSyncExternalStore(router.subscribe, () => router.state.location.pathname);
  const isDashboardOrPortal = isPortalRoute(pathname);
  useLayoutEffect(() => {
    recordDocumentRoute(pathname);
    const scope = isFestivalRoute(pathname) ? 'festival' : 'staff';
    document.documentElement.dataset.festivalScope = scope;
    document.body.dataset.festivalScope = scope;
    return () => {
      delete document.documentElement.dataset.festivalScope;
      delete document.body.dataset.festivalScope;
    };
  }, [pathname]);

  const actuallyShowLoader = !isDashboardOrPortal && !isReady;

  return (
    <>
      <FestivalSceneProvider required={(pathname === '/' || pathname === '/health') && theme === 'spiderman'}>
        <SiteSpiderEffects pathname={pathname} theme={theme} isReady={isReady} />
        {actuallyShowLoader && theme !== 'spiderman' && (
          <div role="progressbar" aria-label="Loading" className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0a0a0a]">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-400/20 border-t-cyan-400" />
          </div>
        )}
        <RouterProvider router={router} />
      </FestivalSceneProvider>
    </>
  );
};

export default function App() {

  return (
    <ErrorBoundary>
      <AuthProvider>
        <StudentAuthProvider>
        <StudentEventToolsProvider>
          <EventCartProvider>
          <CombinedDataProvider>
            <DataProvider>

              <ToastProvider>
                <SavingProgressProvider>
                  <HelmetProvider>
                    <ThemeProvider>
                    <OfflineIndicator />
                    <SmoothScroll>
                      <InnerRouter />
                    </SmoothScroll>
                    </ThemeProvider>
                  </HelmetProvider>
                </SavingProgressProvider>
              </ToastProvider>
            </DataProvider>
          </CombinedDataProvider>
          </EventCartProvider>
        </StudentEventToolsProvider>
        </StudentAuthProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
