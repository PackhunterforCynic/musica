/**
 * Centralized API & Signaling Server Configuration
 * Automatically adjusts endpoint addresses to match active localhost, 127.0.0.1, LAN IPs, or cloud domains.
 */
const getServerUrl = (): string => {
  // 1. Explicitly configured cloud environment variable (highest priority)
  if (import.meta.env.VITE_SERVER_URL && import.meta.env.VITE_SERVER_URL !== '') {
    return import.meta.env.VITE_SERVER_URL;
  }

  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const port = window.location.port;

    // Detect Capacitor (native Android/iOS) environment without hijacking local Vite dev (:5173/:4173)
    const isCapacitorNative =
      Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
      Boolean((window as any).Capacitor) ||
      hostname.includes('capacitor') ||
      (hostname === 'localhost' && !port && window.location.protocol !== 'http:') ||
      (hostname === 'localhost' && !port);

    // 2. If running on Vercel or cloud web frontend, OR in Capacitor native app, route API & Socket.IO to Render backend!
    if (
      hostname.includes('vercel.app') ||
      isCapacitorNative ||
      (!port && !hostname.includes('localhost') && !hostname.includes('127.0.0.1') && !isPrivateIp(hostname))
    ) {
      return 'https://musica-ek31.onrender.com';
    }

    // 3. If running unified stack directly on server port 3001
    if (port === '3001') {
      return window.location.origin;
    }

    // 4. If running on Vite dev or preview ports using 127.0.0.1 or localhost
    if (hostname === '127.0.0.1' || hostname === 'localhost') {
      return 'http://127.0.0.1:3001';
    }

    // 5. If running on a LAN IP (mobile device accessing dev server via LAN)
    // Use the same hostname but server port 3001
    if (isPrivateIp(hostname)) {
      return `${window.location.protocol}//${hostname}:3001`;
    }
  }

  // 6. Default localhost development fallback
  return 'http://localhost:3001';
};

/**
 * Check if a hostname is a private IP address (LAN)
 */
function isPrivateIp(hostname: string): boolean {
  // Match private IP ranges: 10.x.x.x, 172.16-31.x.x, 192.168.x.x
  const privateIpRegex = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})$/;
  return privateIpRegex.test(hostname);
}

export const SERVER_URL = getServerUrl();
export const API_BASE_URL = `${SERVER_URL}/api`;

