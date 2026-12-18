import type { NextConfig } from 'next';

// The browser only ever talks to this site, so login cookies stay first-party and the API needs no CORS.
const backend = process.env.BACKEND_URL ?? 'http://127.0.0.1:4100';

const config: NextConfig = {
  devIndicators: false,
  rewrites: async () => [{ source: '/api/:path*', destination: `${backend}/api/:path*` }],
};
export default config;
