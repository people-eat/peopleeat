import { describe, expect, it } from 'vitest';

import { parseVenueBSearch } from './venueBSearch';

describe('parseVenueBSearch', () => {
    it('trims firstName and drops blanks', () => {
        expect(parseVenueBSearch({ firstName: ' Sophia ' })).toEqual({ firstName: 'Sophia' });
        expect(parseVenueBSearch({ firstName: '   ' })).toEqual({});
        expect(parseVenueBSearch({})).toEqual({});
    });
});
