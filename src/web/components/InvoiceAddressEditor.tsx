import { useForm, useSelector } from '@tanstack/react-form';
import { ChevronLeftIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from 'urql';

import { t } from '../../i18n/t';
import { invoiceAddressEmailIssue, invoiceAddressEmailPrefill, invoiceAddressNormalize } from '../../shared/invoiceAddressNormalize';
import type { Locale } from '../../shared/locale';
import type { GqlCInvoiceAddress, GqlCInvoiceAddressEditorLocationSuggestionsQuery, GqlCInvoiceAddressInput } from '../graphql/generated';
import { InvoiceAddressEditorLocationSuggestionsDocument } from '../graphql/generated';
import { useIsMobile } from '../hooks/use-mobile';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useLocale } from '../hooks/useLocale';

import { Button } from './base/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from './base/combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './base/dialog';
import { Input } from './base/input';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from './base/sheet';

export type InvoiceAddressEditorSeed = {
    firstName: string;
    lastName: string;
    email: string;
};

type InvoiceAddressReuseSource = {
    label: string;
    hint: string;
    appliedToast: string;
    address: {
        addressLine1: string;
        addressLine2?: string | null;
        city: string;
        postCode: string;
        country: string;
    };
};

type InvoiceAddressReuseFields = InvoiceAddressReuseSource['address'];
type LocationSuggestion = GqlCInvoiceAddressEditorLocationSuggestionsQuery['currentSession']['locationSuggestions'][number];

export type InvoiceAddressEditorProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    invoiceAddress: GqlCInvoiceAddress | null;
    seed: InvoiceAddressEditorSeed;
    title: string;
    description: string;
    reuse?: InvoiceAddressReuseSource | null;
    onSubmit: (value: GqlCInvoiceAddressInput) => Promise<boolean>;
};

function formValuesFromAddress(invoiceAddress: GqlCInvoiceAddress | null, seed: InvoiceAddressEditorSeed): GqlCInvoiceAddressInput {
    if (invoiceAddress != null) {
        return {
            companyName: invoiceAddress.companyName ?? '',
            email: invoiceAddressEmailPrefill(invoiceAddress.email, seed.email),
            firstName: invoiceAddress.firstName,
            lastName: invoiceAddress.lastName,
            country: invoiceAddress.country,
            city: invoiceAddress.city,
            postalCode: invoiceAddress.postalCode,
            line1: invoiceAddress.line1,
            line2: invoiceAddress.line2 ?? '',
        };
    }
    return {
        companyName: '',
        email: invoiceAddressEmailPrefill(null, seed.email),
        firstName: seed.firstName,
        lastName: seed.lastName,
        country: 'DE',
        city: '',
        postalCode: '',
        line1: '',
        line2: '',
    };
}

function invoiceAddressFromReuse(origin: InvoiceAddressReuseFields, current: GqlCInvoiceAddressInput): GqlCInvoiceAddressInput {
    const country = origin.country.trim().toUpperCase();
    return {
        ...current,
        line1: origin.addressLine1,
        line2: origin.addressLine2 ?? '',
        city: origin.city,
        postalCode: origin.postCode,
        country: country.length === 2 ? country : current.country,
    };
}

function fieldErrorText(errors: unknown[]): string | undefined {
    const first = errors[0];
    return typeof first === 'string' && first.length > 0 ? first : undefined;
}

function requiredTrimmed(value: string, message: string): string | undefined {
    if (value.trim().length === 0) return message;
    return undefined;
}

function countryError(value: string, locale: Locale): string | undefined {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        return t(locale, 'common', 'invoiceAddress.countryRequired');
    }
    if (!/^[A-Za-z]{2}$/.test(trimmed)) {
        return t(locale, 'common', 'invoiceAddress.countryInvalid');
    }
    return undefined;
}

function stringFieldValidators(validate: (value: string) => string | undefined) {
    return {
        onChange: ({ value }: { value: string }) => validate(value),
        onBlur: ({ value }: { value: string }) => validate(value),
        onSubmit: ({ value }: { value: string }) => validate(value),
    };
}

function invoiceEmailError(email: string, companyName: string, locale: Locale): string | undefined {
    const issue = invoiceAddressEmailIssue(email, companyName);
    if (issue === 'required') return t(locale, 'common', 'invoiceAddress.emailRequired');
    if (issue === 'invalid') return t(locale, 'common', 'invoiceAddress.emailInvalid');
    return undefined;
}

