import { createFileRoute } from '@tanstack/react-router';

import { environmentVariables } from '../server/env/environmentVariablesCreate';
import { robotsTxtBuild } from '../web/seo/robotsTxtBuild';
import { searchIndexingResponseHeaders } from '../web/seo/searchIndexingHeaders';

// Dynamic robots.txt — absolute `Sitemap:` via WEB_PAGE_URL; excludes API /
// server capture surfaces and legacy booking deep-link query params; enumerates
// AI crawlers with the same Disallow block. See discovery-geo.md.
// `SEARCH_NOINDEX` emits `Disallow: /` for every agent and omits `Sitemap:`.

export const Route = createFileRoute('/robots.txt')({
    server: {
        handlers: {
            GET: () =>
                new Response(robotsTxtBuild(environmentVariables.webPageUrl, { noindex: environmentVariables.searchNoindex }), {
                    status: 200,
                    headers: searchIndexingResponseHeaders('text/plain; charset=utf-8'),
                }),
        },
    },
});
