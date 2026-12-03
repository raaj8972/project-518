import React, { useId } from 'react';
import { PRE_FORM_NOTICE_COPY } from '../constants/legal';
import '../styles/LegalPages.css';

interface LegalConsentNoticeProps {
  /** Controlled checked state; must start false (unticked by default). */
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Shows the strict no-refund & no-cancellation rule alongside the privacy notice. */
  includeNoRefund?: boolean;
  /** Surface styling variant matching the parent modal or page. */
  variant?: 'default' | 'gold' | 'cyber';
  /** Validation error displayed after user interaction or submit attempt. */
  error?: string | null;
  /** Optional custom short purpose line before the checkbox. */
  purposeNote?: string;
  /** Optional disabled state while submitting. */
  disabled?: boolean;
  className?: string;
}

export const LegalConsentNotice: React.FC<LegalConsentNoticeProps> = ({
  checked,
  onChange,
  includeNoRefund = false,
  variant = 'default',
  error = null,
  purposeNote,
  disabled = false,
  className = '',
}) => {
  const checkboxId = useId();
  const noticeId = useId();
  const errorId = useId();
  const hasError = Boolean(error);

  const describedBy = [noticeId, hasError ? errorId : null].filter(Boolean).join(' ');

  return (
    <div
      className={`legal-consent-box${variant === 'gold' ? ' is-gold' : variant === 'cyber' ? ' is-cyber' : ''}${hasError ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`}
    >
      <p id={noticeId} className="legal-consent-box__notice">
        <strong>Notice ({PRE_FORM_NOTICE_COPY.brandLine}):</strong>{' '}
        {purposeNote || PRE_FORM_NOTICE_COPY.festivalOnlyShort}
        {includeNoRefund ? ` ${PRE_FORM_NOTICE_COPY.noRefundShort}` : ''}
      </p>

      <label htmlFor={checkboxId} className="legal-consent-box__label">
        <input
          id={checkboxId}
          name="legal_consent"
          type="checkbox"
          className="legal-consent-box__input"
          checked={checked}
          disabled={disabled}
          required
          aria-invalid={hasError ? 'true' : 'false'}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          {includeNoRefund
            ? PRE_FORM_NOTICE_COPY.checkboxLabelWithPayment
            : PRE_FORM_NOTICE_COPY.checkboxLabelDefault}
        </span>
      </label>

      <div className="legal-consent-box__links">
        <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">
          Read Privacy Policy
        </a>
        <a href="/terms" target="_blank" rel="noopener noreferrer">
          Terms &amp; Conditions
        </a>
        {includeNoRefund && (
          <a href="/refund-policy" target="_blank" rel="noopener noreferrer">
            No-Refund Policy
          </a>
        )}
      </div>

      {hasError && (
        <p id={errorId} role="alert" className="legal-consent-box__error">
          {error}
        </p>
      )}
    </div>
  );
};

export default LegalConsentNotice;
