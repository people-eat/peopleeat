import { describe, expect, it } from 'vitest';

import { invoiceAddressAssert, invoiceAddressNormalize } from './invoiceAddressNormalize';

describe('invoiceAddressNormalize', () => {
    it('normalizes names, city, and collapses address whitespace', () => {
        expect(
            invoiceAddressNormalize({
                companyName: '  acme   gmbh ',
                email: '  Billing@Acme.DE ',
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
            email: 'billing@acme.de',
            firstName: 'Anna',
            lastName: 'Müller',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'hauptstrasse 1',
            line2: 'apt 2',
        });
    });

    it('clears blank company names and emails', () => {
        const normalized = invoiceAddressNormalize({
            companyName: '   ',
            email: '  ',
            firstName: 'Ada',
            lastName: 'Lovelace',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'Street 1',
            line2: '',
        });
        expect(normalized.companyName).toBeNull();
        expect(normalized.email).toBeNull();
    });

    it('accepts a complete ISO-alpha-2 address', () => {
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    email: 'ada@example.com',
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

    it('requires invoice email for private and business addresses', () => {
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
        ).toThrow('test: invoice email required');
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    companyName: 'Acme GmbH',
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    country: 'DE',
                    city: 'Berlin',
                    postalCode: '10115',
                    line1: 'Street 1',
                }),
                'test',
            ),
        ).toThrow('test: invoice email required');
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    companyName: 'Acme GmbH',
                    email: 'billing@acme.de',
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

    it('rejects an invalid invoice email', () => {
        expect(() =>
            invoiceAddressAssert(
                invoiceAddressNormalize({
                    email: 'not-an-email',
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    country: 'DE',
                    city: 'Berlin',
                    postalCode: '10115',
                    line1: 'Street 1',
                }),
                'test',
            ),
        ).toThrow('test: invoice email invalid');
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
