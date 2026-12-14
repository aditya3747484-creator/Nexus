import { UAParser } from 'ua-parser-js';

/**
 * Parses the User-Agent header into honest, approximate device metadata.
 * Never fabricates exact hardware models when the browser does not provide them.
 */
export function parseDeviceInfo(userAgentHeader = '') {
  const parser = new UAParser(userAgentHeader);
  const result = parser.getResult();

  let deviceType = 'Desktop';
  if (result.device?.type === 'mobile') {
    deviceType = 'Mobile phone';
  } else if (result.device?.type === 'tablet') {
    deviceType = 'Tablet';
  } else if (result.os?.name === 'Android' || result.os?.name === 'iOS') {
    deviceType = 'Mobile phone';
  }

  const osName = result.os?.name
    ? `${result.os.name}${result.os.version ? ` ${result.os.version}` : ''}`
    : 'Unknown OS';

  const browserName = result.browser?.name
    ? `${result.browser.name}${result.browser.version ? ` ${result.browser.version.split('.')[0]}` : ''}`
    : 'Unknown browser';

  return {
    deviceType: deviceType.slice(0, 32),
    osName: osName.slice(0, 64),
    browserName: browserName.slice(0, 64),
    userAgent: String(userAgentHeader).slice(0, 512)
  };
}

/**
 * Extracts an approximate IP representation from the request.
 * Respects Express trust proxy and Cloudflare headers if present.
 */
export function getApproxIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  const rawIp = (typeof cfIp === 'string' && cfIp.trim()) || req.ip || req.socket?.remoteAddress || 'unknown';
  const cleaned = rawIp.replace(/^::ffff:/, '');

  // Mask the last octet for IPv4 or last segments for IPv6 to keep IP approximate
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
    const parts = cleaned.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').slice(0, 4);
    return `${parts.join(':')}::/64`;
  }
  return cleaned.slice(0, 64);
}
