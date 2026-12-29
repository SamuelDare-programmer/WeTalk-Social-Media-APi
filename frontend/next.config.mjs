function getApiOrigins() {
    const origins = new Set(['http://127.0.0.1:8000', 'http://localhost:8000']);
    const raw = process.env.NEXT_PUBLIC_API_URL;
    if (raw) {
        try {
            const parsed = new URL(raw);
            origins.add(parsed.origin);
            if (parsed.protocol === 'https:') {
                origins.add(`wss://${parsed.host}`);
            } else if (parsed.protocol === 'http:') {
                origins.add(`ws://${parsed.host}`);
            }
        } catch {
            // Ignore malformed build-time URL; defaults remain active
        }
    }
    return Array.from(origins).join(' ');
}

const isDev = process.env.NODE_ENV !== 'production';
const apiOrigins = getApiOrigins();

const usesHttpsApi = Boolean(process.env.NEXT_PUBLIC_API_URL?.startsWith('https://'));

const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://res.cloudinary.com ${apiOrigins}`,
    `media-src 'self' data: blob: https://res.cloudinary.com ${apiOrigins}`,
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigins} https://res.cloudinary.com ws: wss:`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(!isDev && usesHttpsApi ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
    {
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
    },
    {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
    },
    {
        key: 'X-Frame-Options',
        value: 'DENY',
    },
    {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
    },
    {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(self)',
    },
    {
        key: 'Content-Security-Policy',
        value: contentSecurityPolicy,
    },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    images: {
        unoptimized: true,
    },
    async headers() {
        return [
            {
                source: '/(.*)',
                headers: securityHeaders,
            },
        ];
    },
    skipTrailingSlashRedirect: true,
    async rewrites() {
        const proxyTarget = process.env.API_PROXY_TARGET?.trim().replace(/\/+$/, '');
        if (!proxyTarget) {
            return [];
        }
        return [
            {
                source: '/api/v1/:path*/',
                destination: `${proxyTarget}/api/v1/:path*/`,
            },
            {
                source: '/api/v1/:path*',
                destination: `${proxyTarget}/api/v1/:path*`,
            },
        ];
    },
};

export default nextConfig;
