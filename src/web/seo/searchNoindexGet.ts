import { createIsomorphicFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';

import { environmentVariables } from '../../server/env/environmentVariablesCreate';

const SEARCH_NOINDEX_DATASET = 'searchNoindex';

// Site-wide noindex from `SEARCH_NOINDEX`. Server reads the env var. Client
// reads `data-search-noindex` on `<html>` (set by `RootDocument` during SSR)
// so client `head()` updates cannot flip demo/test pages back to index,follow.
export const searchNoindexGet: () => boolean = createIsomorphicFn()
    .server(() => environmentVariables.searchNoindex)
    .client(() => document.documentElement.dataset[SEARCH_NOINDEX_DATASET] === 'true');

export const searchNoindexResponseHeaderApply: () => void = createIsomorphicFn()
    .server(() => {
        if (environmentVariables.searchNoindex) {
            setResponseHeader('X-Robots-Tag', 'noindex, nofollow');
        }
    })
    .client(() => undefined);
