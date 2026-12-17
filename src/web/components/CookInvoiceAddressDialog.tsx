import { toast } from 'sonner';
import { useMutation } from 'urql';

import { t } from '../../i18n/t';
import type { GqlCCookTravelOriginAddress, GqlCInvoiceAddress } from '../graphql/generated';
import { ProfileCookFinancesInvoiceAddressUpdateDocument } from '../graphql/generated';
import { useLocale } from '../hooks/useLocale';

import type { InvoiceAddressEditorSeed } from './InvoiceAddressEditor';
import { InvoiceAddressEditor } from './InvoiceAddressEditor';

type CookInvoiceAddressDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    invoiceAddress: GqlCInvoiceAddress | null;
    travelOrigin: Pick<GqlCCookTravelOriginAddress, 'addressLine1' | 'addressLine2' | 'city' | 'postCode' | 'country'> | null;
    seed: InvoiceAddressEditorSeed;
};

/** Cook billing-address editor. Saves `Cooks.invoiceAddress` via `cook.update`. */
export function CookInvoiceAddressDialog({ open, onOpenChange, invoiceAddress, travelOrigin, seed }: CookInvoiceAddressDialogProps) {
    const locale = useLocale();
    const [, updateCook] = useMutation(ProfileCookFinancesInvoiceAddressUpdateDocument);
    const editing = invoiceAddress != null;

    return (
        <InvoiceAddressEditor
            open={open}
            onOpenChange={onOpenChange}
            invoiceAddress={invoiceAddress}
            seed={seed}
            title={
                editing
                    ? t(locale, 'profileCook', 'finances.invoiceAddress.editTitle')
                    : t(locale, 'profileCook', 'finances.invoiceAddress.addTitle')
            }
            description={t(locale, 'profileCook', 'finances.invoiceAddress.dialogBody')}
            reuse={
                travelOrigin != null
                    ? {
                          label: t(locale, 'profileCook', 'finances.invoiceAddress.reuseTravelOrigin'),
                          hint: t(locale, 'profileCook', 'finances.invoiceAddress.reuseTravelOriginHint'),
                          appliedToast: t(locale, 'profileCook', 'finances.invoiceAddress.travelOriginApplied'),
                          address: travelOrigin,
                      }
                    : null
            }
            onSubmit={async (value) => {
                const result = await updateCook({
                    input: {
                        invoiceAddress: value,
                    },
                });
                if (result.error || !result.data?.user.cook.update.success) {
                    toast.error(t(locale, 'common', 'saveFailed'));
                    return false;
                }
                toast.success(t(locale, 'profileCook', 'actions.saved'));
                return true;
            }}
        />
    );
}
