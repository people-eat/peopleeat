import { useForm, useSelector } from '@tanstack/react-form';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowRightIcon, HelpCircleIcon, MinusIcon, PlusIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useMutation, useQuery } from 'urql';

import { t as translate } from '../../i18n/t';
import type { ExpansionMarket, Locale } from '../../shared';
import {
    bookingRequestMarketClosedFromMessage,
    expansionMarketComingToPhrase,
    expansionMarketFromCountry,
    formatCountryName,
    formatCurrency,
    formatTime,
    languageTagFromLocale,
} from '../../shared';
import { AppImage } from '../components/AppImage';
import { AUTH_USER_PROFILE_FORM_ID, AuthIdentityGate } from '../components/auth/AuthIdentityGate';
import { AuthIdentityGateLogOnFooter } from '../components/auth/AuthIdentityGateLogOnFooter';
import { sessionAuthPhase } from '../components/auth/sessionAuthPhase';
import { Button } from '../components/base/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '../components/base/combobox';
import { DatePicker } from '../components/base/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/base/dialog';
import { Input } from '../components/base/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/base/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../components/base/sheet';
import { Skeleton } from '../components/base/skeleton';
import { Tabs, TabsList, TabsTrigger } from '../components/base/tabs';
import { Textarea } from '../components/base/textarea';
import { BookingRequestMarketClosedNotice } from '../components/BookingRequestMarketClosedNotice';
import { Header } from '../components/Header';
import { SelectableChip } from '../components/SelectableChip';
import type {
    GqlCBookingRequestPlanBPageQuery,
    GqlCLocationSuggestion,
    GqlCUserBookingRequestExactEventAddressInput,
} from '../graphql/generated';
import {
    BookingRequestPlanBCreateDocument,
    BookingRequestPlanBExpectedMenuPriceRangeDocument,
    BookingRequestPlanBLocationSuggestionsDocument,
} from '../graphql/generated';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useLocale } from '../hooks/useLocale';
import { useT } from '../hooks/useT';
import type { QuestionsAndAnswersEntry } from '../sections/SectionQuestionsAndAnswers';
import { SITE_WHATSAPP_URL } from '../seo/seoConstants';
import { cn } from '../utils/cn';
import { DATE_FNS_LOCALE } from '../utils/dateFnsLocale';

import type { BookingRequestPlanBSearch, BookingRequestPlanBStep, BookingRequestPlanBValues } from './bookingRequestPlanBSearch';
import {
    bookingRequestPlanBCreateInputFromValues,
    bookingRequestPlanBDinnerTimeOptions,
    bookingRequestPlanBOccasionKeys,
    bookingRequestPlanBOccasionLabel,
    bookingRequestPlanBSearchEqual,
    bookingRequestPlanBSearchFromValues,
    bookingRequestPlanBValuesFromSearch,
} from './bookingRequestPlanBSearch';
import {
    bookingRequestFormDateTimeBoundsFromSearch,
    bookingRequestPlanCuisineKeys,
    bookingRequestPlanCuisineLabel,
    bookingRequestPlanCuisineSubtitle,
} from './bookingRequestPlanSearch';

const HERO_SRC = '/booking-request/booking-request-plan-b.png';
const EMAIL_FORM_ID = 'booking-request-plan-b-email';
const selectionControlClassName =
    'cursor-pointer outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

type PlanSession = GqlCBookingRequestPlanBPageQuery['currentSession'];
type PlanVenue = NonNullable<GqlCBookingRequestPlanBPageQuery['publicPartnerVenue']['findOne']>;
type PlanPartnerVenueOption = NonNullable<GqlCBookingRequestPlanBPageQuery['publicPartnerVenue']['findMany']>[number];
type VenueAddressSource = { locationAddress?: PlanVenue['locationAddress'] | PlanPartnerVenueOption['locationAddress'] | null };

function marketComingTo(market: ExpansionMarket, locale: Locale): string {
    return expansionMarketComingToPhrase(market, locale);
}

function addressFromSuggestion(suggestion: GqlCLocationSuggestion): GqlCUserBookingRequestExactEventAddressInput | null {
    const structured = suggestion.structuredAddress;
    if (!structured) return null;
    return {
        displayText: structured.displayText,
        latitude: structured.latitude,
        longitude: structured.longitude,
        addressLine1: structured.addressLine1,
        addressLine2: structured.addressLine2,
        city: structured.city,
        postCode: structured.postCode,
        state: structured.state,
        country: structured.country,
    };
}

function venueDefaultAddress(venue: VenueAddressSource | null | undefined): GqlCUserBookingRequestExactEventAddressInput | null {
    if (!venue?.locationAddress) return null;
    const address = venue.locationAddress;
    return {
        displayText: address.displayText,
        latitude: address.latitude,
        longitude: address.longitude,
        addressLine1: address.addressLine1,
        addressLine2: address.addressLine2,
        city: address.city,
        postCode: address.postCode,
        state: address.state,
        country: address.country,
    };
}

function planBFaqs(locale: Locale): ReadonlyArray<QuestionsAndAnswersEntry> {
    const ns = 'publicBooking' as const;
    const keys = ['included', 'after', 'chefs', 'tableware', 'cost', 'nonBinding'] as const;
    return keys.map((key) => ({
        question: translate(locale, ns, `planB.questions.faq.${key}.question`),
        answer: translate(locale, ns, `planB.questions.faq.${key}.answer`),
    }));
}

function sampleMenuCopy(cuisine: BookingRequestPlanBValues['cuisine'], locale: Locale) {
    const ns = 'publicBooking' as const;
    const cuisineLabel = bookingRequestPlanCuisineLabel(cuisine, locale);
    const courseKeys = ['starter', 'main', 'dessert'] as const;
    return {
        title: translate(locale, ns, `plan.sampleMenu.${cuisine}.title`),
        description: translate(locale, ns, 'plan.sampleMenu.description', { cuisine: cuisineLabel }),
        courses: courseKeys.map((course) => ({
            course: translate(locale, ns, `plan.sampleMenu.course.${course}`),
            title: translate(locale, ns, `plan.sampleMenu.${cuisine}.${course}.title`),
            description: translate(locale, ns, `plan.sampleMenu.${cuisine}.${course}.description`),
        })),
    };
}

