import { describe, expect, it } from 'vitest';

import { invoiceAddressAssert, invoiceAddressNormalize } from './invoiceAddressNormalize';

describe('invoiceAddressNormalize', () => {
    it('normalizes names, city, and collapses address whitespace', () => {
        expect(
            invoiceAddressNormalize({
                companyName: '  acme   gmbh ',
                firstName: '  anna ',
                lastName: '  müller  ',
                country: ' de ',
                city: '  berlin  ',
                postalCode: ' 10115 ',
                line1: '  hauptstrasse   1 ',
                line2: '  apt   2 ',
            }),
        ).toEqual({
            companyName: 'Acme gmbh',
            firstName: 'Anna',
            lastName: 'Müller',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'hauptstrasse 1',
            line2: 'apt 2',
        });
    });

    it('clears blank company names', () => {
        expect(
            invoiceAddressNormalize({
                companyName: '   ',
                firstName: 'Ada',
                lastName: 'Lovelace',
                country: 'DE',
                city: 'Berlin',
                postalCode: '10115',
                line1: 'Street 1',
                line2: '',
            }).companyName,
        ).toBeNull();
    });

    it('accepts a complete ISO-alpha-2 address', () => {
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    country: 'DE',
                    city: 'Berlin',
                    postalCode: '10115',
                    line1: 'Street 1',
                }),
                'test',
            ),
        ).not.toThrow();
    });

    it('rejects a blank required field and a non ISO country', () => {
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    country: 'DE',
                    city: '',
                    postalCode: '10115',
                    line1: 'Street 1',
                }),
                'test',
            ),
        ).toThrow('test: invoice address incomplete');
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    country: 'Deutschland',
                    city: 'Berlin',
                    postalCode: '10115',
                    line1: 'Street 1',
                }),
                'test',
            ),
        ).toThrow('test: invoice country must be ISO alpha-2');
    });
});
