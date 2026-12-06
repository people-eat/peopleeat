import { Link, notFound, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useMutation } from 'urql';

import { t } from '../../../i18n/t';
import type { CookBookingRequestOfferFunnelClientStep, Locale } from '../../../shared';
import { bookingRequestOfferPriceCalculate, containsPhoneNumber, cookBookingRequestOfferFunnelArea } from '../../../shared';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../../components/base/alert-dialog';
import { Button } from '../../components/base/button';
import { Checkbox } from '../../components/base/checkbox';
import { StatusAlert } from '../../components/base/status-alert';
import { Textarea } from '../../components/base/textarea';
import { BookingRequestOfferPriceConfigurationPanel } from '../../components/BookingRequestOfferPriceConfigurationPanel';
import type { CookBookingRequestPoolUnavailableKind } from '../../components/CookBookingRequestPoolUnavailable';
import { CookBookingRequestPoolUnavailable } from '../../components/CookBookingRequestPoolUnavailable';
import { CookMenuSelectPanel, cookMenuSelectPanelMenuIsComplete } from '../../components/CookMenuSelectPanel';
import { CustomerBookingRequestOfferCard } from '../../components/CustomerBookingRequestOfferCard';
import { ProfilePinnedFooterLayout } from '../../components/ProfilePinnedFooterLayout';
import type { GqlCProfileCookBookingRequestOfferCreatePageQuery } from '../../graphql/generated';
import {
    CookBookingRequestOfferFunnelTrackDocument,
    ProfileCookBookingRequestOfferCreatePageCreateDocument,
    ProfileCookBookingRequestOfferCreatePageGeneratedMenuApplyDocument,
    ProfileCookBookingRequestOfferCreatePageMenuEvaluationRefreshDocument,
    ProfileCookBookingRequestOfferCreatePageUpdatesDocument,
    ProfileMenuUpsertDocument,
} from '../../graphql/generated';
import { useFeatureToggleActive } from '../../hooks/useFeatureToggleActive';
import { useLocale } from '../../hooks/useLocale';
import { useUserUpdatesSeed } from '../../hooks/useUserUpdatesSeed';
import { cn } from '../../utils/cn';
import { offerAddonPriceLabel } from '../../utils/offerAddonPriceLabel';
import { returnToFromLocation } from '../../utils/returnTo';

import { cookStubRouteBySlug } from './cookCatalog';

const OFFER_CREATE_MESSAGE_MAX_LENGTH = 2000;

export type ProfileCookBookingRequestOfferCreateStep = 'menus' | 'price' | 'message';

export type ProfileCookBookingRequestOfferCreateSearch = {
    menus?: string;
    addons?: string;
    price?: number;
    message?: string;
    step?: ProfileCookBookingRequestOfferCreateStep;
};

function offerCreateStepFromSearch(step: unknown): ProfileCookBookingRequestOfferCreateStep {
    if (step === 'price') return 'price';
    if (step === 'message') return 'message';
    return 'menus';
}

function offerCreateStepCopy(step: ProfileCookBookingRequestOfferCreateStep, locale: Locale): { title: string; subTitle?: string } {
    if (step === 'menus') {
        return {
            title: t(locale, 'profileCook', 'offerCreate.suggestMenus'),
            subTitle: t(locale, 'profileCook', 'offerCreate.suggestMenusHint'),
        };
    }
    if (step === 'price') {
        return { title: t(locale, 'profileCook', 'offerCreate.choosePrice') };
    }
    return {
        title: t(locale, 'profileCook', 'offerCreate.personalNote'),
        subTitle: t(locale, 'profileCook', 'offerCreate.personalNoteHint'),
    };
}

export function parseProfileCookBookingRequestOfferCreateSearch(
    search: Record<string, unknown>,
): ProfileCookBookingRequestOfferCreateSearch {
    const menusRaw = typeof search.menus === 'string' ? search.menus.trim() : '';
    const menus = menusRaw.length > 0 ? menusRaw : undefined;
    const addonsRaw = typeof search.addons === 'string' ? search.addons.trim() : '';
    const addons = addonsRaw.length > 0 ? addonsRaw : undefined;
    const priceNum = typeof search.price === 'number' ? search.price : typeof search.price === 'string' ? Number(search.price) : NaN;
    const price = Number.isInteger(priceNum) && priceNum >= 0 ? priceNum : undefined;
    const messageRaw = typeof search.message === 'string' ? search.message.trim() : '';
    const message = messageRaw.length > 0 ? messageRaw.slice(0, OFFER_CREATE_MESSAGE_MAX_LENGTH) : undefined;
    const step = offerCreateStepFromSearch(search.step);
    return {
        menus,
        addons,
        price,
        message,
        // Default menus stays out of the URL; only persist non-default steps.
        step: step === 'menus' ? undefined : step,
    };
}

