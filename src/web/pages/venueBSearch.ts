export type VenueBSearch = {
    firstName?: string;
};

export function parseVenueBSearch(search: Record<string, unknown>): VenueBSearch {
    const firstName = typeof search.firstName === 'string' && search.firstName.trim().length > 0 ? search.firstName.trim() : undefined;
    return { firstName };
}
