import { describe, expect, it } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { commandSetup, partnerOrgInsert } from '../test/commandTestUtils';

import { publicPartnerFindMany } from './publicPartnerFindMany';
import { publicPartnerFindOneByPathName } from './publicPartnerFindOneByPathName';

describe('publicPartnerFindMany', () => {
    it('includes published partners and excludes unpublished ones', async () => {
        const { serverRuntime } = await commandSetup();
        const publishedId = await partnerOrgInsert('published-partner', {
            publishedAt: new Date('2024-01-01T00:00:00.000Z'),
        });
        const unpublishedId = await partnerOrgInsert('draft-partner', { publishedAt: null });

        const rows = await publicPartnerFindMany(serverRuntime);

        expect(rows.some((row) => row.partnerId === publishedId)).toBe(true);
        expect(rows.some((row) => row.partnerId === unpublishedId)).toBe(false);
    });
});

describe('publicPartnerFindOneByPathName', () => {
    it('returns the published partner by its current path name', async () => {
        const { serverRuntime } = await commandSetup();
        const pathName = `published-partner-${idCreate().slice(0, 8).toLowerCase()}`;
        const partnerId = await partnerOrgInsert('published-partner', {
            pathName,
            publishedAt: new Date('2024-01-01T00:00:00.000Z'),
        });

        const row = await publicPartnerFindOneByPathName({ pathName }, serverRuntime);

        expect(row).toMatchObject({ partnerId, pathName });
    });

    it('returns null for an unpublished partner path name', async () => {
        const { serverRuntime } = await commandSetup();
        const pathName = `draft-partner-${idCreate().slice(0, 8).toLowerCase()}`;
        await partnerOrgInsert('draft-partner', { pathName, publishedAt: null });

        await expect(publicPartnerFindOneByPathName({ pathName }, serverRuntime)).resolves.toBeNull();
    });
});
