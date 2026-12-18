import { describe, expect, it } from 'vitest';

import { invoiceAddressFormatLines, invoiceAddressFormatPlainText } from './invoiceAddressFormat';

const address = {
    companyName: '  Host GmbH  ',
    email: '  rechnung@host.de  ',
    firstName: 'Anna',
    lastName: 'Schmidt',
    country: 'DE',
    city: 'München',
    postalCode: '80331',
    line1: 'Marienplatz 1',
    line2: '  c/o Büro  ',
};

describe('invoiceAddressFormatLines', () => {
    it('formats name, street, city, and localized country', () => {
        expect(invoiceAddressFormatLines(address, { locale: 'en' })).toEqual([
            'Host GmbH',
            'Anna Schmidt',
            'Marienplatz 1',
            'c/o Büro',
            '80331 München',
            'Germany',
            'rechnung@host.de',
        ]);
    });

    it('skips blank company and line2', () => {
        expect(invoiceAddressFormatLines({ ...address, companyName: '', email: '', line2: '   ' }, { locale: 'en' })).toEqual([
            'Anna Schmidt',
            'Marienplatz 1',
            '80331 München',
            'Germany',
        ]);
    });
});

describe('invoiceAddressFormatPlainText', () => {
    it('joins lines with newlines for clipboard copy', () => {
        expect(invoiceAddressFormatPlainText({ ...address, companyName: null, email: null, line2: '' }, { locale: 'de' })).toBe(
            'Anna Schmidt\nMarienplatz 1\n80331 München\nDeutschland',
        );
    });
});
