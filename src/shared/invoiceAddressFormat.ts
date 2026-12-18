import { formatCountryName } from './formatCountryName';
import type { InvoiceAddressInput } from './invoiceAddressNormalize';
import type { Locale } from './locale';

/** Display lines for an invoice address, skipping blank optional fields. */
export function invoiceAddressFormatLines(address: InvoiceAddressInput, options: { locale: Locale }): string[] {
    const lines: string[] = [];
    const companyName = address.companyName?.trim();
    if (companyName) lines.push(companyName);
    const name = `${address.firstName} ${address.lastName}`.trim();
    if (name.length > 0) lines.push(name);
    const line1 = address.line1.trim();
    if (line1.length > 0) lines.push(line1);
    const line2 = address.line2?.trim();
    if (line2) lines.push(line2);
    const cityLine = [address.postalCode, address.city]
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .join(' ');
    if (cityLine.length > 0) lines.push(cityLine);
    const country = formatCountryName(address.country, options);
    if (country.length > 0) lines.push(country);
    const email = address.email?.trim();
    if (email) lines.push(email);
    return lines;
}

export function invoiceAddressFormatPlainText(address: InvoiceAddressInput, options: { locale: Locale }): string {
    return invoiceAddressFormatLines(address, options).join('\n');
}
