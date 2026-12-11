import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_ORIGIN = 'https://yesitryme.com';

const upsertMetaTag = (name, content) => {
  let meta = document.querySelector(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', name);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
};

const upsertCanonicalLink = (href) => {
  let link = document.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
};

/**
 * Keeps canonical URLs clean (stripping query params like ?referrer_code=...)
 * and marks referral URLs as noindex so search engines do not index user
 * referral links as site pages or sitelinks.
 */
const SeoHandler = () => {
  const location = useLocation();

  useEffect(() => {
    const cleanPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
    upsertCanonicalLink(`${SITE_ORIGIN}${cleanPath}`);

    const params = new URLSearchParams(location.search);
    const hasReferralParam = params.has('referrer_code');
    upsertMetaTag('robots', hasReferralParam ? 'noindex, follow' : 'index, follow');
  }, [location.pathname, location.search]);

  return null;
};

export default SeoHandler;
