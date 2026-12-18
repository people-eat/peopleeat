import { emailFormatIsValid, emailNormalize } from './emailNormalize';
import { textNormalizeSingleLine, textNormalizeTitled } from './textNormalize';

export type InvoiceAddressInput = {
    companyName?: string | null;
    email?: string | null;
    firstName: string;
    lastName: string;
    country: string;
    city: string;
    postalCode: string;
    line1: string;
    line2?: string | null;
};

export type InvoiceAddressNormalized = {
    companyName: string | null;
    email: string | null;
    firstName: string;
    lastName: string;
    country: string;
    city: string;
    postalCode: string;
    line1: string;
    line2: string;
};

/** Prefill stored invoice email, falling back to the account email. */
export function invoiceAddressEmailPrefill(stored: string | null | undefined, accountEmail: string | null | undefined): string {
    const fromStored = stored?.trim() ?? '';
    if (fromStored.length > 0) return fromStored;
    return accountEmail?.trim() ?? '';
}

/** Form/command gate: company requires email; a filled email must be valid. */
export function invoiceAddressEmailIssue(email: string, companyName: string): 'required' | 'invalid' | null {
    const trimmed = email.trim();
    if (companyName.trim().length > 0 && trimmed.length === 0) return 'required';
    if (trimmed.length > 0 && !emailFormatIsValid(email)) return 'invalid';
    return null;
}

/** Normalize invoice name / address fields for Stripe and persisted JSON. */
export function invoiceAddressNormalize(input: InvoiceAddressInput): InvoiceAddressNormalized {
    const companyNameRaw = input.companyName == null ? '' : textNormalizeTitled(input.companyName);
    const emailRaw = input.email == null ? '' : emailNormalize(input.email);
    return {
        companyName: companyNameRaw.length === 0 ? null : companyNameRaw,
        email: emailRaw.length === 0 ? null : emailRaw,
        firstName: textNormalizeTitled(input.firstName),
        lastName: textNormalizeTitled(input.lastName),
        country: textNormalizeSingleLine(input.country).toUpperCase(),
        city: textNormalizeTitled(input.city),
        postalCode: textNormalizeSingleLine(input.postalCode),
        line1: textNormalizeSingleLine(input.line1),
        line2: textNormalizeSingleLine(input.line2 ?? ''),
    };
}

/** Reject blank required fields, a non ISO-alpha-2 country, or a company without invoice email. `context` prefixes the error. */
export function invoiceAddressAssert(invoiceAddress: InvoiceAddressNormalized, context: string): void {
    const required = [
        invoiceAddress.firstName,
        invoiceAddress.lastName,
        invoiceAddress.country,
        invoiceAddress.city,
        invoiceAddress.postalCode,
        invoiceAddress.line1,
    ];
    if (required.some((value) => value.trim().length === 0)) {
        throw new Error(`${context}: invoice address incomplete`);
    }
    if (!/^[A-Za-z]{2}$/.test(invoiceAddress.country)) {
        throw new Error(`${context}: invoice country must be ISO alpha-2`);
    }
    if (invoiceAddress.email != null && !emailFormatIsValid(invoiceAddress.email)) {
        throw new Error(`${context}: invoice email invalid`);
    }
    if (invoiceAddress.companyName != null && invoiceAddress.email == null) {
        throw new Error(`${context}: invoice email required when company name is set`);
    }
}
