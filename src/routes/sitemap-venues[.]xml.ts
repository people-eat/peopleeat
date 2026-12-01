import { createFileRoute } from '@tanstack/react-router';

import { db } from '../server/db';
import { environmentVariables } from '../server/env/environmentVariablesCreate';
import { publicPublishedPartnerVenuesFindMany } from '../server/utils/contentPageFind';
import { contentSitemapXmlBuild } from '../web/seo/contentSitemapXmlBuild';
import { searchIndexingResponseHeaders } from '../web/seo/searchIndexingHeaders';

export const Route = createFileRoute('/sitemap-venues.xml')({
    server: {
        handlers: {
            GET: async () => {
                const xmlHeaders = searchIndexingResponseHeaders('application/xml; charset=utf-8');
                if (environmentVariables.searchNoindex) {
                    return new Response(contentSitemapXmlBuild(environmentVariables.webPageUrl, []), {
                        status: 200,
                        headers: xmlHeaders,
                    });
                }
                const rows = await publicPublishedPartnerVenuesFindMany(db);
                const body = contentSitemapXmlBuild(
                    environmentVariables.webPageUrl,
                    rows.map((row) => ({
                        path: `/venues/${row.pathName}`,
                        lastmod: row.updatedAt.toISOString(),
                    })),
                );
                return new Response(body, {
                    status: 200,
                    headers: xmlHeaders,
                });
            },
        },
    },
});