function profileCookBookingRequestOfferCreateSearchForUrl(next: {
    menus: readonly string[];
    addons: readonly string[];
    price: number;
    message: string;
    step: ProfileCookBookingRequestOfferCreateStep;
}): ProfileCookBookingRequestOfferCreateSearch {
    const trimmedMessage = next.message.trim().slice(0, OFFER_CREATE_MESSAGE_MAX_LENGTH);
    return {
        menus: next.menus.length > 0 ? next.menus.join(',') : undefined,
        addons: next.addons.length > 0 ? next.addons.join(',') : undefined,
        price: next.price > 0 ? next.price : undefined,
        message: trimmedMessage.length > 0 ? trimmedMessage : undefined,
        // Default menus stays out of the URL; only persist non-default steps.
        step: next.step === 'menus' ? undefined : next.step,
    };
}

function idsFromOfferCreateSearch(value: string | undefined): string[] {
    if (value == null || value.length === 0) return [];
    return value
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);
}

function menuIdsFromOfferCreateSearch(search: ProfileCookBookingRequestOfferCreateSearch): string[] {
    return idsFromOfferCreateSearch(search.menus);
}

function initialOfferCreateSelectedMenuIds(input: {
    search: ProfileCookBookingRequestOfferCreateSearch;
    requestedMenuId?: string | null;
    menus: ReadonlyArray<{
        menuId: string;
        courses: ReadonlyArray<{ title: string; mealOptions: ReadonlyArray<unknown> }>;
    }>;
}): string[] {
    const fromSearch = menuIdsFromOfferCreateSearch(input.search);
    if (fromSearch.length > 0) return fromSearch;
    const requestedMenuId = input.requestedMenuId?.trim() || null;
    if (requestedMenuId == null) return [];
    const menu = input.menus.find((row) => row.menuId === requestedMenuId);
    if (
        menu == null ||
        !cookMenuSelectPanelMenuIsComplete(
            menu.courses.map((course) => ({ title: course.title, mealOptionCount: course.mealOptions.length })),
        )
    ) {
        return [];
    }
    return [requestedMenuId];
}

function addonIdsFromOfferCreateSearch(search: ProfileCookBookingRequestOfferCreateSearch): string[] {
    return idsFromOfferCreateSearch(search.addons);
}

function offerCreateSearchEqual(a: ProfileCookBookingRequestOfferCreateSearch, b: ProfileCookBookingRequestOfferCreateSearch): boolean {
    return a.menus === b.menus && a.addons === b.addons && a.price === b.price && a.message === b.message && a.step === b.step;
}

function searchToSearchStr(search: ProfileCookBookingRequestOfferCreateSearch): string {
    const params = new URLSearchParams();
    if (search.menus != null) params.set('menus', search.menus);
    if (search.addons != null) params.set('addons', search.addons);
    if (search.price != null) params.set('price', String(search.price));
    if (search.message != null) params.set('message', search.message);
    if (search.step != null) params.set('step', search.step);
    const serialized = params.toString();
    return serialized.length > 0 ? `?${serialized}` : '';
}

function isPoolUnavailableKind(typename: string | undefined): typename is CookBookingRequestPoolUnavailableKind {
    return (
        typename === 'CookBookingRequestCanceled' ||
        typename === 'CookBookingRequestTaken' ||
        typename === 'CookBookingRequestExpired' ||
        typename === 'CookBookingRequestOfferAlreadyExists'
    );
}