function compactDateLabel(date: Date, locale: Locale): string {
    return new Intl.DateTimeFormat(languageTagFromLocale(locale), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(date);
}

function timeOptionValue(hour: number, minute: number): string {
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function fieldErrorText(errors: unknown[]): string | undefined {
    const first = errors[0];
    return typeof first === 'string' && first.length > 0 ? first : undefined;
}

function FieldError({ id, message, show }: { id: string; message?: string; show: boolean }) {
    if (!show || message == null) return null;
    return (
        <p id={id} className="text-sm text-destructive" role="alert">
            {message}
        </p>
    );
}

function ParticipantCountField({
    label,
    subtitle,
    value,
    min,
    disabled,
    invalid,
    errorId,
    onBlur,
    onChange,
}: {
    label: string;
    subtitle?: string;
    value: number;
    min: number;
    disabled: boolean;
    invalid?: boolean;
    errorId?: string;
    onBlur?: () => void;
    onChange: (next: number) => void;
}) {
    return (
        <div className="flex items-center justify-between gap-4 py-4">
            <div className="grid gap-0.5">
                <span className="text-base">{label}</span>
                {subtitle ? <span className="text-sm text-muted-foreground">{subtitle}</span> : null}
            </div>
            <div className="flex items-center gap-2" onBlur={onBlur}>
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-9 rounded-full"
                    disabled={disabled || value <= min}
                    aria-label={`- ${label}`}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? errorId : undefined}
                    onClick={() => onChange(Math.max(min, value - 1))}
                >
                    <MinusIcon className="size-4" />
                </Button>
                <span className="w-8 text-center text-xl tabular-nums">{value}</span>
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-9 rounded-full"
                    disabled={disabled}
                    aria-label={`+ ${label}`}
                    onClick={() => onChange(value + 1)}
                >
                    <PlusIcon className="size-4" />
                </Button>
            </div>
        </div>
    );
}

function RadioMark({ selected }: { selected: boolean }) {
    return (
        <span
            className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
                selected ? 'border-primary' : 'border-border bg-background',
            )}
            aria-hidden
        >
            {selected ? <span className="size-2.5 rounded-full bg-primary" /> : null}
        </span>
    );
}

