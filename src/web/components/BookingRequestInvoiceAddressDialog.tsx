import { toast } from 'sonner';
import { useMutation } from 'urql';

import { t } from '../../i18n/t';
import type { GqlCInvoiceAddress } from '../graphql/generated';
import { BookingRequestInvoiceAddressUpdateDocument } from '../graphql/generated';
import { useLocale } from '../hooks/useLocale';

import type { InvoiceAddressEditorSeed } from './InvoiceAddressEditor';
import { InvoiceAddressEditor } from './InvoiceAddressEditor';

type EventAddressFields = {
    addressLine1: string;
    addressLine2?: string | null;
    city: string;
    postCode: string;
    country: string;
};

type BookingRequestInvoiceAddressDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    bookingRequestId: string;
    invoiceAddress: GqlCInvoiceAddress | null;
    seed: InvoiceAddressEditorSeed;
    eventAddress?: EventAddressFields | null;
    onSaved?: () => void | Promise<void>;
};

/** Guest billing-address editor. Saves `BookingRequests.invoiceAddress`. */
export function BookingRequestInvoiceAddressDialog({
    open,
    onOpenChange,
    bookingRequestId,
    invoiceAddress,
    seed,
    eventAddress = null,
    onSaved,
}: BookingRequestInvoiceAddressDialogProps) {
    const locale = useLocale();
    const [, updateAddress] = useMutation(BookingRequestInvoiceAddressUpdateDocument);

    return (
        <InvoiceAddressEditor
            open={open}
            onOpenChange={onOpenChange}
            invoiceAddress={invoiceAddress}
            seed={seed}
            title={t(locale, 'profileCustomer', 'invoices.invoiceAddress.addTitle')}
            description={t(locale, 'profileCustomer', 'invoices.invoiceAddress.dialogBody')}
            reuse={
                eventAddress != null
                    ? {
                          label: t(locale, 'profileCustomer', 'invoices.invoiceAddress.reuseEvent'),
                          hint: t(locale, 'profileCustomer', 'invoices.invoiceAddress.reuseEventHint'),
                          appliedToast: t(locale, 'profileCustomer', 'invoices.invoiceAddress.eventApplied'),
                          address: eventAddress,
                      }
                    : null
            }
            onSubmit={async (value) => {
                const result = await updateAddress({ bookingRequestId, invoiceAddress: value });
                if (result.error || !result.data?.user.bookingRequestInvoiceAddressUpdate.success) {
                    toast.error(t(locale, 'common', 'saveFailed'));
                    return false;
                }
                await onSaved?.();
                return true;
            }}
        />
    );
}
