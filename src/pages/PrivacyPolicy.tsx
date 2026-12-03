import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { SEO } from '../components/SEO';
import { BRAND_NAME, BRAND_YEAR } from '../constants/brand';
import {
  DATA_COLLECTION_INVENTORY,
  FESTIVAL_ONLY_DATA_PROMISE,
  GRIEVANCE_OFFICER,
  LEGAL_ENTITY,
  LEGAL_LAST_UPDATED,
  THIRD_PARTY_AND_STORAGE_DISCLOSURES,
} from '../constants/legal';
import '../styles/LegalPages.css';

export const PrivacyPolicy: React.FC = () => {
  return (
    <div className="legal-page">
      <SEO
        title="Privacy Policy"
        description={`Privacy Policy for ${BRAND_NAME} ${BRAND_YEAR} at ${LEGAL_ENTITY.institution}. How your personal data is collected, protected, and used strictly for the college festival.`}
        canonical={`${LEGAL_ENTITY.website}/privacy-policy`}
      />

      <article className="legal-page__container" aria-labelledby="privacy-policy-title">
        <Link className="legal-page__back" to="/">
          <ArrowLeftIcon aria-hidden="true" /> Back to {BRAND_NAME}
        </Link>

        <header className="legal-page__header">
          <p className="legal-page__eyebrow">
            {BRAND_NAME} {BRAND_YEAR} · {LEGAL_ENTITY.institution}
          </p>
          <h1 id="privacy-policy-title">Privacy Policy</h1>
          <p className="legal-page__meta">
            Last updated: {LEGAL_LAST_UPDATED} · Applies to {LEGAL_ENTITY.website} and all student,
            participant, and festival portals.
          </p>
          <nav className="legal-page__nav" aria-label="Legal documents">
            <Link to="/privacy-policy" aria-current="page">
              Privacy Policy
            </Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
            <Link to="/refund-policy">No-Refund &amp; Cancellation Policy</Link>
          </nav>
        </header>

        <section className="legal-callout" aria-labelledby="festival-only-promise-title">
          <h2 id="festival-only-promise-title">{FESTIVAL_ONLY_DATA_PROMISE.headline}</h2>
          <p>{FESTIVAL_ONLY_DATA_PROMISE.summary}</p>
          <p>
            <strong>Strict Zero-Sharing Commitment:</strong> {FESTIVAL_ONLY_DATA_PROMISE.noSharingGuarantee}
          </p>
        </section>

        <section className="legal-section" aria-labelledby="who-we-are-heading">
          <h2 id="who-we-are-heading">1. Who Operates This Platform</h2>
          <p>
            {BRAND_NAME} {BRAND_YEAR} is the official annual cultural festival website and student
            registration portal operated by the <strong>{LEGAL_ENTITY.name}</strong> at{' '}
            <strong>{LEGAL_ENTITY.location}</strong>.
          </p>
        </section>

        <section className="legal-section" aria-labelledby="data-collected-heading">
          <h2 id="data-collected-heading">2. Personal Data We Collect, Why &amp; How It Is Stored</h2>
          <p>
            We collect only the personal details required to verify college eligibility, manage event
            and audition entries, verify registration payments, and run festival entry and results. Every
            form displays a plain-language notice and requires your explicit, unticked-by-default
            consent before submission.
          </p>

          <div className="legal-table-wrap">
            <table className="legal-table">
              <caption>Personal data categories, purpose, and storage safeguards</caption>
              <thead>
                <tr>
                  <th scope="col">Data Type</th>
                  <th scope="col">Details Collected</th>
                  <th scope="col">Why We Collect It</th>
                  <th scope="col">How It Is Stored &amp; Protected</th>
                </tr>
              </thead>
              <tbody>
                {DATA_COLLECTION_INVENTORY.map((item) => (
                  <tr key={item.category}>
                    <td>
                      <strong>{item.category}</strong>
                    </td>
                    <td>{item.fields}</td>
                    <td>{item.purpose}</td>
                    <td>{item.storage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="legal-section" aria-labelledby="data-protection-heading">
          <h2 id="data-protection-heading">3. Phone Number &amp; Personal Data Protection</h2>
          <ul>
            <li>
              <strong>No public exposure:</strong> Student phone numbers, emails, IQMG numbers, and
              UPI UTR references are never displayed on public pages, leaderboards, winner lists, or
              to other students.
            </li>
            <li>
              <strong>Strict database isolation:</strong> Database Row-Level Security (RLS) restricts
              private profile, registration, payment, and IQMG identity rows to your own account and
              authorized festival staff (admins, batch CRs, or the assigned event coordinator for that
              event only).
            </li>
            <li>
              <strong>Private media buckets:</strong> Uploaded registration photos and support chat
              attachments are stored in private buckets and served only through short-lived
              authenticated signed URLs.
            </li>
            <li>
              <strong>No sale or external sharing:</strong> Your number and personal data are never
              shared with sponsors, external businesses, advertisers, or unrelated individuals.
            </li>
          </ul>
        </section>

        <section className="legal-section" aria-labelledby="third-party-tools-heading">
          <h2 id="third-party-tools-heading">4. Cookies, Browser Storage &amp; Third-Party Tools</h2>
          <p>
            We do <strong>not</strong> use Google Analytics, Meta Pixel, third-party advertising
            cookies, or cross-site behavioral tracking. The infrastructure providers and essential
            browser storage mechanisms listed below are used strictly to run the festival platform:
          </p>
          <div className="legal-table-wrap">
            <table className="legal-table">
              <caption>Third-party service providers and local browser storage disclosure</caption>
              <thead>
                <tr>
                  <th scope="col">Service / Storage</th>
                  <th scope="col">Purpose</th>
                </tr>
              </thead>
              <tbody>
                {THIRD_PARTY_AND_STORAGE_DISCLOSURES.map((entry) => (
                  <tr key={entry.tool}>
                    <td>
                      <strong>{entry.tool}</strong>
                    </td>
                    <td>{entry.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="legal-section" aria-labelledby="retention-rights-heading">
          <h2 id="retention-rights-heading">5. Retention &amp; How to Contact Us About Your Data</h2>
          <p>
            Data is retained only for operating the current festival edition and directly related
            post-fest college activities (results, certificates, winner archives, and official college
            fest records/audits). Students may update editable profile details in{' '}
            <Link to="/dashboard/settings">Profile Settings</Link> or contact our Grievance &amp; Data
            Protection Desk below for corrections or data inquiries.
          </p>
          <div className="legal-contact-grid">
            <div className="legal-contact-card">
              <strong>Data &amp; Grievance Contact</strong>
              <p>{GRIEVANCE_OFFICER.designation}</p>
            </div>
            <div className="legal-contact-card">
              <strong>Official Email</strong>
              <a href={`mailto:${GRIEVANCE_OFFICER.email}`}>{GRIEVANCE_OFFICER.email}</a>
            </div>
            <div className="legal-contact-card">
              <strong>Response Time</strong>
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

export default PrivacyPolicy;
