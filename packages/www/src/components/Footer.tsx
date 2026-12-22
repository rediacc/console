declare const __APP_VERSION__: string;

import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';
import React from 'react';
import { useLanguage } from '../hooks/useLanguage';
import { SUPPORTED_LANGUAGES } from '../i18n/language-utils';
import { useTranslation } from '../i18n/react';
import LanguageMenu from './LanguageMenu';
import NewsletterSignup from './NewsletterSignup';
import '../styles/language-switcher.css';
import type { Language } from '../i18n/types';

interface FooterProps {
  /** Locale from BaseLayout; authoritative on the server. See the note above. */
  lang?: Language;
}

/**
 * `lang` is passed by BaseLayout and is AUTHORITATIVE on the server.
 *
 * `useLanguage()` reads `window.location.pathname`, and there is no `window` during SSR,
 * so it returns 'en' for every locale. That made this island server-render English on all
 * twelve non-English locales: crawlers and no-JS visitors saw an English nav, and everyone
 * else got a flash of English until hydration corrected it. Astro knows the locale, so it
 * hands it down; the hook stays as the fallback for any mount that does not.
 */
const Footer: React.FC<FooterProps> = ({ lang }) => {
  const currentYear = new Date().getFullYear();
  const detectedLang = useLanguage();
  const currentLang = lang ?? detectedLang;
  const { t } = useTranslation(currentLang);

  return (
    <footer id="footer" className="footer" role="contentinfo">
      <div className="footer-container">
        <div className="footer-columns">
          {/* Logo Column */}
          <div className="footer-column footer-logo-column">
            <a
              href={`/${currentLang}`}
              className="footer-logo-link"
              aria-label={t('common.aria.rediaccHome')}
              data-track="cta_click"
              data-track-label="footer-logo"
            >
              <img
                src="/assets/images/icon-rediacc.svg"
                alt="Rediacc"
                className="footer-logo-icon"
                width="48"
                height="48"
              />
            </a>
          </div>

          {/* Navigation Column */}
          <nav className="footer-column footer-nav" aria-label={t('navigation.footerNavigation')}>
            <ul className="footer-list">
              <li>
                <a
                  href={`/${currentLang}`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-nav"
                  data-track-dest="home"
                >
                  {t('navigation.home')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/blog`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-nav"
                  data-track-dest="blog"
                >
                  {t('navigation.blog')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/docs/quick-start`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-nav"
                  data-track-dest="docs"
                >
                  {t('navigation.docs')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/contact`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-nav"
                  data-track-dest="contact"
                >
                  {t('navigation.contact')}
                </a>
              </li>
            </ul>
          </nav>

          {/* Product Column. The column titles are h2, not h4: whatever level a page's last heading has, an h2 never skips one. */}
          <nav className="footer-column" aria-labelledby="footer-product-heading">
            <h2 className="footer-heading" id="footer-product-heading">
              {t('footer.columns.product')}
            </h2>
            <ul className="footer-list">
              <li>
                <a
                  href={`/${currentLang}/solutions`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="solutions"
                >
                  {t('footer.productLinks.solutions')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}#problem`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="overview"
                >
                  {t('footer.productLinks.overview')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/pricing`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="pricing"
                >
                  {t('footer.productLinks.pricing')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/disaster-recovery`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="disaster-recovery"
                >
                  {t('footer.productLinks.disasterRecovery')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/professional-services`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="pro-services"
                >
                  {t('footer.productLinks.professionalServices')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/partners`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-product"
                  data-track-dest="partners"
                >
                  {t('footer.productLinks.partners')}
                </a>
              </li>
            </ul>
          </nav>

          {/* Organization Column */}
          <nav className="footer-column" aria-labelledby="footer-org-heading">
            <h2 className="footer-heading" id="footer-org-heading">
              {t('footer.columns.organization')}
            </h2>
            <ul className="footer-list">
              <li>
                <a
                  href={`/${currentLang}/contact`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-org"
                  data-track-dest="about"
                >
                  {t('footer.organizationLinks.aboutUs')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/company`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-org"
                  data-track-dest="company"
                >
                  {t('footer.organizationLinks.company')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/contact`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-org"
                  data-track-dest="contact"
                >
                  {t('footer.organizationLinks.contact')}
                </a>
              </li>
            </ul>
          </nav>

          {/* Newsletter Column */}
          <div className="footer-column footer-newsletter-column">
            <NewsletterSignup variant="footer" source="footer" />
          </div>

          {/* Legal Column */}
          <nav className="footer-column" aria-labelledby="footer-legal-heading">
            <h2 className="footer-heading" id="footer-legal-heading">
              {t('footer.columns.legal')}
            </h2>
            <ul className="footer-list">
              <li>
                <a
                  href={`/${currentLang}/terms-of-service`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="tos"
                >
                  {t('footer.legalLinks.termsOfService')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/privacy-policy`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="privacy"
                >
                  {t('footer.legalLinks.privacyPolicy')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/cookie-policy`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="cookie"
                >
                  {t('footer.legalLinks.cookiePolicy')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/refund-policy`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="refund"
                >
                  {t('footer.legalLinks.refundPolicy')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/telemetry-policy`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="telemetry"
                >
                  {t('footer.legalLinks.telemetryPolicy')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/acceptable-use-policy`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="aup"
                >
                  {t('footer.legalLinks.acceptableUsePolicy')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/data-processing-agreement`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="dpa"
                >
                  {t('footer.legalLinks.dataProcessingAgreement')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/service-level-agreement`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="sla"
                >
                  {t('footer.legalLinks.serviceLevelAgreement')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/enterprise-license`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="enterprise-license"
                >
                  {t('footer.legalLinks.enterpriseLicense')}
                </a>
              </li>
              <li>
                <a
                  href={`/${currentLang}/legal-information`}
                  className="footer-link"
                  data-track="cta_click"
                  data-track-label="footer-legal"
                  data-track-dest="legal-info"
                >
                  {t('footer.legalLinks.legalInformation')}
                </a>
              </li>
            </ul>
          </nav>
        </div>

        {/* Footer Bottom */}
        <div className="footer-bottom">
          <div className="footer-bottom-left">
            {/* Social Icons */}
            <div className="footer-social">
              <a
                href="https://github.com/orgs/rediacc/"
                className="footer-social-link"
                aria-label={`GitHub (${t('common.aria.opensInNewTab')})`}
                target="_blank"
                rel="noopener noreferrer"
                data-track="cta_click"
                data-track-label="footer-social"
                data-track-dest="github"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.463-1.11-1.463-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
                </svg>
              </a>
              <a
                href="https://www.linkedin.com/organization/rediacc/about"
                className="footer-social-link"
                aria-label={`LinkedIn (${t('common.aria.opensInNewTab')})`}
                target="_blank"
                rel="noopener noreferrer"
                data-track="cta_click"
                data-track-label="footer-social"
                data-track-dest="linkedin"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                </svg>
              </a>
            </div>
            <p className="footer-copyright">Rediacc &copy; 2023-{currentYear}</p>
            <p className="footer-version">v{__APP_VERSION__}</p>
          </div>
          <div className="footer-bottom-right">
            <LanguageMenu
              variant="flag-name"
              currentLang={currentLang}
              languages={SUPPORTED_LANGUAGES}
              position="bottom"
              navigationMode="button"
              ariaLabel={t('navigation.selectLanguage')}
            />
          </div>
        </div>
        <div className="footer-legal-disclosure">
          <p>
            {t('footer.legalDisclosure.summary', {
              companyName: LEGAL_ENTITY.legalName,
              registryCode: LEGAL_ENTITY.registryCode,
              vatNumber: LEGAL_ENTITY.vatNumber,
            })}{' '}
            <a
              href={`/${currentLang}/legal-information`}
              className="footer-link"
              data-track="cta_click"
              data-track-label="footer-legal"
              data-track-dest="legal-disclosure"
            >
              {t('footer.legalDisclosure.fullLegalInformation')}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
