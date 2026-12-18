/** Trim and lowercase for persist / uniqueness checks. */
export function emailNormalize(email: string): string {
    return email.trim().toLowerCase();
}

/** Practical format gate for write paths. Empty strings are not valid. */
export function emailFormatIsValid(email: string): boolean {
    const normalized = emailNormalize(email);
    return normalized.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}
