import { environmentVariables } from '../../server/env/environmentVariablesCreate';

/** `X-Robots-Tag` plus the usual discovery `Cache-Control` for sitemap / robots / llms. */
export function searchIndexingResponseHeaders(contentType: string, cacheControl = 'public, max-age=3600'): Record<string, string> {
    const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
    };
    if (environmentVariables.searchNoindex) {
        headers['X-Robots-Tag'] = 'noindex, nofollow';
    }
    return headers;
}
