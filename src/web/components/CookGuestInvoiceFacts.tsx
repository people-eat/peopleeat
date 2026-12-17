import { CheckIcon, CopyIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { formatCurrency, invoiceAddressFormatLines, invoiceAddressFormatPlainText } from '../../shared';
import type { InvoiceAddressInput } from '../../shared';
import { useT } from '../hooks/useT';
import type { Locale } from '../utils/locale';

import { Button } from './base/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './base/dialog';

export type CookGuestInvoiceFactsAddress = InvoiceAddressInput;

export function CookGuestInvoiceFacts({
    locale,
    amountCents,
    invoiceAddress,
}: {
    locale: Locale;
    amountCents: number;
    invoiceAddress: CookGuestInvoiceFactsAddress | null;
}) {
    const { t } = useT('profileCook');
    const amountLabel = formatCurrency(amountCents, { locale });
    const addressLines = invoiceAddress != null ? invoiceAddressFormatLines(invoiceAddress, { locale }) : [];

    return (
        <div className="grid gap-4">
            <div className="grid gap-1">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('guestInvoice.amountLabel')}</p>
                    <CookGuestInvoiceCopyButton label={t('guestInvoice.copyAmount')} text={amountLabel} />
                </div>
                <p className="text-2xl/tight font-semibold tabular-nums text-foreground">{amountLabel}</p>
                <p className="text-sm text-muted-foreground">{t('guestInvoice.amountHint')}</p>
            </div>
            <div className="grid gap-1">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('guestInvoice.billingAddress')}</p>
                    {invoiceAddress != null ? (
                        <CookGuestInvoiceCopyButton
                            label={t('guestInvoice.copyAddress')}
                            text={invoiceAddressFormatPlainText(invoiceAddress, { locale })}
                        />
                    ) : null}
                </div>
                {addressLines.length > 0 ? (
                    <address className="grid gap-0.5 text-sm/relaxed text-foreground not-italic">
                        {addressLines.map((line, index) => (
                            <span key={`${index}:${line}`}>{line}</span>
                        ))}
                    </address>
                ) : (
                    <p className="text-sm text-muted-foreground">{t('guestInvoice.billingAddressMissing')}</p>
                )}
            </div>
        </div>
    );
}

export function CookGuestInvoiceFactsDialog({
    open,
    onOpenChange,
    locale,
    amountCents,
    invoiceAddress,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    locale: Locale;
    amountCents: number;
    invoiceAddress: CookGuestInvoiceFactsAddress | null;
}) {
    const { t } = useT('profileCook');
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{t('guestInvoice.dialogTitle')}</DialogTitle>
                    <DialogDescription>{t('guestInvoice.dialogBody')}</DialogDescription>
                </DialogHeader>
                <CookGuestInvoiceFacts locale={locale} amountCents={amountCents} invoiceAddress={invoiceAddress} />
            </DialogContent>
        </Dialog>
    );
}

function CookGuestInvoiceCopyButton({ label, text }: { label: string; text: string }) {
    const { t } = useT('profileCook');
    const [copied, setCopied] = useState(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    return (
        <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
                void (async () => {
                    try {
                        await navigator.clipboard.writeText(text);
                        toast.success(t('guestInvoice.copiedToast'));
                        setCopied(true);
                        if (timerRef.current) clearTimeout(timerRef.current);
                        timerRef.current = setTimeout(() => setCopied(false), 1500);
                    } catch {
                        toast.error(t('guestInvoice.copyFailed'));
                    }
                })();
            }}
            aria-label={copied ? t('guestInvoice.copied') : label}
        >
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {copied ? t('guestInvoice.copied') : label}
        </Button>
    );
}
