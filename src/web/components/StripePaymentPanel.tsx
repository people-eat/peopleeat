import { AddressElement, Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import type { Stripe, StripeAddressElementChangeEvent, StripeElementsOptions } from '@stripe/stripe-js';
// `/pure` + lazy import from callers: default `@stripe/stripe-js` injects js.stripe.com on import.
import { loadStripe } from '@stripe/stripe-js/pure';
import type { ReactNode } from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { t } from '../../i18n/t';
import type { Locale } from '../../shared';
import { invoiceAddressEmailIssue } from '../../shared';
import type { GqlCInvoiceAddressInput } from '../graphql/generated';

import { Input } from './base/input';

type StripePaymentPanelKind = 'SETUP_INTENT' | 'PAYMENT_INTENT';

export type StripePaymentPanelProps = {
    kind: StripePaymentPanelKind;
    clientSecret: string;
    publishableKey: string;
    locale: Locale;
    invoiceAddress: GqlCInvoiceAddressInput;
    onInvoiceAddressChange: (next: GqlCInvoiceAddressInput) => void;
    /** Parent sets `true` to trigger confirmSetup / confirmPayment. Reset to `false` before retrying. */
    confirm: boolean;
    onSuccess: () => void;
    onFailure: (message?: string) => void;
    defaultValues?: {
        name?: string;
        email?: string;
    };
    /**
     * Bump to remount AddressElement after programmatic default changes
     * (e.g. “use event address as invoice address”).
     */
    addressElementKey?: number;
    /** Rendered between Payment Element and Address Element (e.g. reuse-event-address CTA). */
    beforeAddress?: ReactNode;
};

/** Stripe may return this when confirm runs again after a successful confirm (e.g. effect re-entry). */
function isAlreadySucceededConfirmError(error: {
    code?: string;
    payment_intent?: { status?: string } | null;
    setup_intent?: { status?: string } | null;
}): boolean {
    if (error.code !== 'payment_intent_unexpected_state' && error.code !== 'setup_intent_unexpected_state') {
        return false;
    }
    return error.payment_intent?.status === 'succeeded' || error.setup_intent?.status === 'succeeded';
}

const stripePromiseCache = new Map<string, Promise<Stripe | null>>();

function stripePromiseGet(publishableKey: string, locale: Locale): Promise<Stripe | null> {
    const cacheKey = `${publishableKey}:${locale}`;
    const cached = stripePromiseCache.get(cacheKey);
    if (cached) return cached;
    const promise = loadStripe(publishableKey, {
        locale,
        developerTools: { assistant: { enabled: false } },
    });
    stripePromiseCache.set(cacheKey, promise);
    return promise;
}

function nameSplit(fullName: string): { firstName: string; lastName: string } {
    const trimmed = fullName.trim();
    const space = trimmed.indexOf(' ');
    if (space === -1) return { firstName: trimmed, lastName: '' };
    return { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1).trim() };
}

/** Map Stripe decline/code to bilingual copy — never surface raw English `error.message`. */
function stripeConfirmErrorMessage(error: { code?: string; decline_code?: string } | undefined, locale: Locale): string {
    const code = error?.decline_code ?? error?.code;
    const byCode = {
        card_declined: 'stripePayment.cardDeclined',
        expired_card: 'stripePayment.expiredCard',
        incorrect_cvc: 'stripePayment.incorrectCvc',
        insufficient_funds: 'stripePayment.insufficientFunds',
        processing_error: 'stripePayment.processingError',
        authentication_required: 'stripePayment.authenticationRequired',
        payment_intent_authentication_failure: 'stripePayment.authenticationFailed',
        setup_intent_authentication_failure: 'stripePayment.authenticationFailed',
    } as const;
    const key = code && code in byCode ? byCode[code as keyof typeof byCode] : 'stripePayment.failed';
    return t(locale, 'common', key);
}

