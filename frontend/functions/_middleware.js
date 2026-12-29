// Cloudflare Pages Server-Side Redirect Middleware
// Checks Fedora Primary from Cloudflare's edge (zero browser CORS / Local Network Access blocks!).
// If Fedora is ON & routingMode !== 'secondary' -> instant HTTP 302 to Fedora Primary.
// If Fedora is OFF / unreachable / forced secondary -> serves Pages (Render Secondary).

const FEDORA_URL = 'https://fedora.tailb01a30.ts.net:8443';
const PROBE_TIMEOUT_MS = 2800;

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  // Same-origin health probe for live auto-return (bypasses Chrome Local Network Access / CORS blocks)
  if (url.pathname === '/api/primary-health') {
    if (!url.hostname.endsWith('.pages.dev')) {
      return context.next();
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
      try {
        const res = await fetch(`${FEDORA_URL}/api/health`, {
          method: 'GET',
          signal: controller.signal,
          headers: { 'Cache-Control': 'no-store' }
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const ok = data?.status === 'ok' && data?.secondaryRouting?.routingMode !== 'secondary';
          return new Response(JSON.stringify({ ok, url: FEDORA_URL, routingMode: data?.secondaryRouting?.routingMode || 'auto' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
          });
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fedora still offline
    }
    return new Response(JSON.stringify({ ok: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }

  // Only intercept top-level HTML page navigations (skip JS/CSS/images/SW/API)
  const isGet = request.method === 'GET';
  const accept = request.headers.get('accept') || '';
  const isHtmlNav = accept.includes('text/html') || url.pathname === '/';
  const isAsset =
    /\.(js|mjs|css|png|jpe?g|webp|gif|svg|ico|json|webmanifest|woff2?|map|txt|xml)$/i.test(url.pathname) ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js';

  if (!isGet || !isHtmlNav || isAsset || url.searchParams.has('stay')) {
    return context.next();
  }

  // Only redirect from *.pages.dev hostnames
  if (!url.hostname.endsWith('.pages.dev')) {
    return context.next();
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetch(`${FEDORA_URL}/api/health`, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'Cache-Control': 'no-store' }
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.status === 'ok' && data?.secondaryRouting?.routingMode !== 'secondary') {
          const target = `${FEDORA_URL}${url.pathname}${url.search}`;
          return Response.redirect(target, 302);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fedora offline or unreachable — fall through cleanly to Pages + Render Secondary
  }

  return context.next();
}
