import { describe, it, expect } from 'vitest';
import { extractApiError } from './errors';

describe('extractApiError', () => {
    it('gives FastAPI 422 array detail precedence over message', () => {
        const err = {
            response: {
                status: 422,
                data: {
                    message: 'Generic validation error',
                    detail: [
                        {
                            loc: ['body', 'email'],
                            msg: 'Value error, Email is invalid',
                        },
                        'Password is too short',
                    ],
                },
            },
        };

        expect(extractApiError(err)).toBe(
            'email: Email is invalid Password is too short'
        );
    });

    it('returns string detail when message is absent', () => {
        const err = {
            response: {
                status: 400,
                data: {
                    detail: 'Invalid credentials.',
                },
            },
        };

        expect(extractApiError(err)).toBe('Invalid credentials.');
    });

    it('returns message field when present without array detail', () => {
        const err = {
            response: {
                status: 409,
                data: {
                    message: 'Username already taken.',
                    detail: 'Secondary detail.',
                },
            },
        };

        expect(extractApiError(err)).toBe('Username already taken.');
    });

    it('returns fallback when error is empty or unrecognized', () => {
        expect(extractApiError(null)).toBe(
            'Something went wrong. Please try again.'
        );
        expect(extractApiError({}, 'Custom fallback')).toBe('Custom fallback');
        expect(extractApiError('   ', 'Blank fallback')).toBe('Blank fallback');
    });

    it('returns a friendly message for Axios network errors', () => {
        expect(extractApiError({ code: 'ERR_NETWORK' })).toBe(
            'Network error. Please check your connection and try again.'
        );
        expect(extractApiError({ request: {} })).toBe(
            'Network error. Please check your connection and try again.'
        );
    });
});