function InvoiceAddressTextField({
    field,
    id,
    label,
    autoComplete,
    required,
    maxLength,
    type = 'text',
    help,
    helpId,
    submissionAttempts,
    transform,
}: {
    field: {
        name: string;
        state: { value: string; meta: { errors: unknown[]; isBlurred: boolean } };
        handleBlur: () => void;
        handleChange: (value: string) => void;
    };
    id: string;
    label: string;
    autoComplete: string;
    required?: boolean;
    maxLength?: number;
    type?: 'text' | 'email';
    help?: string;
    helpId?: string;
    submissionAttempts: number;
    transform?: (value: string) => string;
}) {
    const errorMessage = fieldErrorText(field.state.meta.errors);
    const showError = errorMessage != null && (field.state.meta.isBlurred || submissionAttempts > 0);
    const errorId = `${field.name}-error`;
    const describedBy = [showError ? errorId : null, helpId].filter(Boolean).join(' ') || undefined;

    return (
        <div className="grid content-start gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            <Input
                id={id}
                name={field.name}
                type={type}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(transform ? transform(event.target.value) : event.target.value)}
                autoComplete={autoComplete}
                maxLength={maxLength}
                aria-required={required || undefined}
                aria-invalid={showError || undefined}
                aria-describedby={describedBy}
            />
            {help && helpId ? (
                <p id={helpId} className="text-sm text-muted-foreground">
                    {help}
                </p>
            ) : null}
            {showError ? (
                <p id={errorId} className="text-sm text-destructive" role="alert">
                    {errorMessage}
                </p>
            ) : null}
        </div>
    );
}

const FORM_ID = 'invoice-address-form';

