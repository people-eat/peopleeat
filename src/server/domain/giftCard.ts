export type GiftCardPaymentStatus = 'PREPARED' | 'PROCESSING' | 'PAYED';

export type GiftCardInvoiceAddress = {
    companyName?: string | null;
    /** Invoice delivery / EN 16931 buyer electronic address. Absent on rows saved before this field existed. */
    email?: string | null;
    firstName: string;
    lastName: string;
    country: string;
    city: string;
    postalCode: string;
    line1: string;
    line2: string;
};
