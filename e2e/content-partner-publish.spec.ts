import { expect, test } from '@playwright/test';

import { idCreate } from '../src/shared/idCreate';

import { actorClose, actorCreate, actorCreateAnonymous } from './fixtures/actors';
import { contentPageIdentityFill, contentPagePublicVisibilityAssert, contentPagePublish, contentPageSave } from './fixtures/contentPageUi';
import { seedAdmin } from './fixtures/db';
import { clickUntilUrl } from './fixtures/ui';

/**
 * Admin creates a partner + first venue (draft). New partner opens the partner
 * company editor; public partner list/detail stay hidden until publish.
 */
test('admin creates partner draft then publishes to public', async ({ browser }) => {
    const token = idCreate().slice(0, 8);
    // pathName is lowercased on save; public URLs must match.
    const pathName = `e2e-partner-${token.toLowerCase()}`;
    const title = `E2E Partner Title ${token}`;
    const headline = `E2E Partner Headline ${token}`;

    const adminSeed = await seedAdmin();
    const admin = await actorCreate(browser, adminSeed);
    const anonymous = await actorCreateAnonymous(browser);

    try {
        await admin.page.goto('/en/admin/partners');
        await clickUntilUrl(
            admin.page,
            // Header + empty-state both expose "New partner"; prefer the header CTA.
            admin.page.getByRole('button', { name: 'New partner' }).first(),
            /\/en\/admin\/partners\/?$/,
            /\/en\/admin\/partners\/[^/]+$/,
        );
        await expect(admin.page.getByText('Status: Draft')).toBeVisible();

        await contentPageIdentityFill(admin.page, { pathName, title, headline });
        await contentPageSave(admin.page);

        await contentPagePublicVisibilityAssert(anonymous.page, {
            listPath: '/en/partners',
            detailPath: `/en/partners/${pathName}`,
            title,
            headline,
            published: false,
        });

        await contentPagePublish(admin.page);

        await contentPagePublicVisibilityAssert(anonymous.page, {
            listPath: '/en/partners',
            detailPath: `/en/partners/${pathName}`,
            title,
            headline,
            published: true,
        });
    } finally {
        await Promise.all([actorClose(admin), actorClose(anonymous)]);
    }
});

/**
 * Admin creates a partner, then Add venue to open that venue editor, and
 * publishes so `/venues` list + detail become visible.
 */
test('admin creates venue draft then publishes to public', async ({ browser }) => {
    const token = idCreate().slice(0, 8);
    const pathName = `e2e-venue-${token.toLowerCase()}`;
    const title = `E2E Venue Title ${token}`;
    const headline = `E2E Venue Headline ${token}`;

    const adminSeed = await seedAdmin();
    const admin = await actorCreate(browser, adminSeed);
    const anonymous = await actorCreateAnonymous(browser);

    try {
        await admin.page.goto('/en/admin/partners');
        await clickUntilUrl(
            admin.page,
            admin.page.getByRole('button', { name: 'New partner' }).first(),
            /\/en\/admin\/partners\/?$/,
            /\/en\/admin\/partners\/[^/]+$/,
        );

        await admin.page.goto('/en/admin/partners');
        // "Add venue" inserts and navigates to that venue. A raw `.first()` card
        // can open a leftover draft from an earlier spec in this file.
        await clickUntilUrl(
            admin.page,
            admin.page.getByRole('button', { name: 'Add venue' }).first(),
            /\/en\/admin\/partners\/?$/,
            /\/en\/admin\/partner-venues\/[^/]+$/,
        );
        await expect(admin.page.getByText('Status: Draft')).toBeVisible();

        await contentPageIdentityFill(admin.page, { pathName, title, headline });
        await contentPageSave(admin.page);
        await expect(admin.page.getByRole('textbox', { name: 'Path (slug)' })).toHaveValue(pathName);

        await contentPagePublicVisibilityAssert(anonymous.page, {
            listPath: '/en/venues',
            detailPath: `/en/venues/${pathName}`,
            title,
            headline,
            published: false,
        });

        await contentPagePublish(admin.page);

        await contentPagePublicVisibilityAssert(anonymous.page, {
            listPath: '/en/venues',
            detailPath: `/en/venues/${pathName}`,
            title,
            headline,
            published: true,
        });
    } finally {
        await Promise.all([actorClose(admin), actorClose(anonymous)]);
    }
});
