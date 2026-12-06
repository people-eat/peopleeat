import { DownloadIcon, FileTextIcon } from 'lucide-react';
import { useRef } from 'react';

import { t } from '../../i18n/t';
import type { Locale } from '../../shared/locale';

import { Button } from './base/button';

export function BookingRequestOfferInvoiceDownloadButton({ locale, href }: { locale: Locale; href: string }) {
    return (
        <Button type="button" variant="outline" size="sm" asChild>
            <a href={href} target="_blank" rel="noreferrer">
                <DownloadIcon />
                {t(locale, 'common', 'paymentDocument.downloadInvoice')}
            </a>
        </Button>
    );
}

export function bookingRequestOfferPaymentDocumentVisible(paymentStatus: string): boolean {
    return paymentStatus === 'PAYED' || paymentStatus === 'TRANSFERRED' || paymentStatus === 'PAYED_OUT_OF_SYSTEM';
}

export function BookingRequestOfferPaymentDocumentPanel({
    locale,
    title,
    description,
    file,
    busy = false,
    requested = false,
    notice,
    downloadInvoice = false,
    onRegenerate,
    onUpload,
    onRequest,
}: {
    locale: Locale;
    title: string;
    description: string;
    file: { url: string; filename: string } | null;
    busy?: boolean;
    requested?: boolean;
    notice?: string;
    downloadInvoice?: boolean;
    onRegenerate?: () => void;
    onUpload?: (file: File) => void;
    onRequest?: () => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const hasActions = onRegenerate != null || onUpload != null || onRequest != null;

    return (
        <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
            <div className="grid gap-1">
                <h2 className="text-sm font-medium text-foreground">{title}</h2>
                <p className="text-sm text-muted-foreground">{description}</p>
                {notice && !file ? <p className="text-sm text-foreground">{notice}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
                {file ? (
                    downloadInvoice ? (
                        <BookingRequestOfferInvoiceDownloadButton locale={locale} href={file.url} />
                    ) : (
                        <a
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline"
                        >
                            <FileTextIcon className="size-4 shrink-0" aria-hidden />
                            {file.filename}
                        </a>
                    )
                ) : requested && !onUpload ? (
                    <p className="text-sm text-muted-foreground">{t(locale, 'common', 'paymentDocument.invoiceRequested')}</p>
                ) : !hasActions || (onRequest && !requested) ? (
                    <p className="text-sm text-muted-foreground">{t(locale, 'common', 'paymentDocument.pending')}</p>
                ) : null}
                {onRegenerate ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRegenerate}>
                        {busy
                            ? t(locale, 'common', 'paymentDocument.generating')
                            : file
                              ? t(locale, 'common', 'paymentDocument.regeneratePdf')
                              : t(locale, 'common', 'paymentDocument.generatePdf')}
                    </Button>
                ) : null}
                {onUpload ? (
                    <>
                        <input
                            ref={inputRef}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="sr-only"
                            onChange={(event) => {
                                const next = event.target.files?.[0];
                                event.target.value = '';
                                if (next) onUpload(next);
                            }}
                        />
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
                            {busy
                                ? t(locale, 'common', 'paymentDocument.uploading')
                                : file
                                  ? t(locale, 'common', 'paymentDocument.replacePdf')
                                  : t(locale, 'common', 'paymentDocument.uploadPdf')}
                        </Button>
                    </>
                ) : null}
                {onRequest && !file && !requested ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRequest}>
                        {busy
                            ? t(locale, 'common', 'paymentDocument.requestingInvoice')
                            : t(locale, 'common', 'paymentDocument.requestInvoice')}
                    </Button>
                ) : null}
            </div>
        </section>
    );
}
