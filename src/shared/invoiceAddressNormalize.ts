import { textNormalizeSingleLine, textNormalizeTitled } from './textNormalize';

export type InvoiceAddressInput = {
    companyName?: string | null;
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
    firstName: string;
    lastName: string;
    country: string;
    city: string;
    postalCode: string;
    line1: string;
    line2: string;
};

/** Normalize invoice name / address fields for Stripe and persisted JSON. */
export function invoiceAddressNormalize(input: InvoiceAddressInput): InvoiceAddressNormalized {
    const companyNameRaw = input.companyName == null ? '' : textNormalizeTitled(input.companyName);
    return {
        companyName: companyNameRaw.length === 0 ? null : companyNameRaw,
        firstName: textNormalizeTitled(input.firstName),
        lastName: textNormalizeTitled(input.lastName),
        country: textNormalizeSingleLine(input.country).toUpperCase(),
        city: textNormalizeTitled(input.city),
        postalCode: textNormalizeSingleLine(input.postalCode),
        line1: textNormalizeSingleLine(input.line1),
        line2: textNormalizeSingleLine(input.line2 ?? ''),
    };
}

/** Reject blank required fields or a non ISO-alpha-2 country. `context` prefixes the error. */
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
}
