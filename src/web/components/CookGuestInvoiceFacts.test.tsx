import { render, screen } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import { i18nResourcesLoad } from '../../i18n/catalogCache';
import { i18nCreateSync } from '../../i18n/i18nCreate';

import { CookGuestInvoiceFacts } from './CookGuestInvoiceFacts';

let i18n: ReturnType<typeof i18nCreateSync>;

beforeAll(async () => {
    await i18nResourcesLoad('en', ['profileCook', 'common']);
    i18n = i18nCreateSync('en', ['profileCook', 'common']);
    void i18n.use(initReactI18next);
});

const address = {
    companyName: 'Host GmbH',
    email: 'rechnung@host.de',
    firstName: 'Anna',
    lastName: 'Schmidt',
    country: 'DE',
    city: 'München',
    postalCode: '80331',
    line1: 'Marienplatz 1',
    line2: '',
};

describe('CookGuestInvoiceFacts', () => {
    it('shows catering amount and guest billing address', () => {
        render(
            <I18nextProvider i18n={i18n}>
                <CookGuestInvoiceFacts locale="en" amountCents={27_500} invoiceAddress={address} />
            </I18nextProvider>,
        );

        expect(screen.getByText('Invoice amount')).toBeTruthy();
        expect(screen.getByText((content) => content.includes('275'))).toBeTruthy();
        expect(screen.getByText('Host GmbH')).toBeTruthy();
        expect(screen.getByText('Anna Schmidt')).toBeTruthy();
        expect(screen.getByText('Marienplatz 1')).toBeTruthy();
        expect(screen.getByText('Germany')).toBeTruthy();
        expect(screen.getByText('rechnung@host.de')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Copy amount' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Copy address' })).toBeTruthy();
    });

    it('shows an empty state when the guest has no billing address', () => {
        render(
            <I18nextProvider i18n={i18n}>
                <CookGuestInvoiceFacts locale="en" amountCents={10_000} invoiceAddress={null} />
            </I18nextProvider>,
        );

        expect(screen.getByText('The guest has not saved a billing address yet.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Copy address' })).toBeNull();
    });
});