function StripePaymentPanelForm({
    kind,
    locale,
    invoiceAddress,
    onInvoiceAddressChange,
    confirm,
    onSuccess,
    onFailure,
    defaultValues,
    addressElementKey = 0,
    beforeAddress,
}: Omit<StripePaymentPanelProps, 'clientSecret' | 'publishableKey'>) {
    const stripe = useStripe();
    const elements = useElements();
    const [addressComplete, setAddressComplete] = useState(false);
    const [emailError, setEmailError] = useState<string | undefined>(undefined);
    /** Stays true after a successful confirm until parent resets `confirm` — prevents double Stripe confirm. */
    const confirmingRef = useRef(false);

    function invoiceEmailErrorText(email: string, companyName: string): string | undefined {
        const issue = invoiceAddressEmailIssue(email, companyName);
        if (issue === 'required') return t(locale, 'common', 'invoiceAddress.emailRequired');
        if (issue === 'invalid') return t(locale, 'common', 'invoiceAddress.emailInvalid');
        return undefined;
    }

    const reportSuccess = useEffectEvent(() => {
        onSuccess();
    });
    const reportFailure = useEffectEvent((message?: string) => {
        onFailure(message);
    });

    useEffect(() => {
        if (!confirm) {
            confirmingRef.current = false;
            return;
        }
        if (confirmingRef.current) return;
        if (!stripe || !elements) return;
        if (!addressComplete) {
            reportFailure(t(locale, 'common', 'stripePayment.billingIncomplete'));
            return;
        }
        const emailIssue = invoiceEmailErrorText(invoiceAddress.email, invoiceAddress.companyName);
        if (emailIssue) {
            setEmailError(emailIssue);
            reportFailure(
                invoiceAddress.companyName.trim().length > 0 ? t(locale, 'common', 'stripePayment.invoiceEmailIncomplete') : emailIssue,
            );
            return;
        }

        confirmingRef.current = true;
        void (async () => {
            try {
                const returnUrl = typeof window !== 'undefined' ? window.location.href : undefined;
                const result =
                    kind === 'SETUP_INTENT'
                        ? await stripe.confirmSetup({
                              elements,
                              redirect: 'if_required',
                              confirmParams: returnUrl ? { return_url: returnUrl } : undefined,
                          })
                        : await stripe.confirmPayment({
                              elements,
                              redirect: 'if_required',
                              confirmParams: returnUrl ? { return_url: returnUrl } : undefined,
                          });

                if (result.error) {
                    if (isAlreadySucceededConfirmError(result.error)) {
                        reportSuccess();
                        return;
                    }
                    confirmingRef.current = false;
                    reportFailure(stripeConfirmErrorMessage(result.error, locale));
                    return;
                }
                reportSuccess();
            } catch {
                confirmingRef.current = false;
                reportFailure();
            }
        })();
    }, [addressComplete, confirm, elements, invoiceAddress.companyName, invoiceAddress.email, kind, locale, stripe]);

    function onAddressChange(event: StripeAddressElementChangeEvent) {
        setAddressComplete(event.complete);
        const { firstName, lastName } = nameSplit(event.value.name);
        const address = event.value.address;
        onInvoiceAddressChange({
            companyName: invoiceAddress.companyName,
            email: invoiceAddress.email,
            firstName,
            lastName,
            country: address.country,
            city: address.city,
            postalCode: address.postal_code,
            line1: address.line1,
            line2: address.line2 ?? '',
        });
    }

    const fromAddress = [invoiceAddress.firstName, invoiceAddress.lastName].filter(Boolean).join(' ').trim();
    const defaultName = defaultValues?.name ?? (fromAddress || undefined);

    return (
        <div className="grid gap-4">
            <PaymentElement
                options={{
                    defaultValues: {
                        billingDetails: {
                            name: defaultName,
                            email: defaultValues?.email,
                        },
                    },
                }}
            />

            {beforeAddress}

            <AddressElement
                key={addressElementKey}
                options={{
                    mode: 'billing',
                    defaultValues: {
                        name: defaultName,
                        address: {
                            line1: invoiceAddress.line1 || undefined,
                            line2: invoiceAddress.line2 || undefined,
                            city: invoiceAddress.city || undefined,
                            postal_code: invoiceAddress.postalCode || undefined,
                            country: invoiceAddress.country || 'DE',
                        },
                    },
                }}
                onChange={onAddressChange}
            />

            <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                    <label htmlFor="stripe-company-name" className="text-sm font-medium">
                        {t(locale, 'common', 'stripePayment.companyOptional')}
                    </label>
                    <Input
                        id="stripe-company-name"
                        type="text"
                        autoComplete="organization"
                        value={invoiceAddress.companyName}
                        onChange={(event) => {
                            const companyName = event.target.value;
                            onInvoiceAddressChange({
                                ...invoiceAddress,
                                companyName,
                            });
                            setEmailError(invoiceEmailErrorText(invoiceAddress.email, companyName));
                        }}
                        placeholder={t(locale, 'common', 'stripePayment.companyName')}
                    />
                </div>
                <div className="grid gap-1.5">
                    <label htmlFor="stripe-invoice-email" className="text-sm font-medium">
                        {t(locale, 'common', 'invoiceAddress.email')}
                    </label>
                    <Input
                        id="stripe-invoice-email"
                        type="email"
                        autoComplete="email"
                        value={invoiceAddress.email}
                        onChange={(event) => {
                            const email = event.target.value;
                            onInvoiceAddressChange({
                                ...invoiceAddress,
                                email,
                            });
                            setEmailError(invoiceEmailErrorText(email, invoiceAddress.companyName));
                        }}
                        onBlur={() => setEmailError(invoiceEmailErrorText(invoiceAddress.email, invoiceAddress.companyName))}
                        aria-required={invoiceAddress.companyName.trim().length > 0 || undefined}
                        aria-invalid={emailError != null || undefined}
                        aria-describedby={emailError ? 'stripe-invoice-email-error' : 'stripe-invoice-email-help'}
                    />
                    <p id="stripe-invoice-email-help" className="text-sm text-muted-foreground">
                        {t(locale, 'common', 'invoiceAddress.emailHelp')}
                    </p>
                    {emailError ? (
                        <p id="stripe-invoice-email-error" className="text-sm text-destructive" role="alert">
                            {emailError}
                        </p>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export function StripePaymentPanel(props: StripePaymentPanelProps) {
    const { clientSecret, publishableKey, locale } = props;
    const [stripePromise] = useState(() => stripePromiseGet(publishableKey, locale));

    const options: StripeElementsOptions = {
        clientSecret,
        locale,
        appearance: {
            theme: 'stripe',
            variables: {
                borderRadius: '6px',
            },
        },
    };

    return (
        <Elements stripe={stripePromise} options={options}>
            <StripePaymentPanelForm {...props} />
        </Elements>
    );
}
