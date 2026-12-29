import { describe, it, expect } from 'vitest';
import { getId, safeFormatDistanceToNow } from './ids';

describe('getId', () => {
    it('extracts string or numeric id and prefers id over _id', () => {
        expect(getId({ id: 'abc', _id: 'xyz' })).toBe('abc');
        expect(getId({ id: 42 })).toBe('42');
    });

    it('falls back to _id when id is absent', () => {
        expect(getId({ _id: 'mongo-id-1' })).toBe('mongo-id-1');
    });

    it('unwraps MongoDB $oid objects', () => {
        expect(getId({ _id: { $oid: '507f1f77bcf86cd799439011' } })).toBe(
            '507f1f77bcf86cd799439011'
        );
        expect(getId({ id: { $oid: '607f1f77bcf86cd799439022' } })).toBe(
            '607f1f77bcf86cd799439022'
        );
        expect(getId({ _id: { $oid: null } })).toBe('');
    });

    it('returns empty string for null, undefined, or empty objects', () => {
        expect(getId(null)).toBe('');
        expect(getId(undefined)).toBe('');
        expect(getId({})).toBe('');
        expect(getId({ id: null, _id: null })).toBe('');
    });
});

describe('safeFormatDistanceToNow', () => {
    it('formats valid dates with suffix', () => {
        const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
        expect(safeFormatDistanceToNow(twoMinutesAgo)).toMatch(/minute/i);
        expect(safeFormatDistanceToNow(twoMinutesAgo.toISOString())).toMatch(
            /ago$/i
        );
    });

    it('returns fallback for invalid dates', () => {
        expect(safeFormatDistanceToNow('not-a-valid-date')).toBe('Just now');
        expect(
            safeFormatDistanceToNow(new Date('invalid'), { addSuffix: true }, 'N/A')
        ).toBe('N/A');
    });

    it('returns fallback for null, undefined, or empty string', () => {
        expect(safeFormatDistanceToNow(null)).toBe('Just now');
        expect(safeFormatDistanceToNow(undefined)).toBe('Just now');
        expect(safeFormatDistanceToNow('')).toBe('Just now');
    });
});
