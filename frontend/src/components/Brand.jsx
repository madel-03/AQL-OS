import { brand } from '../lib/brand';

export default function Brand() {
  return <span className="locken-signature" data-skip-i18n="1" dir="ltr">
    <svg viewBox="0 0 44 54" aria-hidden="true">
      <path d={brand.arch} fill="var(--lk-brass)" fillRule="evenodd" />
    </svg>
    <span><strong lang="en">{brand.name}</strong><b lang="ar" dir="rtl">{brand.arabic}</b></span>
  </span>;
}
