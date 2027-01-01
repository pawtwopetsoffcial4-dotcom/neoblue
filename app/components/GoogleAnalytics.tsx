'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Script from 'next/script';
import { usePathname, useSearchParams } from 'next/navigation';
import { flushGA4PendingEvents } from '@/lib/analytics';

declare global {
  interface Window {
    dataLayer?: any[];
    gtag?: (...args: any[]) => void;
    __ga4Configured?: boolean;
    __ga4PendingEvents?: Array<[string, Record<string, any>]>;
  }
}

function GoogleAnalyticsTracker({ gaId }: { gaId: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!gaId || typeof window === 'undefined' || !window.gtag) return;
    const url = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : '');
    // Update page context without re-triggering duplicate page_view (Enhanced Measurement handles SPA history)
    window.gtag('set', {
      page_path: url,
      page_location: window.location.origin + url,
    });
  }, [pathname, searchParams, gaId]);

  return null;
}

export default function GoogleAnalytics({ initialGaId }: { initialGaId?: string }) {
  const [gaId, setGaId] = useState<string>(
    initialGaId || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA_ID || ''
  );
  const hasFetchedRef = React.useRef(false);

  useEffect(() => {
    // Skip network request if GA ID is already configured or already fetched
    if (gaId || hasFetchedRef.current) return;
    hasFetchedRef.current = true;

    const fetchLiveGaId = async () => {
      try {
        const res = await fetch('/api/config');
        if (res.ok) {
          const data = await res.json();
          if (data?.googleAnalyticsId) {
            setGaId(data.googleAnalyticsId.trim());
          }
        }
      } catch (err) {
        console.error('Failed to load dynamic GA4 config:', err);
      }
    };

    fetchLiveGaId();
  }, [gaId]);

  useEffect(() => {
    if (!gaId || typeof window === 'undefined') return;
    const handleReady = () => flushGA4PendingEvents();
    window.addEventListener('ga4:ready', handleReady);
    if (window.__ga4Configured) {
      flushGA4PendingEvents();
    }
    return () => window.removeEventListener('ga4:ready', handleReady);
  }, [gaId]);

  const safeGaId = gaId.replace(/[^A-Za-z0-9-]/g, '');
  if (!safeGaId) return null;

  return (
    <>
      <Script
        id="google-analytics-gtag"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${safeGaId}`}
      />
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            window.gtag = gtag;
            gtag('js', new Date());
            gtag('config', '${safeGaId}');
            window.__ga4Configured = true;
            window.dispatchEvent(new Event('ga4:ready'));
          `,
        }}
      />
      <Suspense fallback={null}>
        <GoogleAnalyticsTracker gaId={safeGaId} />
      </Suspense>
    </>
  );
}
