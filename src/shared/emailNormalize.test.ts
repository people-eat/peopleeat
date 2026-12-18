import { describe, expect, it } from 'vitest';

import { emailFormatIsValid, emailNormalize } from './emailNormalize';

describe('emailNormalize', () => {
    it('trims and lowercases', () => {
        expect(emailNormalize('  Ada@Example.COM ')).toBe('ada@example.com');
    });
});

describe('emailFormatIsValid', () => {
    it('accepts a typical address and rejects blanks or missing domains', () => {
        expect(emailFormatIsValid('  Ada@Example.COM ')).toBe(true);
        expect(emailFormatIsValid('')).toBe(false);
        expect(emailFormatIsValid('not-an-email')).toBe(false);
    });
});
