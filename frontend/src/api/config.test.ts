import { describe, it, expect, vi, afterEach } from 'vitest';

describe('getWsUrl', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    it('converts http API_BASE_URL to ws and normalizes slashes', async () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.local:8000/api/v1///');
        vi.stubEnv('NEXT_PUBLIC_WS_URL', '');
        vi.resetModules();

        const { API_BASE_URL, getWsUrl } = await import('./config');
        expect(API_BASE_URL).toBe('http://api.local:8000/api/v1');
        expect(getWsUrl('conversations/ws')).toBe(
            'ws://api.local:8000/api/v1/conversations/ws'
        );
        expect(getWsUrl('/notifications/ws')).toBe(
            'ws://api.local:8000/api/v1/notifications/ws'
        );
    });

    it('converts https API_BASE_URL to wss and encodes ticket parameter', async () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com/api/v1/');
        vi.stubEnv('NEXT_PUBLIC_WS_URL', '');
        vi.resetModules();

        const { getWsUrl } = await import('./config');
        expect(getWsUrl('/conversations/ws', 'a+b/c=d&e')).toBe(
            'wss://api.example.com/api/v1/conversations/ws?ticket=a%2Bb%2Fc%3Dd%26e'
        );
        expect(getWsUrl('/conversations/ws?room=1', 'tok 2')).toBe(
            'wss://api.example.com/api/v1/conversations/ws?room=1&ticket=tok%202'
        );
    });

    it('derives ws/wss origin from window.location when API_BASE_URL is relative', async () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', '/api/v1/');
        vi.stubEnv('NEXT_PUBLIC_WS_URL', '');
        vi.resetModules();

        const { getWsUrl } = await import('./config');
        const expectedProtocol =
            window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        expect(getWsUrl('/notifications/ws', 'abc')).toBe(
            `${expectedProtocol}//${window.location.host}/api/v1/notifications/ws?ticket=abc`
        );
    });

    it('prefers NEXT_PUBLIC_WS_URL override when set', async () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://localhost:8000/api/v1');
        vi.stubEnv('NEXT_PUBLIC_WS_URL', 'https://ws.example.com/api/v1///');
        vi.resetModules();

        const { getWsUrl } = await import('./config');
        expect(getWsUrl('conversations/ws', 'xyz')).toBe(
            'wss://ws.example.com/api/v1/conversations/ws?ticket=xyz'
        );
    });
});