export function BookingRequestPlanBPage({
    loaderData,
    search,
}: {
    loaderData: GqlCBookingRequestPlanBPageQuery;
    search: BookingRequestPlanBSearch;
}) {
    const locale = useLocale();
    const { t: tBooking } = useT('publicBooking');
    const navigate = useNavigate({ from: '/{-$locale}/booking-request/plan-b' });
    const [session, setSession] = useState<PlanSession>(loaderData.currentSession);
    const venue = loaderData.publicPartnerVenue.findOne ?? null;
    const partner = loaderData.publicPartner.findOne ?? null;
    const stayOptions = useMemo(
        () => (loaderData.publicPartnerVenue.findMany ?? []).filter((item) => item.locationAddress != null),
        [loaderData.publicPartnerVenue.findMany],
    );
    const onlyStay = stayOptions.length === 1 ? (stayOptions[0] ?? null) : null;
    const lockedStay = venue ?? onlyStay;
    const showStaySelect = venue == null && stayOptions.length > 1;
    const constrainLocation = venue != null || stayOptions.length > 0;
    const guestHost = venue ?? partner;
    const [startedSignedIn] = useState(() => sessionAuthPhase(loaderData.currentSession) === 'signedIn');
    const [step, setStep] = useState<BookingRequestPlanBStep>(() => search.step ?? 'evening');
    const [menuDialogOpen, setMenuDialogOpen] = useState(false);
    const [questionsOpen, setQuestionsOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [authBusy, setAuthBusy] = useState(false);
    const createStarted = useRef(false);
    const submitIntentRef = useRef<'taste' | 'create' | 'contact-auth' | null>(null);
    const scrollToEveningErrorRef = useRef(false);

    const venueAddress = useMemo(() => venueDefaultAddress(lockedStay), [lockedStay]);
    const [seeded] = useState(() => bookingRequestPlanBValuesFromSearch(search, venueAddress));
    const form = useForm({
        defaultValues: seeded,
        onSubmit: async ({ value }) => {
            const intent = submitIntentRef.current;
            submitIntentRef.current = null;
            if (intent === 'taste') {
                goToStep('taste');
                return;
            }
            if (intent === 'contact-auth') {
                proceedAfterEveningValid();
                return;
            }
            await createBookingNow(value);
        },
        onSubmitInvalid: () => {
            submitIntentRef.current = null;
            scrollToEveningErrorRef.current = true;
            setStep('evening');
        },
    });
    const values = useSelector(form.store, (state) => state.values);
    const submissionAttempts = useSelector(form.store, (state) => state.submissionAttempts);
    const [, createBooking] = useMutation(BookingRequestPlanBCreateDocument);

    const bounds = bookingRequestFormDateTimeBoundsFromSearch({
        minDateTime: search.minDateTime,
        maxDateTime: search.maxDateTime,
    });
    const authPhase = sessionAuthPhase(session);
    const closedMarket = values.exactEventAddress ? expansionMarketFromCountry(values.exactEventAddress.country) : null;
    const venueCity = values.exactEventAddress?.city || venueAddress?.city || '';
    const exactEventCountryName = values.exactEventAddress ? formatCountryName(values.exactEventAddress.country, { locale }) : '';

    const debouncedAdultCount = useDebouncedValue(values.adultCount, 250);
    const debouncedDiscountedCount = useDebouncedValue(values.discountedCount, 250);
    const [{ data: expectedPriceRangeData }] = useQuery({
        query: BookingRequestPlanBExpectedMenuPriceRangeDocument,
        variables: {
            participantsAdult: Math.max(1, debouncedAdultCount),
            participantsDiscounted: Math.max(0, debouncedDiscountedCount),
        },
    });
    const expectedPriceRange = expectedPriceRangeData?.bookingRequestExpectedMenuPriceRange ?? null;
    const expectedPriceRangeLabel =
        expectedPriceRange == null
            ? null
            : `${formatCurrency(expectedPriceRange.minAmountCents, { locale, maximumFractionDigits: 0 })}–${formatCurrency(expectedPriceRange.maxAmountCents, { locale, maximumFractionDigits: 0 })}`;
    const lastExpectedPriceRangeLabelRef = useRef<string | null>(null);
    if (expectedPriceRangeLabel) {
        lastExpectedPriceRangeLabelRef.current = expectedPriceRangeLabel;
    }
    const displayExpectedPriceRangeLabel = expectedPriceRangeLabel ?? lastExpectedPriceRangeLabelRef.current;

    const debouncedLocationSearch = useDebouncedValue(values.locationSearchText, 300);
    const [{ data: suggestionsData, fetching: suggestionsFetching }] = useQuery({
        query: BookingRequestPlanBLocationSuggestionsDocument,
        variables: { searchText: debouncedLocationSearch, onlyFullAddresses: true },
        pause: debouncedLocationSearch.trim().length < 3 || values.exactEventAddress?.displayText === values.locationSearchText,
    });
    const suggestions = suggestionsData?.currentSession.locationSuggestions ?? [];
    const suggestionsRef = useRef(suggestions);
    if (suggestions.length > 0) {
        suggestionsRef.current = suggestions;
    }
    const locationItems = useMemo(() => {
        const labels = suggestions.map((suggestion) => suggestion.displayText);
        const selected = values.exactEventAddress?.displayText;
        if (selected && !labels.includes(selected)) return [selected, ...labels];
        return labels;
    }, [suggestions, values.exactEventAddress?.displayText]);

    const syncSearch = useEffectEvent((nextValues: BookingRequestPlanBValues, nextStep: BookingRequestPlanBStep) => {
        const nextSearch = bookingRequestPlanBSearchFromValues({
            values: nextValues,
            step: nextStep,
            venueId: search.venueId,
            partnerId: search.partnerId,
            firstName: search.firstName,
            minDateTime: search.minDateTime,
            maxDateTime: search.maxDateTime,
        });
        if (bookingRequestPlanBSearchEqual(nextSearch, search)) return;
        void navigate({ search: nextSearch, replace: true, resetScroll: false });
    });

    const draftKey = JSON.stringify({
        adults: values.adultCount,
        children: values.discountedCount,
        dateTime: values.dateTime.toISOString(),
        cuisine: values.cuisine,
        address: values.exactEventAddress?.displayText ?? null,
        location: values.locationSearchText,
        message: values.originalMessage,
        redeemCode: values.redeemCode,
        occasionKey: values.occasionKey,
        occasionCustom: values.occasionCustom,
        step,
    });
    const debouncedDraftKey = useDebouncedValue(draftKey, 250);

    useEffect(() => {
        syncSearch(values, step);
    }, [debouncedDraftKey, values, step]);

    useEffect(() => {
        if (!scrollToEveningErrorRef.current || step !== 'evening') return;
        scrollToEveningErrorRef.current = false;
        requestAnimationFrame(() => {
            const formPane = document.getElementById('booking-request-plan-b-form');
            const target = formPane?.querySelector('[role="alert"]') ?? formPane?.querySelector('[data-slot="status-alert"]');
            target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
    }, [step, submissionAttempts]);

    useEffect(() => {
        if (lockedStay?.promo?.redeemCode && !values.redeemCode) {
            form.setFieldValue('redeemCode', lockedStay.promo.redeemCode);
        }
    }, [lockedStay?.promo?.redeemCode, form, values.redeemCode]);

    function applyStay(stay: PlanPartnerVenueOption) {
        const address = venueDefaultAddress(stay);
        form.setFieldValue('exactEventAddress', address);
        form.setFieldValue('locationSearchText', address?.displayText ?? stay.name);
        if (stay.promo?.redeemCode && !form.getFieldValue('redeemCode')) {
            form.setFieldValue('redeemCode', stay.promo.redeemCode);
        }
    }

    function selectDay(day: Date) {
        const next = new Date(values.dateTime);
        next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
        const hours = bookingRequestPlanBDinnerTimeOptions(next, bounds);
        const match = hours.find((option) => option.hour === next.getHours() && option.minute === next.getMinutes());
        const fallback = hours[0] ?? { hour: 19, minute: 0 };
        next.setHours(match?.hour ?? fallback.hour, match?.minute ?? fallback.minute, 0, 0);
        form.setFieldValue('dateTime', next);
    }

    function setMenuTime(value: string) {
        const [hourRaw, minuteRaw] = value.split(':');
        const next = new Date(values.dateTime);
        next.setHours(Number(hourRaw), Number(minuteRaw), 0, 0);
        form.setFieldValue('dateTime', next);
    }

    function goToStep(next: BookingRequestPlanBStep) {
        setStep(next);
        const formPane = document.getElementById('booking-request-plan-b-form');
        if (formPane instanceof HTMLElement) {
            formPane.scrollTo({ top: 0, behavior: 'smooth' });
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function onTabChange(next: string) {
        if (next === 'evening' || next === 'taste' || next === 'contact') {
            goToStep(next);
        }
    }

    function proceedAfterEveningValid() {
        if (authPhase === 'register') {
            const profileForm = document.getElementById(AUTH_USER_PROFILE_FORM_ID);
            if (profileForm instanceof HTMLFormElement) {
                profileForm.requestSubmit();
            }
            return;
        }
        const emailForm = document.getElementById(EMAIL_FORM_ID);
        if (emailForm instanceof HTMLFormElement) {
            emailForm.requestSubmit();
        }
    }

    async function createBookingNow(nextValues: BookingRequestPlanBValues) {
        if (createStarted.current) return;
        const input = bookingRequestPlanBCreateInputFromValues(nextValues, locale);
        if (!input) {
            goToStep('evening');
            return;
        }
        createStarted.current = true;
        setBusy(true);
        try {
            const result = await createBooking({ input });
            const created = result.data?.user.bookingRequestCreate;
            if (result.error || !created?.success || !created.referenceId) {
                createStarted.current = false;
                const closedFromError = bookingRequestMarketClosedFromMessage(result.error?.message);
                toast.error(
                    closedFromError
                        ? tBooking('marketClosed.toast', { comingTo: marketComingTo(closedFromError, locale) })
                        : tBooking('createFailed'),
                );
                if (closedFromError) goToStep('evening');
                return;
            }
            toast.success(tBooking('created'));
            await navigate({
                to: '/{-$locale}/booking-request/$bookingRequestId/submitted',
                params: { bookingRequestId: created.referenceId },
            });
        } finally {
            setBusy(false);
        }
    }

    function submitBooking() {
        submitIntentRef.current = 'create';
        void form.handleSubmit();
    }

    function onBannerPrimary() {
        if (step === 'evening') {
            submitIntentRef.current = 'taste';
            void form.handleSubmit();
            return;
        }
        if (step === 'taste') {
            goToStep('contact');
            return;
        }
        if (authPhase === 'signedIn') {
            submitIntentRef.current = 'create';
            void form.handleSubmit();
            return;
        }
        submitIntentRef.current = 'contact-auth';
        void form.handleSubmit();
    }

    const dinnerTimeOptions = bookingRequestPlanBDinnerTimeOptions(values.dateTime, bounds);
    const menuTimeValue = timeOptionValue(values.dateTime.getHours(), values.dateTime.getMinutes());
    const sampleMenu = sampleMenuCopy(values.cuisine, locale);
    const guestsLabel = [
        tBooking('plan.summary.adults', { count: values.adultCount }),
        values.discountedCount > 0 ? tBooking('plan.summary.children', { count: values.discountedCount }) : null,
    ]
        .filter(Boolean)
        .join(' · ');
    const dateLabel = compactDateLabel(values.dateTime, locale);
    const menuStartLabel = tBooking('plan.summary.menuStartValue', { time: formatTime(values.dateTime, { locale }) });
    const cuisineLabel = bookingRequestPlanCuisineLabel(values.cuisine, locale);

    const bannerCtaLabel =
        step === 'evening'
            ? tBooking('planB.banner.continueTaste')
            : step === 'taste'
              ? tBooking('planB.banner.continueEmail')
              : authPhase === 'signedIn' || authPhase === 'register'
                ? busy
                    ? tBooking('planB.contact.sending')
                    : tBooking('planB.contact.send')
                : tBooking('planB.contact.sendCode');

    const stepNumber = step === 'evening' ? 1 : step === 'taste' ? 2 : 3;
    const eveningKicker = guestHost
        ? tBooking('planB.hero.evening.kickerWithHost', { venue: guestHost.name })
        : tBooking('planB.hero.evening.kicker');
    const eveningSubtitle = constrainLocation ? tBooking('planB.evening.subtitleStay') : tBooking('planB.evening.subtitle');
    const stepCopy = {
        evening: {
            kicker: eveningKicker,
            title: tBooking('planB.hero.evening.title'),
            heading: tBooking('planB.evening.title'),
            subtitle: eveningSubtitle,
        },
        taste: {
            kicker: tBooking('planB.hero.taste.kicker'),
            title: tBooking('planB.hero.taste.title'),
            heading: tBooking('planB.taste.title'),
            subtitle: tBooking('planB.taste.subtitle'),
        },
        contact: {
            kicker: tBooking('planB.hero.contact.kicker'),
            title: tBooking('planB.hero.contact.title'),
            heading: tBooking('planB.contact.title'),
            subtitle: tBooking('planB.contact.subtitle'),
        },
    }[step];

    function addressError(value: BookingRequestPlanBValues['exactEventAddress']): string | undefined {
        if (value == null) return tBooking('planB.errors.address');
        const market = expansionMarketFromCountry(value.country);
        if (market) return tBooking('marketClosed.toast', { comingTo: marketComingTo(market, locale) });
        return undefined;
    }

    const footerLinks = (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {step !== 'evening' ? (
                <Button
                    type="button"
                    variant="link"
                    className="h-auto px-0 text-muted-foreground"
                    onClick={() => goToStep(step === 'contact' ? 'taste' : 'evening')}
                >
                    <ArrowLeftIcon className="size-4" />
                    {tBooking('planB.nav.back')}
                </Button>
            ) : (
                <span />
            )}
            <Button type="button" variant="link" className="h-auto px-0" onClick={() => setQuestionsOpen(true)}>
                <HelpCircleIcon className="size-4" />
                {tBooking('planB.nav.questions')}
            </Button>
        </div>
    );

    const eveningDateTimeField = (
        <form.Field
            name="dateTime"
            validators={{
                onChange: ({ value }) => (value ? undefined : tBooking('planB.errors.dateTime')),
                onSubmit: ({ value }) => (value ? undefined : tBooking('planB.errors.dateTime')),
            }}
        >
            {(field) => {
                const errorMessage = fieldErrorText(field.state.meta.errors);
                const showError = errorMessage != null && (field.state.meta.isBlurred || submissionAttempts > 0);
                const errorId = `${field.name}-error`;
                return (
                    <>
                        <div className="flex items-center justify-between gap-4 py-4">
                            <span className="text-base">{tBooking('planB.evening.dinnerDate')}</span>
                            <DatePicker
                                value={field.state.value}
                                onValueChange={(date) => {
                                    if (!date) return;
                                    selectDay(date);
                                    field.handleBlur();
                                }}
                                placeholder={tBooking('plan.dateSection.pickDate')}
                                locale={DATE_FNS_LOCALE[locale]}
                                startMonth={bounds.minDateTime ?? new Date()}
                                endMonth={bounds.maxDateTime}
                                disabled={(date) => {
                                    const startOfToday = new Date();
                                    startOfToday.setHours(0, 0, 0, 0);
                                    if (date.getTime() < startOfToday.getTime()) return true;
                                    if (bounds.minDateTime) {
                                        const minDay = new Date(bounds.minDateTime);
                                        minDay.setHours(0, 0, 0, 0);
                                        if (date.getTime() < minDay.getTime()) return true;
                                    }
                                    if (bounds.maxDateTime) {
                                        const maxDay = new Date(bounds.maxDateTime);
                                        maxDay.setHours(23, 59, 59, 999);
                                        if (date.getTime() > maxDay.getTime()) return true;
                                    }
                                    return false;
                                }}
                                className="w-44"
                                aria-invalid={showError || undefined}
                            />
                        </div>
                        <div className="grid gap-2 py-4">
                            <div className="flex items-center justify-between gap-4">
                                <span className="text-base">{tBooking('planB.evening.menuStart')}</span>
                                <Select
                                    value={menuTimeValue}
                                    onValueChange={(next) => {
                                        setMenuTime(next);
                                        field.handleBlur();
                                    }}
                                >
                                    <SelectTrigger
                                        className="w-44"
                                        aria-invalid={showError || undefined}
                                        aria-describedby={showError ? errorId : undefined}
                                    >
                                        <SelectValue placeholder={menuStartLabel}>{menuStartLabel}</SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                        {dinnerTimeOptions.map((option) => {
                                            const value = timeOptionValue(option.hour, option.minute);
                                            const optionDate = new Date(field.state.value);
                                            optionDate.setHours(option.hour, option.minute, 0, 0);
                                            return (
                                                <SelectItem key={value} value={value}>
                                                    {formatTime(optionDate, { locale })}
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            </div>
                            <FieldError id={errorId} message={errorMessage} show={showError} />
                            <p className="text-sm text-muted-foreground">{tBooking('planB.evening.chefArrivalHint')}</p>
                        </div>
                    </>
                );
            }}
        </form.Field>
    );

    return (
        <main id="main-content" className="flex min-h-dvh flex-col bg-background @3xl:h-dvh @3xl:overflow-hidden">
            <Header user={session.user} bookingRequestCtaUrl="/booking-request/plan-b" />

            <div className="flex min-h-0 flex-1 flex-col @3xl:flex-row">
                <aside className="relative isolate hidden overflow-hidden bg-muted @3xl:block @3xl:h-full @3xl:w-[38%] @3xl:shrink-0">
                    <AppImage
                        priority
                        src={HERO_SRC}
                        alt={tBooking('planB.hero.alt')}
                        className="absolute inset-0 size-full object-cover object-[center_45%]"
                    />
                    <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/30 to-black/20" />
                    {guestHost ? (
                        <div className="absolute top-4 inset-x-4 flex max-w-full items-center overflow-hidden rounded-full bg-black/45 text-xs text-white shadow-sm backdrop-blur-sm @md:text-sm">
                            <span className="min-w-0 flex-1 truncate px-4 py-2">
                                {tBooking('planB.hero.guestOf', { venue: guestHost.name })}
                            </span>
                            {venue && venueCity ? <span className="shrink-0 border-l border-white/20 px-4 py-2">{venueCity}</span> : null}
                        </div>
                    ) : null}
                    <div className="absolute inset-x-0 bottom-0 grid gap-6 p-5 pb-6 text-white @md:p-8 @3xl:pb-40">
                        <div className="grid gap-2">
                            <p className="text-sm text-white/80">{stepCopy.kicker}</p>
                            <h2 className="whitespace-pre-line font-serif text-3xl/tight font-light tracking-tight @md:text-4xl min-[90rem]:text-5xl min-[90rem]:leading-none">
                                {stepCopy.title}
                            </h2>
                        </div>
                        <dl className="grid max-w-md grid-cols-2 gap-x-6 gap-y-3 text-sm">
                            <div className="grid gap-0.5">
                                <dt className="text-white/65">{tBooking('planB.overlay.evening')}</dt>
                                <dd>{dateLabel}</dd>
                            </div>
                            <div className="grid gap-0.5">
                                <dt className="text-white/65">{tBooking('planB.overlay.atTable')}</dt>
                                <dd>{guestsLabel}</dd>
                            </div>
                            <div className="grid gap-0.5">
                                <dt className="text-white/65">{tBooking('planB.overlay.menuStart')}</dt>
                                <dd>{menuStartLabel}</dd>
                            </div>
                            {step !== 'evening' ? (
                                <div className="grid gap-0.5">
                                    <dt className="text-white/65">{tBooking('planB.overlay.cuisine')}</dt>
                                    <dd>{cuisineLabel}</dd>
                                </div>
                            ) : null}
                        </dl>
                    </div>
                </aside>

                <section
                    id="booking-request-plan-b-form"
                    className="mx-auto flex w-full min-w-0 max-w-2xl flex-1 flex-col gap-8 px-4 pt-6 pb-52 min-[37.5rem]:pb-44 min-[53.125rem]:pb-40 @lg:px-10 @lg:pt-10 @3xl:mx-0 @3xl:max-w-2xl @3xl:overflow-y-auto"
                >
                    <div className="flex min-w-0 items-end justify-between gap-2">
                        <Tabs value={step} onValueChange={onTabChange} className="min-w-0 flex-1" aria-label={tBooking('planB.steps.aria')}>
                            <TabsList variant="line">
                                <TabsTrigger value="evening" className="flex-none px-2 @sm:px-3">
                                    {tBooking('planB.steps.evening')}
                                </TabsTrigger>
                                <TabsTrigger value="taste" className="flex-none px-2 @sm:px-3">
                                    {tBooking('planB.steps.taste')}
                                </TabsTrigger>
                                <TabsTrigger value="contact" className="flex-none px-2 @sm:px-3">
                                    {tBooking('planB.steps.contact')}
                                </TabsTrigger>
                            </TabsList>
                        </Tabs>
                        <p className="shrink-0 pb-[5px] text-xs whitespace-nowrap text-muted-foreground @sm:text-sm">
                            {tBooking('planB.steps.count', { current: stepNumber, total: 3 })}
                        </p>
                    </div>

                    <div className="grid gap-3">
                        <h1 className="font-serif text-[2rem] leading-tight font-light tracking-tight min-[37.5rem]:text-[2.7rem] min-[37.5rem]:leading-none">
                            {stepCopy.heading}
                        </h1>
                        <p className="max-w-xl text-base/relaxed text-muted-foreground">{stepCopy.subtitle}</p>
                    </div>

                    <div className="grid gap-8" hidden={step !== 'evening'}>
                        <form.Field name="occasionKey">
                            {(field) => (
                                <div className="grid gap-3">
                                    <p className="text-sm">{tBooking('planB.evening.occasionLabel')}</p>
                                    <div className="flex flex-wrap gap-2">
                                        {bookingRequestPlanBOccasionKeys.map((key) => (
                                            <SelectableChip
                                                key={key}
                                                label={bookingRequestPlanBOccasionLabel(key, locale)}
                                                selected={field.state.value === key}
                                                disabled={busy}
                                                onClick={() => field.handleChange(key)}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </form.Field>
                        <form.Field
                            name="occasionCustom"
                            validators={{
                                onChangeListenTo: ['occasionKey'],
                                onChange: ({ value, fieldApi }) =>
                                    fieldApi.form.getFieldValue('occasionKey') === 'other' && value.trim().length === 0
                                        ? tBooking('planB.errors.occasionOther')
                                        : undefined,
                                onSubmit: ({ value, fieldApi }) =>
                                    fieldApi.form.getFieldValue('occasionKey') === 'other' && value.trim().length === 0
                                        ? tBooking('planB.errors.occasionOther')
                                        : undefined,
                            }}
                        >
                            {(field) => {
                                if (values.occasionKey !== 'other') return null;
                                const errorMessage = fieldErrorText(field.state.meta.errors);
                                const showError = errorMessage != null && (field.state.meta.isBlurred || submissionAttempts > 0);
                                const errorId = `${field.name}-error`;
                                return (
                                    <div className="grid gap-2">
                                        <Input
                                            value={field.state.value}
                                            onChange={(event) => field.handleChange(event.target.value)}
                                            onBlur={field.handleBlur}
                                            placeholder={tBooking('planB.evening.otherPlaceholder')}
                                            disabled={busy}
                                            aria-invalid={showError || undefined}
                                            aria-describedby={showError ? errorId : undefined}
                                        />
                                        <FieldError id={errorId} message={errorMessage} show={showError} />
                                    </div>
                                );
                            }}
                        </form.Field>

                        <div className="divide-y divide-border border-y border-border">
                            <form.Field
                                name="adultCount"
                                validators={{
                                    onChange: ({ value }) => (value < 1 ? tBooking('planB.errors.adults') : undefined),
                                    onSubmit: ({ value }) => (value < 1 ? tBooking('planB.errors.adults') : undefined),
                                }}
                            >
                                {(field) => {
                                    const errorMessage = fieldErrorText(field.state.meta.errors);
                                    const showError = errorMessage != null && (field.state.meta.isBlurred || submissionAttempts > 0);
                                    const errorId = `${field.name}-error`;
                                    return (
                                        <div className="grid gap-1">
                                            <ParticipantCountField
                                                label={tBooking('planB.evening.adults')}
                                                subtitle={tBooking('planB.evening.adultsHint')}
                                                value={field.state.value}
                                                min={1}
                                                disabled={busy}
                                                invalid={showError}
                                                errorId={errorId}
                                                onBlur={field.handleBlur}
                                                onChange={(next) => field.handleChange(next)}
                                            />
                                            <FieldError id={errorId} message={errorMessage} show={showError} />
                                        </div>
                                    );
                                }}
                            </form.Field>
                            <form.Field name="discountedCount">
                                {(field) => (
                                    <ParticipantCountField
                                        label={tBooking('planB.evening.children')}
                                        subtitle={tBooking('planB.evening.childrenHint')}
                                        value={field.state.value}
                                        min={0}
                                        disabled={busy}
                                        onChange={(next) => field.handleChange(next)}
                                    />
                                )}
                            </form.Field>
                            {constrainLocation ? eveningDateTimeField : null}
                        </div>

                        <form.Field
                            name="exactEventAddress"
                            validators={{
                                onChange: ({ value }) => addressError(value),
                                onSubmit: ({ value }) => addressError(value),
                            }}
                        >
                            {(field) => {
                                const errorMessage = fieldErrorText(field.state.meta.errors);
                                const showError = errorMessage != null && (field.state.meta.isBlurred || submissionAttempts > 0);
                                const errorId = `${field.name}-error`;
                                const stayLocked = lockedStay != null && field.state.value != null;
                                const selectedStayId =
                                    stayOptions.find((item) => item.locationAddress?.displayText === field.state.value?.displayText)
                                        ?.partnerVenueId ?? '';
                                return (
                                    <div className="grid gap-2">
                                        <p className="text-base">
                                            {showStaySelect ? tBooking('planB.evening.accommodation') : tBooking('planB.evening.where')}
                                        </p>
                                        {stayLocked && lockedStay ? (
                                            <p className="text-sm">
                                                <span className="text-muted-foreground">{tBooking('planB.evening.accommodation')} </span>
                                                <span className="font-medium">
                                                    {lockedStay.name}
                                                    {venueCity ? ` · ${venueCity}` : ''}
                                                </span>
                                            </p>
                                        ) : showStaySelect ? (
                                            <>
                                                <Select
                                                    value={selectedStayId || undefined}
                                                    onValueChange={(next) => {
                                                        const stay = stayOptions.find((item) => item.partnerVenueId === next);
                                                        if (!stay) return;
                                                        applyStay(stay);
                                                        field.handleBlur();
                                                    }}
                                                    disabled={busy}
                                                >
                                                    <SelectTrigger
                                                        className="w-full"
                                                        aria-invalid={showError || undefined}
                                                        aria-describedby={showError ? errorId : undefined}
                                                    >
                                                        <SelectValue placeholder={tBooking('planB.evening.stayPlaceholder')} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {stayOptions.map((stay) => (
                                                            <SelectItem key={stay.partnerVenueId} value={stay.partnerVenueId}>
                                                                {stay.locationAddress?.city
                                                                    ? `${stay.name} · ${stay.locationAddress.city}`
                                                                    : stay.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                {partner ? (
                                                    <p className="text-sm text-muted-foreground">
                                                        {tBooking('planB.evening.stayHint', { partner: partner.name })}
                                                    </p>
                                                ) : null}
                                            </>
                                        ) : (
                                            <Combobox
                                                filter={null}
                                                items={locationItems}
                                                value={field.state.value?.displayText ?? null}
                                                inputValue={values.locationSearchText}
                                                onValueChange={(next) => {
                                                    if (next == null) return;
                                                    const match =
                                                        suggestions.find((suggestion) => suggestion.displayText === next) ??
                                                        suggestionsRef.current.find((suggestion) => suggestion.displayText === next);
                                                    if (!match) return;
                                                    const address = addressFromSuggestion(match);
                                                    if (!address) {
                                                        field.handleChange(null);
                                                        field.handleBlur();
                                                        return;
                                                    }
                                                    field.handleChange(address);
                                                    form.setFieldValue('locationSearchText', match.displayText);
                                                }}
                                                onInputValueChange={(next) => {
                                                    form.setFieldValue('locationSearchText', next);
                                                    if (field.state.value && next !== field.state.value.displayText) {
                                                        field.handleChange(null);
                                                    }
                                                }}
                                                itemToStringLabel={(item: string) => item}
                                            >
                                                <ComboboxInput
                                                    className="w-full"
                                                    placeholder={tBooking('addressPlaceholder')}
                                                    showClear={false}
                                                    disabled={busy}
                                                    aria-invalid={showError || undefined}
                                                    aria-describedby={showError ? errorId : undefined}
                                                    onBlur={field.handleBlur}
                                                />
                                                <ComboboxContent>
                                                    <ComboboxEmpty>
                                                        {suggestionsFetching ? tBooking('searching') : tBooking('noMatches')}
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
                                        )}
                                        {closedMarket ? (
                                            <BookingRequestMarketClosedNotice market={closedMarket} />
                                        ) : (
                                            <FieldError id={errorId} message={errorMessage} show={showError} />
                                        )}
                                        {stayLocked ? (
                                            <p className="sr-only">
                                                {[
                                                    field.state.value?.addressLine1,
                                                    field.state.value?.postCode,
                                                    field.state.value?.city,
                                                    exactEventCountryName,
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ')}
                                            </p>
                                        ) : null}
                                    </div>
                                );
                            }}
                        </form.Field>

                        {constrainLocation ? null : (
                            <div className="divide-y divide-border border-y border-border">{eveningDateTimeField}</div>
                        )}
                    </div>

                    {step === 'taste' ? (
                        <div className="grid gap-8">
                            <div className="grid gap-3 @md:grid-cols-2">
                                {bookingRequestPlanCuisineKeys.map((key) => {
                                    const selected = values.cuisine === key;
                                    return (
                                        <div
                                            key={key}
                                            className={cn(
                                                'flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground transition-shadow',
                                                selected ? 'border-primary bg-muted/40 shadow-sm' : 'border-border',
                                            )}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => form.setFieldValue('cuisine', key)}
                                                aria-pressed={selected}
                                                className={cn(
                                                    'flex w-full items-start justify-between gap-3 text-left',
                                                    selectionControlClassName,
                                                )}
                                            >
                                                <span className="grid gap-1">
                                                    <span className="text-lg leading-snug">
                                                        {bookingRequestPlanCuisineLabel(key, locale)}
                                                    </span>
                                                    <span className="text-[0.9375rem] leading-snug text-muted-foreground">
                                                        {bookingRequestPlanCuisineSubtitle(key, locale)}
                                                    </span>
                                                </span>
                                                <RadioMark selected={selected} />
                                            </button>
                                            <Button
                                                type="button"
                                                variant="link"
                                                className="mt-auto h-auto w-fit px-0 text-accent"
                                                onClick={() => {
                                                    form.setFieldValue('cuisine', key);
                                                    setMenuDialogOpen(true);
                                                }}
                                            >
                                                {tBooking('plan.sampleMenu.link')}
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                            <form.Field name="originalMessage">
                                {(field) => (
                                    <label className="grid gap-1.5 text-sm">
                                        <span className="flex items-baseline justify-between gap-3">
                                            <span className="text-base">{tBooking('planB.taste.allergies')}</span>
                                            <span className="text-sm text-muted-foreground">
                                                {tBooking('planB.taste.allergiesOptional')}
                                            </span>
                                        </span>
                                        <Textarea
                                            rows={4}
                                            value={field.state.value}
                                            onChange={(event) => field.handleChange(event.target.value)}
                                            onBlur={field.handleBlur}
                                            placeholder={tBooking('planB.taste.allergiesPlaceholder')}
                                            disabled={busy}
                                        />
                                        <span className="text-muted-foreground">{tBooking('planB.taste.allergiesHint')}</span>
                                    </label>
                                )}
                            </form.Field>
                        </div>
                    ) : null}

                    {step === 'contact' ? (
                        <div className="grid max-w-lg gap-8">
                            {!startedSignedIn ? (
                                <AuthIdentityGate
                                    initialSession={session}
                                    onSessionChange={setSession}
                                    onBusyChange={setAuthBusy}
                                    profileInitialValues={search.firstName ? { firstName: search.firstName } : undefined}
                                    registerHeading={null}
                                    submitLabel={tBooking('planB.contact.send')}
                                    emailSubmitLabel={tBooking('planB.contact.sendCode')}
                                    showEmailFieldLabel
                                    emailFormId={EMAIL_FORM_ID}
                                    onReady={() => {
                                        void submitBooking();
                                    }}
                                    footer={(gateSession, sessionRefresh) => (
                                        <AuthIdentityGateLogOnFooter session={gateSession} sessionRefresh={sessionRefresh} />
                                    )}
                                >
                                    {() => (
                                        <div className="grid gap-3">
                                            <Button
                                                type="button"
                                                size="lg"
                                                className="w-full"
                                                disabled={busy || authBusy}
                                                onClick={() => void submitBooking()}
                                            >
                                                {busy ? tBooking('planB.contact.sending') : tBooking('planB.contact.send')}
                                                {!busy ? <ArrowRightIcon className="size-4" /> : null}
                                            </Button>
                                            <p className="text-xs text-muted-foreground">{tBooking('plan.contact.nonBinding')}</p>
                                        </div>
                                    )}
                                </AuthIdentityGate>
                            ) : (
                                <div className="grid gap-3">
                                    <Button
                                        type="button"
                                        size="lg"
                                        className="w-full"
                                        disabled={busy || authBusy}
                                        onClick={() => void submitBooking()}
                                    >
                                        {tBooking('planB.contact.send')}
                                        <ArrowRightIcon className="size-4" />
                                    </Button>
                                    <p className="text-xs text-muted-foreground">{tBooking('plan.contact.nonBinding')}</p>
                                </div>
                            )}
                            {authPhase === 'anonymous' || authPhase === 'otpPending' ? (
                                <p className="text-sm text-muted-foreground">{tBooking('planB.contact.emailHint')}</p>
                            ) : null}
                        </div>
                    ) : null}

                    {footerLinks}
                </section>
            </div>

            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] min-[53.125rem]:px-8">
                <div
                    className={cn(
                        'pointer-events-auto mx-auto grid w-full max-w-[72.5rem] rounded-2xl border border-border bg-secondary/95 p-3 shadow-lg backdrop-blur',
                        'grid-cols-1 gap-2',
                        'min-[37.5rem]:grid-cols-[minmax(0,1fr)_minmax(13rem,16rem)] min-[37.5rem]:gap-x-6 min-[37.5rem]:gap-y-2 min-[37.5rem]:p-4',
                        'min-[53.125rem]:grid-cols-[minmax(0,1.05fr)_1px_minmax(0,1fr)_17.5rem] min-[53.125rem]:items-stretch min-[53.125rem]:gap-x-6 min-[53.125rem]:p-5',
                    )}
                >
                    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 min-[37.5rem]:block">
                        <p className="text-[12px] leading-snug text-muted-foreground min-[37.5rem]:text-[13px]">
                            {tBooking('planB.banner.priceOrientation')}
                        </p>
                        <div
                            className="col-start-2 row-span-2 self-center min-[37.5rem]:col-auto min-[37.5rem]:row-auto min-[37.5rem]:mt-0.5 min-[37.5rem]:self-auto"
                            aria-busy={displayExpectedPriceRangeLabel == null}
                        >
                            {displayExpectedPriceRangeLabel ? (
                                <p className="text-[1.5rem] leading-none tracking-tight whitespace-nowrap tabular-nums min-[37.5rem]:text-[1.625rem] min-[53.125rem]:text-[1.875rem] min-[53.125rem]:leading-tight">
                                    {tBooking('planB.banner.forEvening', { range: displayExpectedPriceRangeLabel })}
                                </p>
                            ) : (
                                <Skeleton className="h-7 w-36 motion-reduce:animate-none min-[37.5rem]:w-44" aria-hidden />
                            )}
                        </div>
                        <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground min-[37.5rem]:mt-1 min-[37.5rem]:text-[13px]">
                            {tBooking('planB.banner.included')}
                        </p>
                    </div>
                    <div className="hidden w-px self-stretch bg-border min-[53.125rem]:block" aria-hidden />
                    <button
                        type="button"
                        className={cn(
                            'flex min-w-0 items-center justify-between gap-3 border-t border-border pt-2 text-left min-[37.5rem]:block min-[37.5rem]:border-t-0 min-[37.5rem]:pt-0',
                            'min-[37.5rem]:max-[53.124rem]:col-start-1 min-[37.5rem]:max-[53.124rem]:row-start-2',
                            'min-[53.125rem]:col-start-3 min-[53.125rem]:row-start-1 min-[53.125rem]:self-center',
                            selectionControlClassName,
                        )}
                        onClick={() => goToStep('evening')}
                    >
                        <span className="min-w-0">
                            <span className="hidden text-[13px] text-muted-foreground min-[53.125rem]:block">
                                {tBooking('planB.banner.selection')}
                            </span>
                            <span className="block truncate text-sm min-[53.125rem]:mt-0.5">
                                {[dateLabel, guestsLabel].filter(Boolean).join(' · ')}
                            </span>
                            <span className="mt-0.5 hidden text-[13px] text-muted-foreground min-[53.125rem]:block">
                                {[menuStartLabel, step === 'taste' || step === 'contact' ? cuisineLabel : null].filter(Boolean).join(' · ')}
                            </span>
                        </span>
                        <span className="shrink-0 text-[13px] text-accent min-[53.125rem]:mt-1 min-[53.125rem]:block">
                            <span className="min-[53.125rem]:hidden">{tBooking('planB.banner.editShort')}</span>
                            <span className="hidden min-[53.125rem]:inline">{tBooking('planB.banner.edit')}</span>
                        </span>
                    </button>
                    <div
                        className={cn(
                            'grid min-w-0',
                            'min-[37.5rem]:col-start-2 min-[37.5rem]:row-start-1 min-[37.5rem]:max-[53.124rem]:row-span-2 min-[37.5rem]:self-center',
                            'min-[53.125rem]:col-start-4 min-[53.125rem]:row-span-1',
                        )}
                    >
                        <Button
                            type="button"
                            size="lg"
                            className="h-auto min-h-11 w-full min-[53.125rem]:min-h-[52px]"
                            onClick={onBannerPrimary}
                            disabled={busy || authBusy}
                        >
                            {bannerCtaLabel}
                        </Button>
                        <p className="mt-1 text-center text-xs whitespace-nowrap text-muted-foreground">
                            {tBooking('planB.banner.nonBinding')}
                        </p>
                    </div>
                </div>
            </div>

            <Dialog open={menuDialogOpen} onOpenChange={setMenuDialogOpen}>
                <DialogContent className="max-w-xl gap-8 p-8 sm:p-10">
                    <DialogHeader className="gap-3">
                        <DialogTitle>{sampleMenu.title}</DialogTitle>
                        <DialogDescription>{sampleMenu.description}</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-7">
                        {sampleMenu.courses.map((course) => (
                            <div key={course.course} className="border-t border-border pt-6 first:border-t-0 first:pt-0">
                                <p className="text-xs tracking-wide text-muted-foreground uppercase">{course.course}</p>
                                <p className="mt-2 font-medium">{course.title}</p>
                                <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>
                            </div>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button type="button" onClick={() => setMenuDialogOpen(false)}>
                            {tBooking('plan.sampleMenu.back')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Sheet open={questionsOpen} onOpenChange={setQuestionsOpen}>
                <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
                    <SheetHeader>
                        <SheetTitle>{tBooking('planB.questions.title')}</SheetTitle>
                        <SheetDescription>{tBooking('planB.questions.subtitle')}</SheetDescription>
                    </SheetHeader>
                    <div className="grid gap-6 px-4 pb-6">
                        {planBFaqs(locale).map((faq) => (
                            <div key={faq.question} className="grid gap-2">
                                <p className="font-medium">{faq.question}</p>
                                <p className="text-sm text-muted-foreground">{faq.answer}</p>
                            </div>
                        ))}
                        <div className="grid gap-3">
                            <p className="font-medium">{tBooking('planB.questions.more')}</p>
                            <Button type="button" variant="secondary" asChild>
                                <a href={SITE_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                                    {tBooking('planB.questions.whatsapp')}
                                </a>
                            </Button>
                        </div>
                    </div>
                </SheetContent>
            </Sheet>
        </main>
    );
}
