import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { SEO } from '../components/SEO';
import { BRAND_NAME, BRAND_YEAR } from '../constants/brand';
import {
  FESTIVAL_ONLY_DATA_PROMISE,
  GRIEVANCE_OFFICER,
  LEGAL_ENTITY,
  LEGAL_LAST_UPDATED,
  REFUND_CANCELLATION_POLICY,
} from '../constants/legal';
import '../styles/LegalPages.css';

export const TermsAndConditions: React.FC<{ focusSection?: 'refund' }> = ({ focusSection }) => {
  const { pathname, hash } = useLocation();
  const isRefundView = focusSection === 'refund' || pathname === '/refund-policy' || hash === '#refund-policy';

  useEffect(() => {
    if (!isRefundView) return;
    const raf = requestAnimationFrame(() => {
      document.getElementById('refund-policy')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
  }, [isRefundView]);

  return (
    <div className="legal-page">
      <SEO
        title={isRefundView ? 'No-Refund & Cancellation Policy' : 'Terms & Conditions'}
        description={`Official Terms & Conditions, No-Refund and Cancellation Policy, and Grievance Contact for ${BRAND_NAME} ${BRAND_YEAR} at ${LEGAL_ENTITY.institution}.`}
        canonical={`${LEGAL_ENTITY.website}${isRefundView ? '/refund-policy' : '/terms'}`}
      />

      <article className="legal-page__container" aria-labelledby="terms-page-title">
        <Link className="legal-page__back" to="/">
          <ArrowLeftIcon aria-hidden="true" /> Back to {BRAND_NAME}
        </Link>

        <header className="legal-page__header">
          <p className="legal-page__eyebrow">
            {BRAND_NAME} {BRAND_YEAR} · {LEGAL_ENTITY.institution}
          </p>
          <h1 id="terms-page-title">Terms &amp; Conditions</h1>
          <p className="legal-page__meta">
            Last updated: {LEGAL_LAST_UPDATED} · Governing rules for {LEGAL_ENTITY.website}, event
            registrations, UPI fees, passes, and community participation.
          </p>
          <nav className="legal-page__nav" aria-label="Legal documents">
            <Link to="/privacy-policy">Privacy Policy</Link>
            <Link to="/terms" aria-current={!isRefundView ? 'page' : undefined}>
              Terms &amp; Conditions
            </Link>
            <Link to="/refund-policy" aria-current={isRefundView ? 'page' : undefined}>
              No-Refund &amp; Cancellation Policy
            </Link>
          </nav>
        </header>

        <section
          id="refund-policy"
          className="legal-callout is-warning"
          aria-labelledby="refund-policy-title"
        >
          <h2 id="refund-policy-title">{REFUND_CANCELLATION_POLICY.headline}</h2>
          <p>{REFUND_CANCELLATION_POLICY.summary}</p>
        </section>

        <section className="legal-section" aria-labelledby="eligibility-heading">
          <h2 id="eligibility-heading">1. Organizer Identity &amp; Eligibility (18+ College Portal)</h2>
          <p>
            This platform is operated by the <strong>{LEGAL_ENTITY.name}</strong> at{' '}
            <strong>{LEGAL_ENTITY.location}</strong>. Event registrations and student portal access
            are intended exclusively for college students and adult participants aged <strong>18 years
            or older</strong>, verified via college IQMG numbers and authorized admin/Batch CR review.
          </p>
          <p>{FESTIVAL_ONLY_DATA_PROMISE.summary}</p>
        </section>

        <section className="legal-section" aria-labelledby="responsibilities-heading">
          <h2 id="responsibilities-heading">2. User Responsibilities</h2>
          <ul>
            <li>
              <strong>Accurate identity:</strong> You must provide your real full name, valid phone
              number, batch/year, and your own genuine college IQMG number. Impersonation or claiming
              another student&apos;s IQMG ID is prohibited and will result in account rejection or
              suspension.
            </li>
            <li>
              <strong>Event rules &amp; schedule:</strong> Participants must read individual event
              rulebooks, eligibility quotas, and schedule timings before registering. Team captains
              must ensure all teammates accept invitations inside My Teams prior to checkout.
            </li>
            <li>
              <strong>Community &amp; Shoutouts conduct:</strong> Shoutouts, team names, and support
              messages must remain respectful and free of harassment, hate speech, spam, or
              impersonation. Organizing committee moderators may remove violating entries.
            </li>
            <li>
              <strong>Gate entry passes:</strong> QR entry passes issued in your dashboard are
              personal and valid only for the approved participant and assigned event date.
            </li>
          </ul>
        </section>

        <section className="legal-section" aria-labelledby="payment-terms-heading">
          <h2 id="payment-terms-heading">3. Payment Terms, Refunds, Cancellations &amp; Delivery</h2>
          <h3>Payment Verification (UPI &amp; UTR)</h3>
          <p>
            Paid festival events display the exact registration fee in Indian Rupees (INR) and the
            designated coordinator UPI ID / QR code. After completing the UPI transfer, you must submit
            the genuine UTR / Transaction Reference Number for coordinator verification.
          </p>
          <h3>Refund &amp; Cancellation Policy</h3>
          <ul>
            {REFUND_CANCELLATION_POLICY.details.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <h3>Delivery of Registration Confirmation &amp; Digital Entry Passes</h3>
          <p>
            No physical shipping applies. Once your registration and payment (if applicable) are
            verified by the event coordinator, your registration status updates in your Student
            Dashboard and your digital QR entry pass becomes available under{' '}
            <Link to="/dashboard/passes">Entry Pass</Link> and via email confirmation.
          </p>
        </section>

        <section className="legal-section" aria-labelledby="event-changes-heading">
          <h2 id="event-changes-heading">4. Festival Schedule Changes &amp; Limitation of Liability</h2>
          <p>
            The {LEGAL_ENTITY.name} reserves the right to adjust event venues, round formats, batch
            quotas, or timings when operationally required. Official updates are published on the
            festival Schedule, Notice Board, and via email notifications.
          </p>
        </section>

        <section className="legal-section" aria-labelledby="grievance-heading">
          <h2 id="grievance-heading">5. Business Details &amp; Grievance Redressal Contact</h2>
          <p>
            For any complaints, payment verification disputes, data privacy requests, or policy
            questions, reach out using the official grievance contact details below:
          </p>
          <div className="legal-contact-grid">
            <div className="legal-contact-card">
              <strong>Organizing Body</strong>
              <p>{LEGAL_ENTITY.name}</p>
            </div>
            <div className="legal-contact-card">
              <strong>Grievance Contact</strong>
              <p>{GRIEVANCE_OFFICER.designation}</p>
            </div>
            <div className="legal-contact-card">
              <strong>Grievance Email</strong>
              <a href={`mailto:${GRIEVANCE_OFFICER.email}`}>{GRIEVANCE_OFFICER.email}</a>
            </div>
            <div className="legal-contact-card">
              <strong>Response SLA</strong>
              <p>{GRIEVANCE_OFFICER.responseTime}</p>
            </div>
            <div className="legal-contact-card">
              <strong>Campus Address</strong>
              <p>{LEGAL_ENTITY.location}</p>
            </div>
          </div>
        </section>
      </article>
    </div>
  );
};

export default TermsAndConditions;
