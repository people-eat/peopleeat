import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { i18nResourcesLoad } from '../../i18n/catalogCache';

import { BookingRequestOfferPaymentDocumentPage } from './BookingRequestOfferPaymentDocumentPage';

const paidAt = new Date('2026-06-01T16:00:00.000Z');
const eventAt = new Date('2026-06-20T17:00:00.000Z');

const invoiceAddress = {
    companyName: null,
    email: null,
    firstName: 'Ada',
    lastName: 'Lovelace',
    country: 'DE',
    city: 'Berlin',
    postalCode: '10115',
    line1: 'Musterstraße 1',
    line2: '',
};

beforeAll(async () => {
    await i18nResourcesLoad('de', ['common', 'publicBooking']);
    await i18nResourcesLoad('en', ['common', 'publicBooking']);
});

describe('BookingRequestOfferPaymentDocumentPage', () => {
    it('renders a German peopleeat guest proforma without a fee breakdown', () => {
        render(
            <BookingRequestOfferPaymentDocumentPage
                kind="peopleeat-guest-preview"
                locale="de"
                timeZone="Europe/Berlin"
                paidAt={paidAt}
                eventAt={eventAt}
                bookingRequestId="br-receipt-1"
                occasion="Geburtstag"
                counterpartyName="Marie"
                feeCents={1_300}
                billTo={invoiceAddress}
            />,
        );

        expect(screen.getByRole('heading', { name: 'Proformarechnung' })).toBeTruthy();
        expect(screen.getByText('Marie')).toBeTruthy();
        expect(screen.getByText('br-receipt-1')).toBeTruthy();
        expect(screen.getByText(/Keine Steuerrechnung/)).toBeTruthy();
        expect(screen.getByText('Deutschland')).toBeTruthy();
        expect(screen.getByText(/13,00/)).toBeTruthy();
        expect(screen.queryByText(/200,00/)).toBeNull();
    });

    it('renders an English catering guest preview that is not the cook invoice', () => {
        render(
            <BookingRequestOfferPaymentDocumentPage
                kind="catering-guest-preview"
                locale="en"
                timeZone="Europe/Berlin"
                paidAt={paidAt}
                eventAt={eventAt}
                bookingRequestId="br-receipt-1"
                occasion="Birthday"
                cookName="Marie"
                guestName="Ada Lovelace"
                menuPriceCents={20_000}
                addonPriceCents={0}
                travelExpensesCents={2_500}
                invoiceAddress={invoiceAddress}
            />,
        );

        expect(screen.getByRole('heading', { name: 'Catering invoice preview' })).toBeTruthy();
        expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0);
        expect(screen.getByText(/not the cook's invoice/i)).toBeTruthy();
        expect(screen.getByText('Germany')).toBeTruthy();
        expect(screen.getByText(/200.00|200,00/)).toBeTruthy();
        expect(screen.getByText(/225.00|225,00/)).toBeTruthy();
    });

    it('renders a cook worksheet with tax blanks', () => {
        render(
            <BookingRequestOfferPaymentDocumentPage
                kind="catering-cook-worksheet"
                locale="en"
                timeZone="Europe/Berlin"
                paidAt={paidAt}
                eventAt={eventAt}
                bookingRequestId="br-receipt-1"
                occasion="Birthday"
                cookName="Marie"
                guestName="Ada Lovelace"
                menuPriceCents={20_000}
                addonPriceCents={1_000}
                travelExpensesCents={2_500}
                invoiceAddress={invoiceAddress}
            />,
        );

        expect(screen.getByRole('heading', { name: 'Invoice worksheet' })).toBeTruthy();
        expect(screen.getByText('Tax ID')).toBeTruthy();
        expect(screen.getByText('Invoice number')).toBeTruthy();
        expect(screen.getByText('VAT')).toBeTruthy();
        expect(screen.getByText(/Extras/)).toBeTruthy();
    });
});