function CookBookingRequestOfferCreateSuccessDialog({
    open,
    locale,
    hasMoreOpenRequests,
    onGoToOffer,
    onReviewNext,
}: {
    open: boolean;
    locale: Locale;
    hasMoreOpenRequests: boolean;
    onGoToOffer: () => void;
    onReviewNext: () => void;
}) {
    return (
        <AlertDialog open={open}>
            <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
                <AlertDialogHeader>
                    <AlertDialogTitle>{t(locale, 'profileCook', 'offerCreate.sentTitle')}</AlertDialogTitle>
                    <AlertDialogDescription>{t(locale, 'profileCook', 'offerCreate.sentBody')}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    {hasMoreOpenRequests ? (
                        <AlertDialogCancel onClick={onReviewNext}>{t(locale, 'profileCook', 'offerCreate.reviewMore')}</AlertDialogCancel>
                    ) : null}
                    <AlertDialogAction onClick={onGoToOffer}>{t(locale, 'profileCook', 'offerCreate.goToOffer')}</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

export {
    profileCookBookingRequestOfferCreatePageDescription,
    profileCookBookingRequestOfferCreatePageTitle,
} from './profileCookBookingRequestOfferLabels';

const poolRoute = cookStubRouteBySlug('booking-request-pool');

export function ProfileCookBookingRequestOfferCreatePage({
    data,
    bookingRequestId,
    search,
}: {
    data: GqlCProfileCookBookingRequestOfferCreatePageQuery;
    bookingRequestId: string;
    search: ProfileCookBookingRequestOfferCreateSearch;
}) {
    const locale = useLocale();
    const navigate = useNavigate();
    const location = useLocation();
    const seedUser = data.currentSession.user ?? null;
    const seedCook = seedUser?.cook ?? null;
    const seedLookup = seedCook?.bookingRequestLookup ?? null;
    if (!seedCook || seedLookup == null || seedLookup.__typename === 'CookBookingRequestNotFound') {
        throw notFound();
    }

    const user = useUserUpdatesSeed(seedUser, ProfileCookBookingRequestOfferCreatePageUpdatesDocument, { bookingRequestId });
    const cook = user?.cook ?? null;
    const lookup = cook?.bookingRequestLookup ?? null;
    const request = lookup?.__typename === 'CookBookingRequestAvailable' ? lookup.bookingRequest : null;

    const [, createOffer] = useMutation(ProfileCookBookingRequestOfferCreatePageCreateDocument);
    const [, upsertMenu] = useMutation(ProfileMenuUpsertDocument);
    const [, refreshMenuEvaluation] = useMutation(ProfileCookBookingRequestOfferCreatePageMenuEvaluationRefreshDocument);
    const [, applyGeneratedMenu] = useMutation(ProfileCookBookingRequestOfferCreatePageGeneratedMenuApplyDocument);
    const [, trackFunnelInteraction] = useMutation(CookBookingRequestOfferFunnelTrackDocument);
    const menuEvaluationEnabled = useFeatureToggleActive('AI_MENU_EVALUATION');
    const offerAddonsEnabled = useFeatureToggleActive('BOOKING_REQUEST_OFFER_ADDONS');
    const messageFieldId = useId();

    const seedSuggestedOfferMessage =
        seedLookup.__typename === 'CookBookingRequestAvailable' ? seedLookup.bookingRequest.suggestedOfferMessage : '';
    const seedRequestedMenuId =
        seedLookup.__typename === 'CookBookingRequestAvailable' ? seedLookup.bookingRequest.requestedMenu?.menuId : null;
    const [priceSeedFromSearch] = useState(() => search.price);
    const [selectedMenuIds, setSelectedMenuIds] = useState(() =>
        initialOfferCreateSelectedMenuIds({
            search,
            requestedMenuId: seedRequestedMenuId,
            menus: seedCook?.menus ?? [],
        }),
    );
    const [selectedAddonIds, setSelectedAddonIds] = useState(() => addonIdsFromOfferCreateSearch(search));
    const [menuPriceCents, setMenuPriceCents] = useState(() => search.price ?? 0);
    const [priceValid, setPriceValid] = useState(false);
    const [message, setMessage] = useState(() => search.message ?? seedSuggestedOfferMessage);
    const [step, setStep] = useState<ProfileCookBookingRequestOfferCreateStep>(() => {
        const fromSearch = offerCreateStepFromSearch(search.step);
        if ((fromSearch === 'price' || fromSearch === 'message') && menuIdsFromOfferCreateSearch(search).length === 0) {
            return 'menus';
        }
        return fromSearch;
    });
    const [creatingOffer, setCreatingOffer] = useState(false);
    const [creatingMenu, setCreatingMenu] = useState(false);
    const [refreshingEvaluation, setRefreshingEvaluation] = useState(false);
    const [applyingGeneratedMenu, setApplyingGeneratedMenu] = useState(false);
    const [recommendationApplied, setRecommendationApplied] = useState(false);
    const [menuSelectionError, setMenuSelectionError] = useState<string | null>(null);
    const [createdOfferId, setCreatedOfferId] = useState<string | null>(null);
    const submittedOfferRef = useRef(false);
    const applyingGeneratedMenuRef = useRef(false);
    const pageTopRef = useRef<HTMLDivElement>(null);
    const menusSectionRef = useRef<HTMLDivElement>(null);
    const enteredFunnelStepsRef = useRef(new Set<CookBookingRequestOfferFunnelClientStep>());
    const messageContainsPhoneNumber = containsPhoneNumber(message);

    const trackFunnelStep = useEffectEvent(
        (type: 'step_entered' | 'step_completed', funnelStep: CookBookingRequestOfferFunnelClientStep) => {
            void trackFunnelInteraction({
                input: {
                    webPageKey: 'PROFILE',
                    area: cookBookingRequestOfferFunnelArea,
                    bookingRequestId,
                    interaction: { type, step: funnelStep },
                },
            });
        },
    );

    useEffect(() => {
        if (enteredFunnelStepsRef.current.has('offer_create')) return;
        enteredFunnelStepsRef.current.add('offer_create');
        trackFunnelStep('step_entered', 'offer_create');
    }, []);

    useEffect(() => {
        if (enteredFunnelStepsRef.current.has(step)) return;
        enteredFunnelStepsRef.current.add(step);
        trackFunnelStep('step_entered', step);
    }, [step]);

    useEffect(() => {
        if (user == null || cook == null) return;
        // Offer create flips lookup to OfferAlreadyExists; keep the success dialog open.
        if (submittedOfferRef.current || creatingOffer || createdOfferId != null) return;
        if (lookup == null || lookup.__typename === 'CookBookingRequestNotFound') return;
        if (isPoolUnavailableKind(lookup.__typename)) return;
        if (request == null) return;
        const declined = request.cookPoolDetails?.declinedAt != null;
        const ready = cook.stripeStatus === 'COMPLETED' && cook.canCreateOffers;
        const hasOrigin = cook.exactTravelOriginAddress != null;
        if (declined || !ready || !hasOrigin) {
            void navigate({ to: '/{-$locale}/profile/booking-request-pool/$bookingRequestId', params: { bookingRequestId } });
        }
    }, [bookingRequestId, cook, createdOfferId, creatingOffer, lookup, navigate, request, user]);

    useEffect(() => {
        if (cook == null) return;
        // Keep incomplete draft ids (new menu / Fertigstellen returnTo); only drop
        // ids that disappeared from inventory. Continue still requires completeness.
        setSelectedMenuIds((current) => {
            const next = current.filter((menuId) => cook.menus.some((row) => row.menuId === menuId));
            return next.length === current.length ? current : next;
        });
        setSelectedAddonIds((current) => {
            const next = current.filter((addonId) => cook.offerAddons.some((row) => row.cookOfferAddonId === addonId));
            return next.length === current.length ? current : next;
        });
    }, [cook]);

    useEffect(() => {
        if (step === 'menus') return;
        if (selectedMenuIds.length > 0) return;
        setStep('menus');
    }, [selectedMenuIds.length, step]);

    useEffect(() => {
        const next = profileCookBookingRequestOfferCreateSearchForUrl({
            menus: selectedMenuIds,
            addons: offerAddonsEnabled ? selectedAddonIds : [],
            price: menuPriceCents,
            message,
            step,
        });
        if (offerCreateSearchEqual(next, search)) return;
        void navigate({
            to: '/{-$locale}/profile/booking-request-pool/$bookingRequestId/create',
            params: { bookingRequestId },
            search: next,
            replace: true,
        });
    }, [bookingRequestId, menuPriceCents, message, navigate, offerAddonsEnabled, search, selectedAddonIds, selectedMenuIds, step]);

    if (cook == null || lookup == null) {
        return null;
    }

    if (lookup.__typename === 'CookBookingRequestNotFound') {
        throw notFound();
    }

    if (isPoolUnavailableKind(lookup.__typename)) {
        if (createdOfferId != null) {
            const remainingOpenAfterCreate = (cook.openBookingRequests ?? []).filter(
                (open) => open.bookingRequestId !== bookingRequestId,
            ).length;
            return (
                <CookBookingRequestOfferCreateSuccessDialog
                    open
                    locale={locale}
                    hasMoreOpenRequests={remainingOpenAfterCreate > 0}
                    onGoToOffer={() => {
                        void navigate({
                            to: '/{-$locale}/profile/booking-request-offers/$bookingRequestOfferId',
                            params: { bookingRequestOfferId: createdOfferId },
                        });
                    }}
                    onReviewNext={() => {
                        void navigate({ to: poolRoute.to });
                    }}
                />
            );
        }
        if (submittedOfferRef.current || creatingOffer) {
            return null;
        }
        return (
            <CookBookingRequestPoolUnavailable
                kind={lookup.__typename}
                locale={locale}
                bookingRequestOfferId={
                    lookup.__typename === 'CookBookingRequestOfferAlreadyExists' ? lookup.bookingRequestOfferId : undefined
                }
            />
        );
    }

    if (request == null) {
        return null;
    }

    const stripeReady = cook.stripeStatus === 'COMPLETED' && cook.canCreateOffers;
    const hasTravelOrigin = cook.exactTravelOriginAddress != null;
    const travelExpensesCents = request.estimatedTravelExpensesCents ?? 0;
    const adults = request.participants.filter((participant) => participant.type === 'ADULT').length;
    const discounted = request.participants.filter((participant) => participant.type === 'DISCOUNTED').length;
    const paidParticipants = adults + discounted;
    const remainingOpenAfterThis = cook.openBookingRequests.filter((open) => open.bookingRequestId !== bookingRequestId).length;
    const initialPricePerPersonCents =
        priceSeedFromSearch != null && priceSeedFromSearch > 0 && paidParticipants > 0
            ? Math.round(priceSeedFromSearch / paidParticipants)
            : undefined;

    const inventoryMenus = cook.menus.map((menu) => ({
        menuId: menu.menuId,
        title: menu.title,
        description: menu.description,
        courseMealOptionImages: menu.courseMealOptionImages,
        courses: menu.courses.map((course) => ({
            title: course.title,
            mealOptionCount: course.mealOptions.length,
        })),
    }));

    async function onCreateOffer() {
        const suggestedMenuIds = completeSelectedMenuIds();
        if (suggestedMenuIds.length === 0) {
            setMenuSelectionError(t(locale, 'profileCook', 'offerCreate.selectMenu'));
            setStep('menus');
            return;
        }
        setMenuSelectionError(null);
        if (!priceValid || menuPriceCents <= 0) {
            toast.error(t(locale, 'profileCook', 'offerCreate.validPrice'));
            return;
        }
        const trimmedMessage = message.trim();
        if (trimmedMessage.length > 0 && containsPhoneNumber(trimmedMessage)) {
            return;
        }
        trackFunnelStep('step_completed', 'message');
        setCreatingOffer(true);
        try {
            const result = await createOffer({
                input: {
                    bookingRequestId,
                    suggestedMenuIds,
                    suggestedAddonIds: offerAddonsEnabled ? selectedAddonIds : undefined,
                    menuPriceCents,
                    message: trimmedMessage.length > 0 ? trimmedMessage : null,
                },
            });
            const offerId = result.data?.user.cook.bookingRequestOfferCreate.referenceId;
            if (result.error || !result.data?.user.cook.bookingRequestOfferCreate.success || offerId == null) {
                throw new Error('offer create failed');
            }
            submittedOfferRef.current = true;
            setCreatedOfferId(offerId);
        } catch {
            toast.error(t(locale, 'profileCook', 'offerCreate.createFailed'));
        } finally {
            setCreatingOffer(false);
        }
    }

    async function goToCreatedOffer() {
        if (createdOfferId == null) return;
        await navigate({
            to: '/{-$locale}/profile/booking-request-offers/$bookingRequestOfferId',
            params: { bookingRequestOfferId: createdOfferId },
        });
    }

    async function reviewNextBookingRequests() {
        await navigate({ to: poolRoute.to });
    }

    function completeSelectedMenuIds(): string[] {
        return selectedMenuIds.filter((menuId) => {
            const menu = inventoryMenus.find((row) => row.menuId === menuId);
            return menu != null && cookMenuSelectPanelMenuIsComplete(menu.courses);
        });
    }

    function onContinueToPrice() {
        const suggestedMenuIds = completeSelectedMenuIds();
        if (suggestedMenuIds.length === 0) {
            setMenuSelectionError(t(locale, 'profileCook', 'offerCreate.selectMenu'));
            menusSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        setMenuSelectionError(null);
        trackFunnelStep('step_completed', 'menus');
        trackFunnelStep('step_completed', 'offer_create');
        setStep('price');
        pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function onContinueToMessage() {
        if (!priceValid || menuPriceCents <= 0) {
            toast.error(t(locale, 'profileCook', 'offerCreate.validPrice'));
            return;
        }
        trackFunnelStep('step_completed', 'price');
        setStep('message');
        pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function onBackFromPrice() {
        setStep('menus');
        pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function onBackFromMessage() {
        setStep('price');
        pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function toggleMenu(menuId: string) {
        const menu = inventoryMenus.find((row) => row.menuId === menuId);
        if (menu == null || !cookMenuSelectPanelMenuIsComplete(menu.courses)) return;
        setSelectedMenuIds((current) => {
            const next = current.includes(menuId) ? current.filter((id) => id !== menuId) : [...current, menuId];
            if (next.length > 0) setMenuSelectionError(null);
            return next;
        });
    }

    function returnToOfferCreate(menus: readonly string[]): string {
        return returnToFromLocation({
            pathname: location.pathname,
            searchStr: searchToSearchStr(
                profileCookBookingRequestOfferCreateSearchForUrl({
                    menus,
                    addons: offerAddonsEnabled ? selectedAddonIds : [],
                    price: menuPriceCents,
                    message,
                    step: 'menus',
                }),
            ),
        });
    }

    async function navigateToMenuEdit(menuId: string, menusForReturn: readonly string[]) {
        await navigate({
            to: '/{-$locale}/profile/menus/$menuId/edit',
            params: { menuId },
            search: { returnTo: returnToOfferCreate(menusForReturn) },
        });
    }

    const busy = creatingOffer || creatingMenu || refreshingEvaluation || applyingGeneratedMenu;
    const poolDetails = request.cookPoolDetails;
    const menuEvaluation = poolDetails?.menuEvaluation ?? null;
    const menuEvaluationLoading = poolDetails?.menuEvaluationLoading === true;
    const generatedMenu = menuEvaluation?.generatedMenu ?? null;
    const hasCompleteMenuSelection = completeSelectedMenuIds().length > 0;
    const stepNumber = step === 'menus' ? 1 : step === 'price' ? 2 : 3;
    const progressPercent = Math.min(100, Math.max(0, (stepNumber / 3) * 100));
    const stepCopy = offerCreateStepCopy(step, locale);
    const cookDisplayName = (cook.stageName?.trim() || user?.firstName?.trim() || '').trim() || '?';
    const selectedMenuTitles = completeSelectedMenuIds()
        .map((menuId) => inventoryMenus.find((row) => row.menuId === menuId)?.title.trim() ?? '')
        .filter((title) => title.length > 0);
    const customerTotalCents = bookingRequestOfferPriceCalculate({
        menuPriceCents,
        travelExpensesCents,
    }).totalWithoutDiscountsCentsCustomer;

    async function onRefreshMenuEvaluation() {
        if (busy || !menuEvaluationEnabled) return;
        setRefreshingEvaluation(true);
        try {
            const result = await refreshMenuEvaluation({ bookingRequestId });
            if (result.error || !result.data?.user.cook.bookingRequestMenuEvaluationRefresh.success) {
                throw new Error('refresh failed');
            }
            setRecommendationApplied(false);
            applyingGeneratedMenuRef.current = false;
        } catch {
            toast.error(t(locale, 'profileCook', 'offerCreate.refreshFailed'));
        } finally {
            setRefreshingEvaluation(false);
        }
    }

    async function onApplyGeneratedMenu() {
        // Ref guard: React state is async, so a double-click can pass `busy` twice.
        if (applyingGeneratedMenuRef.current || busy || !menuEvaluationEnabled || generatedMenu == null) return;
        applyingGeneratedMenuRef.current = true;
        setApplyingGeneratedMenu(true);
        try {
            const result = await applyGeneratedMenu({ bookingRequestId });
            const menuId = result.data?.user.cook.bookingRequestGeneratedMenuApply.referenceId;
            if (result.error || !result.data?.user.cook.bookingRequestGeneratedMenuApply.success || menuId == null) {
                throw new Error('apply failed');
            }
            setSelectedMenuIds((current) => (current.includes(menuId) ? current : [...current, menuId]));
            setMenuSelectionError(null);
            setRecommendationApplied(true);
            toast.success(t(locale, 'profileCook', 'offerCreate.recommendedCreated'));
        } catch {
            toast.error(t(locale, 'profileCook', 'offerCreate.applyFailed'));
            applyingGeneratedMenuRef.current = false;
        } finally {
            setApplyingGeneratedMenu(false);
        }
    }

    async function onCreateMenu() {
        if (busy) return;
        setCreatingMenu(true);
        try {
            const result = await upsertMenu({});
            const menuId = result.data?.user.cook.menuUpsert.referenceId;
            if (!menuId || result.error) throw new Error('create failed');
            const menusForReturn = selectedMenuIds.includes(menuId) ? selectedMenuIds : [...selectedMenuIds, menuId];
            toast.success(t(locale, 'profileCook', 'offerMenusEdit.menuCreated'));
            await navigateToMenuEdit(menuId, menusForReturn);
        } catch {
            toast.error(t(locale, 'profileCook', 'actions.createFailed'));
            setCreatingMenu(false);
        }
    }

    async function onEditMenu(menuId: string) {
        if (busy) return;
        const menu = inventoryMenus.find((row) => row.menuId === menuId);
        const preselectOnReturn = selectedMenuIds.includes(menuId) || (menu != null && !cookMenuSelectPanelMenuIsComplete(menu.courses));
        const menusForReturn = preselectOnReturn && !selectedMenuIds.includes(menuId) ? [...selectedMenuIds, menuId] : selectedMenuIds;
        await navigateToMenuEdit(menuId, menusForReturn);
    }

    return (
        <>
            <CookBookingRequestOfferCreateSuccessDialog
                open={createdOfferId != null}
                locale={locale}
                hasMoreOpenRequests={remainingOpenAfterThis > 0}
                onGoToOffer={() => {
                    void goToCreatedOffer();
                }}
                onReviewNext={() => {
                    void reviewNextBookingRequests();
                }}
            />
            <ProfilePinnedFooterLayout
                className="@container"
                contentClassName="grid content-start gap-8"
                footer={
                    step === 'menus' ? (
                        <>
                            <Button type="button" variant="outline" className="flex-1 md:flex-initial" asChild disabled={busy}>
                                <Link to="/{-$locale}/profile/booking-request-pool/$bookingRequestId" params={{ bookingRequestId }}>
                                    {t(locale, 'common', 'cancel')}
                                </Link>
                            </Button>
                            <Button
                                type="button"
                                className="flex-1 md:flex-initial"
                                disabled={busy || !hasCompleteMenuSelection}
                                onClick={onContinueToPrice}
                            >
                                {t(locale, 'profileCook', 'actions.continue')}
                            </Button>
                        </>
                    ) : step === 'price' ? (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1 md:flex-initial"
                                disabled={busy}
                                onClick={onBackFromPrice}
                            >
                                {t(locale, 'profileCook', 'actions.back')}
                            </Button>
                            <Button
                                type="button"
                                className="flex-1 md:flex-initial"
                                disabled={busy || !priceValid}
                                onClick={onContinueToMessage}
                            >
                                {t(locale, 'profileCook', 'actions.continue')}
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1 md:flex-initial"
                                disabled={busy}
                                onClick={onBackFromMessage}
                            >
                                {t(locale, 'profileCook', 'actions.back')}
                            </Button>
                            <Button
                                type="button"
                                className="flex-1 md:flex-initial"
                                disabled={busy || !stripeReady || !hasTravelOrigin || !priceValid || messageContainsPhoneNumber}
                                onClick={() => void onCreateOffer()}
                            >
                                {creatingOffer
                                    ? t(locale, 'profileCook', 'offerCreate.sending')
                                    : t(locale, 'profileCook', 'offerCreate.makeOffer')}
                            </Button>
                        </>
                    )
                }
            >
                <div ref={pageTopRef} className="grid gap-3">
                    <div aria-hidden="true" className="overflow-hidden rounded-full bg-muted">
                        <div className="h-2 rounded-full bg-primary transition-[width]" style={{ width: `${progressPercent}%` }} />
                    </div>
                    <div className="grid gap-1">
                        <h1 className="font-serif text-2xl text-foreground">{stepCopy.title}</h1>
                        {stepCopy.subTitle != null ? <p className="text-sm text-muted-foreground">{stepCopy.subTitle}</p> : null}
                    </div>
                </div>

                <div
                    ref={menusSectionRef}
                    className={cn('grid gap-3', step !== 'menus' && 'hidden')}
                    aria-hidden={step !== 'menus'}
                    inert={step !== 'menus' ? true : undefined}
                >
                    {menuSelectionError != null ? <StatusAlert tone="error">{menuSelectionError}</StatusAlert> : null}
                    {request.requestedMenu ? (
                        <StatusAlert tone="info">
                            {t(
                                locale,
                                'profileCook',
                                inventoryMenus.some(
                                    (menu) =>
                                        menu.menuId === request.requestedMenu?.menuId && cookMenuSelectPanelMenuIsComplete(menu.courses),
                                )
                                    ? 'offerCreate.requestedMenu'
                                    : 'offerCreate.requestedMenuMissing',
                                { title: request.requestedMenu.title },
                            )}
                        </StatusAlert>
                    ) : null}
                    <CookMenuSelectPanel
                        menus={inventoryMenus}
                        selectedMenuIds={selectedMenuIds}
                        onToggle={toggleMenu}
                        onCreateMenu={() => void onCreateMenu()}
                        onMenuApplied={(menuId) => {
                            setSelectedMenuIds((current) => (current.includes(menuId) ? current : [...current, menuId]));
                            setMenuSelectionError(null);
                            toast.success(t(locale, 'profileCook', 'offerMenusEdit.menuCreatedSelected'));
                        }}
                        onEditMenu={(menuId) => void onEditMenu(menuId)}
                        createMenuDisabled={busy}
                        editMenuDisabled={busy}
                        menuEvaluations={menuEvaluationEnabled ? (menuEvaluation?.menus ?? null) : null}
                        menuEvaluationLoading={menuEvaluationEnabled && menuEvaluationLoading}
                        evaluationSummary={
                            menuEvaluationEnabled && !recommendationApplied ? (menuEvaluation?.evaluationSummary ?? null) : null
                        }
                        generatedMenu={
                            menuEvaluationEnabled && generatedMenu != null && !recommendationApplied
                                ? {
                                      title: generatedMenu.title,
                                      description: generatedMenu.description,
                                      courseCount: generatedMenu.courses.length,
                                  }
                                : null
                        }
                        onApplyGeneratedMenu={
                            menuEvaluationEnabled && generatedMenu != null && !recommendationApplied
                                ? () => void onApplyGeneratedMenu()
                                : undefined
                        }
                        applyGeneratedMenuDisabled={busy || recommendationApplied}
                        onRefreshEvaluation={menuEvaluationEnabled ? () => void onRefreshMenuEvaluation() : undefined}
                        refreshEvaluationDisabled={busy}
                    />
                </div>

                <div
                    className={cn('grid max-w-lg gap-8', step !== 'price' && 'hidden')}
                    aria-hidden={step !== 'price'}
                    inert={step !== 'price' ? true : undefined}
                >
                    <BookingRequestOfferPriceConfigurationPanel
                        locale={locale}
                        viewer="cook"
                        participantsAdult={adults}
                        participantsDiscounted={discounted}
                        travelExpensesCents={travelExpensesCents}
                        guidance={{
                            suggestedOfferAmountCents: request.suggestedOfferAmountCents,
                            minOfferAmountCents: request.minOfferAmountCents ?? null,
                            maxOfferAmountCents: request.maxOfferAmountCents ?? null,
                            minOfferAmountHardCents: request.minOfferAmountHardCents ?? null,
                        }}
                        resetKey={request.bookingRequestId}
                        initialPricePerPersonCents={initialPricePerPersonCents}
                        disabled={busy}
                        onMenuPriceCentsChange={setMenuPriceCents}
                        onValidChange={setPriceValid}
                    />
                    {offerAddonsEnabled ? (
                        <section className="grid gap-3">
                            <div className="grid gap-1">
                                <h2 className="text-sm font-medium text-foreground">{t(locale, 'profileCook', 'offerCreate.extras')}</h2>
                                <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'offerCreate.extrasHint')}</p>
                            </div>
                            {cook.offerAddons.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    {t(locale, 'profileCook', 'offerCreate.noExtras')}{' '}
                                    <Link to="/{-$locale}/profile/offer-addons" className="underline">
                                        {t(locale, 'profileCook', 'offerCreate.openLibrary')}
                                    </Link>
                                </p>
                            ) : (
                                <ul className="grid gap-2">
                                    {cook.offerAddons.map((addon) => {
                                        const selected = selectedAddonIds.includes(addon.cookOfferAddonId);
                                        return (
                                            <li key={addon.cookOfferAddonId}>
                                                <label
                                                    className={cn(
                                                        'flex cursor-pointer items-start gap-3 rounded-xl border p-3',
                                                        selected && 'border-primary',
                                                    )}
                                                >
                                                    <Checkbox
                                                        checked={selected}
                                                        disabled={busy}
                                                        aria-label={addon.title}
                                                        onCheckedChange={(checked) => {
                                                            if (checked === 'indeterminate') return;
                                                            setSelectedAddonIds((current) =>
                                                                checked
                                                                    ? current.includes(addon.cookOfferAddonId)
                                                                        ? current
                                                                        : [...current, addon.cookOfferAddonId]
                                                                    : current.filter((id) => id !== addon.cookOfferAddonId),
                                                            );
                                                        }}
                                                    />
                                                    <span className="grid min-w-0 gap-1">
                                                        <span className="font-medium text-foreground">{addon.title}</span>
                                                        {addon.description.trim().length > 0 ? (
                                                            <span className="text-sm text-muted-foreground">{addon.description}</span>
                                                        ) : null}
                                                        <span className="text-sm text-muted-foreground">
                                                            {offerAddonPriceLabel(addon.priceCents, addon.pricingUnit, locale)}
                                                        </span>
                                                    </span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                    ) : null}
                </div>

                <div
                    className={cn('grid max-w-lg gap-8', step !== 'message' && 'hidden')}
                    aria-hidden={step !== 'message'}
                    inert={step !== 'message' ? true : undefined}
                >
                    <div className="grid gap-2">
                        <label htmlFor={messageFieldId} className="sr-only">
                            {t(locale, 'profileCook', 'offerCreate.messageToGuest')}
                        </label>
                        {messageContainsPhoneNumber ? (
                            <StatusAlert tone="warning">{t(locale, 'profileCook', 'offerCreate.phoneSharingChat')}</StatusAlert>
                        ) : null}
                        <Textarea
                            id={messageFieldId}
                            rows={5}
                            value={message}
                            disabled={busy}
                            maxLength={OFFER_CREATE_MESSAGE_MAX_LENGTH}
                            onChange={(event) => setMessage(event.target.value)}
                            placeholder={t(locale, 'profileCook', 'offerCreate.messagePlaceholder')}
                            aria-invalid={messageContainsPhoneNumber || undefined}
                        />
                    </div>

                    {!stripeReady || !hasTravelOrigin ? (
                        <StatusAlert tone="warning" title={t(locale, 'profileCook', 'offerCreate.requirementsMissing')}>
                            {t(locale, 'profileCook', 'offerCreate.requirementsBody')}
                        </StatusAlert>
                    ) : null}

                    <div className="grid gap-2">
                        <p className="text-sm font-medium text-foreground">{t(locale, 'profileCook', 'offerCreate.guestPreview')}</p>
                        <CustomerBookingRequestOfferCard
                            interactive={false}
                            bookingRequestId={bookingRequestId}
                            className="max-w-sm"
                            offer={{
                                bookingRequestOfferId: 'preview',
                                status: 'USER_NEEDS_TO_ACCEPT',
                                userUnreadNotificationCount: 0,
                                totalCentsCustomer: null,
                                totalWithoutDiscountsCentsCustomer: customerTotalCents,
                                configuredMenu: null,
                                suggestedMenus: selectedMenuTitles.map((title) => ({ title })),
                                cook: {
                                    city: cook.exactTravelOriginAddress?.city ?? null,
                                    cuisineStyle: cook.cuisineStyle ?? null,
                                    cookingPhilosophy: cook.cookingPhilosophy ?? null,
                                    user: {
                                        display: cookDisplayName,
                                        profilePicture: user?.profilePicture ?? null,
                                    },
                                },
                            }}
                        />
                    </div>
                </div>
            </ProfilePinnedFooterLayout>
        </>
    );
}
