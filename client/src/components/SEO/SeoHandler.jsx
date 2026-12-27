import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_ORIGIN = 'https://yesitryme.com';
const DEFAULT_TITLE = 'YesITryMe Marketing LLP — Digital Skills, Affiliate Marketing & Rewards Platform';
const DEFAULT_DESCRIPTION =
  "YesITryMe Marketing LLP is India's digital platform for affiliate & network marketing education, digital skills courses, AI tools, ebooks, products, and rewards.";

const ROUTE_SEO = {
  '/': {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  '/signup': {
    title: 'Create Your Account | YesITryMe Marketing LLP',
    description: 'Sign up on YesITryMe Marketing LLP to access digital skills courses, affiliate marketing tools, ebooks, and rewards.',
  },
  '/login': {
    title: 'Login | YesITryMe Marketing LLP',
    description: 'Sign in to your YesITryMe Marketing LLP account to access your dashboard, courses, and earnings.',
  },
  '/about': {
    title: 'About Us | YesITryMe Marketing LLP',
    description: 'Learn about YesITryMe Marketing LLP, our mission, leadership, and affiliate & digital skills education ecosystem.',
  },
  '/courses': {
    title: 'Digital Skills Courses | YesITryMe Marketing LLP',
    description: 'Explore practical courses on affiliate marketing, social media optimization, video marketing, and lead generation on YesITryMe.',
  },
  '/packages': {
    title: 'Training Packages | YesITryMe Marketing LLP',
    description: 'Compare YesITryMe starter and training packages designed to help you learn digital skills and grow your online income.',
  },
  '/pro-packages': {
    title: 'Pro Packages | YesITryMe Marketing LLP',
    description: 'Unlock advanced training and higher earning potential with YesITryMe Pro Packages.',
  },
  '/super-packages': {
    title: 'Super Packages | YesITryMe Marketing LLP',
    description: 'Discover YesITryMe Super Packages for comprehensive affiliate marketing training and rewards.',
  },
  '/products': {
    title: 'Shop Products | YesITryMe Marketing LLP',
    description: 'Browse curated products on the YesITryMe Marketing LLP store.',
  },
  '/ebooks': {
    title: 'Ebooks & Digital Guides | YesITryMe Marketing LLP',
    description: 'Read practical digital marketing, entrepreneurship, and skill-building ebooks on YesITryMe.',
  },
  '/ai-tools': {
    title: 'AI Tools Directory | YesITryMe Marketing LLP',
    description: 'Discover curated AI tools for content creation, marketing automation, and productivity on YesITryMe.',
  },
  '/gallery': {
    title: 'Gallery | YesITryMe Marketing LLP',
    description: 'View events, community highlights, and milestones from YesITryMe Marketing LLP.',
  },
  '/contact': {
    title: 'Contact Us | YesITryMe Marketing LLP',
    description: 'Get in touch with YesITryMe Marketing LLP support via email or phone for any questions or assistance.',
  },
  '/terms': {
    title: 'Terms & Conditions | YesITryMe Marketing LLP',
    description: 'Read the Terms and Conditions for using the YesITryMe Marketing LLP platform.',
  },
  '/privacy': {
    title: 'Privacy Policy | YesITryMe Marketing LLP',
    description: 'Read the Privacy Policy of YesITryMe Marketing LLP to learn how your data is protected.',
  },
  '/cookies': {
    title: 'Cookie Policy | YesITryMe Marketing LLP',
    description: 'Learn how YesITryMe Marketing LLP uses cookies and browser storage, and how you can control them.',
  },
};

const NOINDEX_PREFIXES = [
  '/admin',
  '/dashboard',
  '/profile',
  '/kyc',
  '/payout',
  '/tds-history',
  '/wallet-transactions',
  '/direct-referrals',
  '/my-successfully-downline',
  '/socialearning',
  '/video-tasks',
  '/my-services',
  '/earnings',
  '/my-team',
  '/affiliate-link',
  '/leaderboard',
  '/team',
  '/nominee',
  '/recharge',
  '/checkout',
  '/my-franchises',
  '/my-product-orders',
  '/forgot-password',
];

const upsertMeta = (attr, key, content) => {
  let meta = document.querySelector(`meta[${attr}="${key}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attr, key);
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
 * Updates per-route title, meta description, Open Graph/Twitter tags, clean
 * canonical URL (stripping query params like ?referrer_code=...), and robots
 * directives so search engines index public pages cleanly.
 */
const SeoHandler = () => {
  const location = useLocation();

  useEffect(() => {
    const cleanPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/+$/, '');
    const canonicalUrl = `${SITE_ORIGIN}${cleanPath}`;
    const routeMeta = ROUTE_SEO[cleanPath] || {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
    };

    document.title = routeMeta.title;
    upsertCanonicalLink(canonicalUrl);

    upsertMeta('name', 'description', routeMeta.description);
    upsertMeta('property', 'og:title', routeMeta.title);
    upsertMeta('property', 'og:description', routeMeta.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('name', 'twitter:title', routeMeta.title);
    upsertMeta('name', 'twitter:description', routeMeta.description);

    const params = new URLSearchParams(location.search);
    const hasReferralParam = params.has('referrer_code');
    const isPrivateRoute = NOINDEX_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));

    if (isPrivateRoute) {
      upsertMeta('name', 'robots', 'noindex, nofollow');
    } else if (hasReferralParam) {
      upsertMeta('name', 'robots', 'noindex, follow');
    } else {
      upsertMeta('name', 'robots', 'index, follow');
    }
  }, [location.pathname, location.search]);

  return null;
};

export default SeoHandler;