/** Controlled invoice-address editor. Full-page sheet below `md`, two-column dialog from `md` up. */
export function InvoiceAddressEditor({
    open,
    onOpenChange,
    invoiceAddress,
    seed,
    title,
    description,
    reuse = null,
    onSubmit,
}: InvoiceAddressEditorProps) {
    const locale = useLocale();
    const isMobile = useIsMobile();
    const [locationSearchText, setLocationSearchText] = useState('');
    const [selectedLocation, setSelectedLocation] = useState<LocationSuggestion | null>(null);

    const form = useForm({
        defaultValues: formValuesFromAddress(invoiceAddress, seed),
        onSubmit: async ({ value }) => {
            const normalized = invoiceAddressNormalize(value);
            const ok = await onSubmit({
                companyName: normalized.companyName ?? '',
                email: normalized.email ?? '',
                firstName: normalized.firstName,
                lastName: normalized.lastName,
                country: normalized.country,
                city: normalized.city,
                postalCode: normalized.postalCode,
                line1: normalized.line1,
                line2: normalized.line2,
            });
            if (ok) onOpenChange(false);
        },
    });

    const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
    const submissionAttempts = useSelector(form.store, (state) => state.submissionAttempts);
    const companyName = useSelector(form.store, (state) => state.values.companyName);
    const debouncedLocationSearch = useDebouncedValue(locationSearchText, 300);
    const [{ data: suggestionsData, fetching: suggestionsFetching }] = useQuery({
        query: InvoiceAddressEditorLocationSuggestionsDocument,
        variables: { searchText: debouncedLocationSearch, onlyFullAddresses: true },
        pause: !open || debouncedLocationSearch.trim().length < 3 || selectedLocation?.displayText === locationSearchText,
    });
    const suggestions = suggestionsData?.currentSession.locationSuggestions ?? [];

    useEffect(() => {
        if (open) {
            form.reset(formValuesFromAddress(invoiceAddress, seed));
            setLocationSearchText('');
            setSelectedLocation(null);
        }
    }, [form, invoiceAddress, open, seed.email, seed.firstName, seed.lastName]);

    function applyReuse() {
        if (reuse == null) return;
        const next = invoiceAddressFromReuse(reuse.address, form.store.state.values);
        form.setFieldValue('line1', next.line1);
        form.setFieldValue('line2', next.line2);
        form.setFieldValue('city', next.city);
        form.setFieldValue('postalCode', next.postalCode);
        form.setFieldValue('country', next.country);
        void form.validateAllFields('change');
        setLocationSearchText('');
        setSelectedLocation(null);
        toast.message(reuse.appliedToast);
    }

    function applySuggestion(suggestion: LocationSuggestion) {
        const structured = suggestion.structuredAddress;
        if (structured == null) return;
        const next = invoiceAddressFromReuse(structured, form.store.state.values);
        form.setFieldValue('line1', next.line1);
        form.setFieldValue('line2', next.line2);
        form.setFieldValue('city', next.city);
        form.setFieldValue('postalCode', next.postalCode);
        form.setFieldValue('country', next.country);
        void form.validateAllFields('change');
        setSelectedLocation(suggestion);
        setLocationSearchText(suggestion.displayText);
    }

    const backLabel = t(locale, 'common', 'invoiceAddress.back');

    const identityFields = (
        <div className="grid content-start gap-4">
            {reuse != null ? (
                <div className="grid gap-2">
                    <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={applyReuse}>
                        {reuse.label}
                    </Button>
                    <p className="text-sm text-muted-foreground">{reuse.hint}</p>
                </div>
            ) : null}

            <form.Field name="companyName">
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-company"
                        label={t(locale, 'common', 'stripePayment.companyOptional')}
                        autoComplete="organization"
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
            <form.Field
                name="email"
                validators={{
                    onChangeListenTo: ['companyName'],
                    onChange: ({ value, fieldApi }) => invoiceEmailError(value, fieldApi.form.getFieldValue('companyName'), locale),
                    onBlur: ({ value, fieldApi }) => invoiceEmailError(value, fieldApi.form.getFieldValue('companyName'), locale),
                    onSubmit: ({ value, fieldApi }) => invoiceEmailError(value, fieldApi.form.getFieldValue('companyName'), locale),
                }}
            >
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-email"
                        label={t(locale, 'common', 'invoiceAddress.email')}
                        autoComplete="email"
                        type="email"
                        required={companyName.trim().length > 0}
                        help={t(locale, 'common', 'invoiceAddress.emailHelp')}
                        helpId="invoice-email-help"
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
            <form.Field
                name="firstName"
                validators={stringFieldValidators((value) =>
                    requiredTrimmed(value, t(locale, 'common', 'invoiceAddress.firstNameRequired')),
                )}
            >
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-first-name"
                        label={t(locale, 'common', 'invoiceAddress.firstName')}
                        autoComplete="given-name"
                        required
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
            <form.Field
                name="lastName"
                validators={stringFieldValidators((value) =>
                    requiredTrimmed(value, t(locale, 'common', 'invoiceAddress.lastNameRequired')),
                )}
            >
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-last-name"
                        label={t(locale, 'common', 'invoiceAddress.lastName')}
                        autoComplete="family-name"
                        required
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
        </div>
    );

    const addressFields = (
        <div className="grid content-start gap-4">
            <div className="grid gap-1.5">
                <span className="text-sm font-medium">{t(locale, 'common', 'invoiceAddress.searchAddress')}</span>
                <Combobox
                    filter={null}
                    items={suggestions.map((suggestion) => suggestion.displayText)}
                    value={selectedLocation?.displayText ?? null}
                    inputValue={locationSearchText}
                    onValueChange={(next) => {
                        if (next == null) return;
                        const match = suggestions.find((suggestion) => suggestion.displayText === next);
                        if (match) applySuggestion(match);
                    }}
                    onInputValueChange={(next) => {
                        setLocationSearchText(next);
                        if (selectedLocation && next !== selectedLocation.displayText) {
                            setSelectedLocation(null);
                        }
                    }}
                    itemToStringLabel={(item: string) => item}
                >
                    <ComboboxInput
                        className="w-full min-w-0"
                        placeholder={t(locale, 'common', 'invoiceAddress.searchAddress')}
                        showClear={false}
                    />
                    <ComboboxContent>
                        <ComboboxEmpty>
                            {suggestionsFetching
                                ? t(locale, 'common', 'invoiceAddress.searching')
                                : t(locale, 'common', 'invoiceAddress.noMatches')}
                        </ComboboxEmpty>
                        <ComboboxList>
                            {(item: string) => (
                                <ComboboxItem key={item} value={item}>
                                    {item}
                                </ComboboxItem>
                            )}
                        </ComboboxList>
                    </ComboboxContent>
                </Combobox>
                <p className="text-sm text-muted-foreground">{t(locale, 'common', 'invoiceAddress.searchAddressHint')}</p>
            </div>

            <form.Field
                name="line1"
                validators={stringFieldValidators((value) => requiredTrimmed(value, t(locale, 'common', 'invoiceAddress.line1Required')))}
            >
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-line1"
                        label={t(locale, 'common', 'invoiceAddress.line1')}
                        autoComplete="address-line1"
                        required
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
            <form.Field name="line2">
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-line2"
                        label={t(locale, 'common', 'invoiceAddress.line2')}
                        autoComplete="address-line2"
                        submissionAttempts={submissionAttempts}
                    />
                )}
            </form.Field>
            <div className="grid items-start gap-4 sm:grid-cols-[8rem_1fr]">
                <form.Field
                    name="postalCode"
                    validators={stringFieldValidators((value) =>
                        requiredTrimmed(value, t(locale, 'common', 'invoiceAddress.postalCodeRequired')),
                    )}
                >
                    {(field) => (
                        <InvoiceAddressTextField
                            field={field}
                            id="invoice-postal"
                            label={t(locale, 'common', 'invoiceAddress.postalCode')}
                            autoComplete="postal-code"
                            required
                            submissionAttempts={submissionAttempts}
                        />
                    )}
                </form.Field>
                <form.Field
                    name="city"
                    validators={stringFieldValidators((value) =>
                        requiredTrimmed(value, t(locale, 'common', 'invoiceAddress.cityRequired')),
                    )}
                >
                    {(field) => (
                        <InvoiceAddressTextField
                            field={field}
                            id="invoice-city"
                            label={t(locale, 'common', 'invoiceAddress.city')}
                            autoComplete="address-level2"
                            required
                            submissionAttempts={submissionAttempts}
                        />
                    )}
                </form.Field>
            </div>
            <form.Field name="country" validators={stringFieldValidators((value) => countryError(value, locale))}>
                {(field) => (
                    <InvoiceAddressTextField
                        field={field}
                        id="invoice-country"
                        label={t(locale, 'common', 'invoiceAddress.country')}
                        autoComplete="country"
                        required
                        maxLength={2}
                        help={t(locale, 'common', 'invoiceAddress.countryHelp')}
                        helpId="invoice-country-help"
                        submissionAttempts={submissionAttempts}
                        transform={(value) => value.toUpperCase().slice(0, 2)}
                    />
                )}
            </form.Field>
        </div>
    );

    const formBody = (
        <form
            id={FORM_ID}
            className="grid items-start gap-6 md:grid-cols-2 md:gap-8"
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void form.handleSubmit();
            }}
        >
            {identityFields}
            {addressFields}
        </form>
    );

    const actionButtons = (
        <>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
                {t(locale, 'common', 'cancel')}
            </Button>
            <Button type="submit" form={FORM_ID} disabled={isSubmitting}>
                {isSubmitting ? t(locale, 'common', 'saving') : t(locale, 'common', 'save')}
            </Button>
        </>
    );

    if (isMobile) {
        return (
            <Sheet open={open} onOpenChange={onOpenChange}>
                <SheetContent
                    side="right"
                    showCloseButton={false}
                    className="h-dvh w-full max-w-none gap-0 overflow-hidden border-0 p-0 sm:max-w-none"
                >
                    <div className="flex shrink-0 items-center bg-background px-[max(0.75rem,env(safe-area-inset-left))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
                        <SheetClose asChild>
                            <Button type="button" variant="outline">
                                <ChevronLeftIcon />
                                {backLabel}
                            </Button>
                        </SheetClose>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-6 pt-2 pb-4">
                        <SheetHeader className="mb-4 gap-1 p-0 text-left">
                            <SheetTitle>{title}</SheetTitle>
                            <SheetDescription>{description}</SheetDescription>
                        </SheetHeader>
                        {formBody}
                    </div>
                    <SheetFooter className="shrink-0 border-t bg-background px-[max(1.5rem,env(safe-area-inset-left))] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row">
                        {actionButtons}
                    </SheetFooter>
                </SheetContent>
            </Sheet>
        );
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                {formBody}
                <DialogFooter>{actionButtons}</DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
