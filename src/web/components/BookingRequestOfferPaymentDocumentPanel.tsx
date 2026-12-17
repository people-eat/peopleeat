import { DownloadIcon, FileTextIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';

import { t } from '../../i18n/t';
import type { Locale } from '../../shared/locale';

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from './base/alert-dialog';
import { Button } from './base/button';
import { StatusAlert } from './base/status-alert';
import type { BookingRequestOfferInvoiceRequestedKind } from './BookingRequestOfferInvoiceRequestedHint';
import { BookingRequestOfferInvoiceRequestedHint } from './BookingRequestOfferInvoiceRequestedHint';

function BookingRequestOfferInvoiceRequestButton({
    locale,
    kind,
    busy = false,
    requestLabel,
    onRequest,
    onPrepare,
}: {
    locale: Locale;
    kind: 'peopleeat' | 'cookGuest';
    busy?: boolean;
    requestLabel?: string;
    onRequest: () => void;
    onPrepare?: () => boolean;
}) {
    const [open, setOpen] = useState(false);
    const peopleeat = kind === 'peopleeat';
    const label = requestLabel ?? t(locale, 'common', 'paymentDocument.requestInvoice');

    return (
        <>
            <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                    if (onPrepare && !onPrepare()) return;
                    setOpen(true);
                }}
            >
                {busy ? t(locale, 'common', 'paymentDocument.requestingInvoice') : label}
            </Button>
            <AlertDialog open={open} onOpenChange={setOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {t(
                                locale,
                                'common',
                                peopleeat ? 'paymentDocument.requestConfirmPeopleeatTitle' : 'paymentDocument.requestConfirmCookGuestTitle',
                            )}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {t(
                                locale,
                                'common',
                                peopleeat ? 'paymentDocument.requestConfirmPeopleeatBody' : 'paymentDocument.requestConfirmCookGuestBody',
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t(locale, 'common', 'cancel')}</AlertDialogCancel>
                        <AlertDialogAction onClick={onRequest}>{label}</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

function BookingRequestOfferInvoiceDownloadButton({ locale, href, label }: { locale: Locale; href: string; label?: string }) {
    return (
        <Button type="button" variant="outline" size="sm" asChild>
            <a href={href} target="_blank" rel="noreferrer">
                <DownloadIcon />
                {label ?? t(locale, 'common', 'paymentDocument.downloadInvoice')}
            </a>
        </Button>
    );
}

function BookingRequestOfferPreviewDownloadButton({
    locale,
    href,
    worksheet = false,
}: {
    locale: Locale;
    href: string;
    worksheet?: boolean;
}) {
    return (
        <BookingRequestOfferInvoiceDownloadButton
            locale={locale}
            href={href}
            label={t(locale, 'common', worksheet ? 'paymentDocument.downloadWorksheet' : 'paymentDocument.downloadPreview')}
        />
    );
}

export function BookingRequestOfferInvoiceListCell({
    locale,
    timeZone,
    file,
    previewFile = null,
    worksheetPreview = false,
    requestedAt = null,
    requestedLabel,
    requestLabel,
    kind,
    bookingRequestId,
    busy = false,
    onRequest,
    onRequestPrepare,
    onUpload,
}: {
    locale: Locale;
    timeZone: string;
    file: { url: string } | null;
    previewFile?: { url: string } | null;
    worksheetPreview?: boolean;
    requestedAt?: string | Date | null;
    requestedLabel: string;
    requestLabel?: string;
    kind: BookingRequestOfferInvoiceRequestedKind;
    bookingRequestId?: string;
    busy?: boolean;
    onRequest?: () => void;
    onRequestPrepare?: () => boolean;
    onUpload?: (file: File) => void;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    if (file) {
        return <BookingRequestOfferInvoiceDownloadButton locale={locale} href={file.url} />;
    }
    const requested = requestedAt != null;
    return (
        <div className="grid justify-items-start gap-1">
            {previewFile ? (
                <BookingRequestOfferPreviewDownloadButton locale={locale} href={previewFile.url} worksheet={worksheetPreview} />
            ) : null}
            {requested ? (
                <BookingRequestOfferInvoiceRequestedHint
                    locale={locale}
                    timeZone={timeZone}
                    requestedAt={requestedAt}
                    kind={onUpload ? 'cookGuestUpload' : kind}
                    bookingRequestId={bookingRequestId}
                    requestedLabel={requestedLabel}
                    presentation="popover"
                />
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
                        {busy ? t(locale, 'common', 'paymentDocument.uploading') : t(locale, 'common', 'paymentDocument.uploadPdf')}
                    </Button>
                </>
            ) : onRequest && !requested ? (
                <BookingRequestOfferInvoiceRequestButton
                    locale={locale}
                    kind={kind === 'cookGuest' ? 'cookGuest' : 'peopleeat'}
                    busy={busy}
                    requestLabel={requestLabel}
                    onRequest={onRequest}
                    onPrepare={onRequestPrepare}
                />
            ) : null}
        </div>
    );
}

export function bookingRequestOfferPaymentDocumentVisible(paymentStatus: string): boolean {
    return paymentStatus === 'PAYED' || paymentStatus === 'TRANSFERRED' || paymentStatus === 'PAYED_OUT_OF_SYSTEM';
}

export function BookingRequestOfferPaymentDocumentPanel({
    locale,
    timeZone,
    title,
    description,
    file,
    previewFile = null,
    worksheetPreview = false,
    busy = false,
    requestedAt = null,
    requestedLabel,
    kind,
    bookingRequestId,
    notice,
    facts,
    downloadInvoice = false,
    onRegenerate,
    onUpload,
    onRequest,
    onRequestPrepare,
}: {
    locale: Locale;
    timeZone?: string;
    title: string;
    description: string;
    file: { url: string; filename: string } | null;
    previewFile?: { url: string; filename: string } | null;
    worksheetPreview?: boolean;
    busy?: boolean;
    requestedAt?: string | Date | null;
    requestedLabel?: string;
    kind?: BookingRequestOfferInvoiceRequestedKind;
    bookingRequestId?: string;
    notice?: string;
    facts?: ReactNode;
    downloadInvoice?: boolean;
    onRegenerate?: () => void;
    onUpload?: (file: File) => void;
    onRequest?: () => void;
    onRequestPrepare?: () => boolean;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const requested = requestedAt != null;
    const hasActions = onRegenerate != null || onUpload != null || onRequest != null;
    const showRequestedHint = requested && !file && kind != null && timeZone != null;

    return (
        <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
            <div className="grid gap-1">
                <h2 className="text-sm font-medium text-foreground">{title}</h2>
                <p className="text-sm text-muted-foreground">{description}</p>
            </div>
            {facts ?? null}
            {showRequestedHint ? (
                <BookingRequestOfferInvoiceRequestedHint
                    locale={locale}
                    timeZone={timeZone}
                    requestedAt={requestedAt}
                    kind={onUpload ? 'cookGuestUpload' : kind}
                    bookingRequestId={bookingRequestId}
                    requestedLabel={requestedLabel ?? t(locale, 'common', 'paymentDocument.invoiceRequested')}
                    presentation="banner"
                />
            ) : notice && !file ? (
                <StatusAlert tone="info" title={notice} />
            ) : null}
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
                ) : previewFile ? (
                    <BookingRequestOfferPreviewDownloadButton locale={locale} href={previewFile.url} worksheet={worksheetPreview} />
                ) : !showRequestedHint && (!hasActions || (onRequest && !requested)) ? (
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
                    <BookingRequestOfferInvoiceRequestButton
                        locale={locale}
                        kind={kind === 'cookGuest' ? 'cookGuest' : 'peopleeat'}
                        busy={busy}
                        onRequest={onRequest}
                        onPrepare={onRequestPrepare}
                    />
                ) : null}
            </div>
        </section>
    );
}
