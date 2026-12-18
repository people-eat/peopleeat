import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { admins, cooks, partnerCooks } from '../db/schema';
import { adminMutationParent, commandSetup, partnerOrgInsert, testDb } from '../test/commandTestUtils';

import { adminPartnerCooksUpdate } from './adminPartnerCooksUpdate';

describe('adminPartnerCooksUpdate', () => {
    it('replaces the ordered partner cook assignment', async () => {
        const admin = await commandSetup.withUser({ firstName: 'partner-cooks-admin', lastName: 'User' });
        await testDb.insert(admins).values({ adminId: admin.user.userId });
        const partnerId = await partnerOrgInsert('Loft Co');
        const cook = await commandSetup.withUser({ firstName: 'Cook', lastName: 'Partner' });
        await testDb.insert(cooks).values({ cookId: cook.user.userId });

        const result = await adminPartnerCooksUpdate(
            adminMutationParent(admin.user.userId),
            { partnerId, cookIds: [cook.user.userId] },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: partnerId });
        const rows = await testDb.select().from(partnerCooks).where(eq(partnerCooks.partnerId, partnerId));
        expect(rows).toEqual([expect.objectContaining({ cookId: cook.user.userId, position: 0 })]);
    });

    it('rejects an unknown partner without publishing', async () => {
        const admin = await commandSetup.withUser({ firstName: 'partner-cooks-missing', lastName: 'User' });
        await testDb.insert(admins).values({ adminId: admin.user.userId });

        await expect(
            adminPartnerCooksUpdate(
                adminMutationParent(admin.user.userId),
                { partnerId: idCreate(), cookIds: [] },
                admin.requestingSession,
                admin.serverRuntime,
            ),
        ).rejects.toThrow(/partner not found/);

        expect(admin.serverRuntime.publish.adminUpdates).not.toHaveBeenCalled();
    });
});
