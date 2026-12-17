import { expect, test } from '@playwright/test';

import { idCreate } from '../src/shared/idCreate';

import { actorClose, actorCreate } from './fixtures/actors';
import { berlinAddress, seedBookingRequest, seedBookingRequestOffer, seedCook, seedCustomer } from './fixtures/db';

test('customer invoices sidebar lists paid events and empty state', async ({ browser }) => {
    const token = idCreate().slice(0, 8);
    const occasion = `E2E Invoices ${token}`;
    const cookFirstName = `Chef${token}`;

    const emptyCustomerSeed = await seedCustomer({ firstName: 'E2E', lastName: `EmptyInv-${token}` });
    const paidCustomerSeed = await seedCustomer({ firstName: 'E2E', lastName: `PaidInv-${token}` });
    const cookSeed = await seedCook({
        firstName: cookFirstName,
        lastName: `Cook-${token}`,
        emailPrefix: 'e2e-cook-invoices',
        travelOrigin: berlinAddress,
        maximumTravelDistance: 100,
    });
    const { bookingRequestId } = await seedBookingRequest({
        customerUserId: paidCustomerSeed.userId,
        occasion,
        exactEventAddress: {
            ...berlinAddress,
            latitude: 52.53,
            longitude: 13.41,
        },
    });
    await seedBookingRequestOffer({
        bookingRequestId,
        cookId: cookSeed.userId,
        paymentStatus: 'PAYED',
    });

    const emptyCustomer = await actorCreate(browser, emptyCustomerSeed);
    const paidCustomer = await actorCreate(browser, paidCustomerSeed);

    try {
        await emptyCustomer.page.goto('/en/profile/invoices');
        await expect(emptyCustomer.page.getByRole('navigation').getByRole('link', { name: 'Invoices' })).toBeVisible();
        await expect(emptyCustomer.page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible();
        await expect(emptyCustomer.page.getByText('No invoices yet')).toBeVisible();
        await emptyCustomer.page.getByRole('link', { name: 'Go to booking requests' }).click();
        await expect(emptyCustomer.page).toHaveURL(/\/en\/profile\/booking-requests$/);

        await paidCustomer.page.goto('/en/profile/invoices');
        await expect(paidCustomer.page.getByRole('heading', { name: 'Invoices', level: 1 })).toBeVisible();
        await expect(paidCustomer.page.getByText(occasion)).toBeVisible();
        await expect(paidCustomer.page.getByRole('button', { name: 'Request peopleeat invoice' })).toBeVisible();
        await expect(paidCustomer.page.getByRole('button', { name: 'Request cook invoice' })).toBeVisible();
        await expect(paidCustomer.page.getByRole('link', { name: 'Open offer' })).toBeVisible();
    } finally {
        await actorClose(emptyCustomer);
        await actorClose(paidCustomer);
    }
});
