import { useForm, useSelector } from '@tanstack/react-form';
import { Link, useNavigate } from '@tanstack/react-router';
import { SparklesIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useMutation, useQuery } from 'urql';

import { t } from '../../../i18n/t';
import { containsPhoneNumber, cookPathNameTryNormalize, userDisplayName } from '../../../shared';
import { cookBiographyNormalize } from '../../../shared/cookBiographyContact';
import { cookDefaultOfferMessageFormFrom, cookDefaultOfferMessageUpdateFrom } from '../../../shared/cookDefaultOfferMessage';
import {
    cookPresenceLinksEqual,
    cookPresenceLinksFormFrom,
    cookPresenceLinksFromStored,
    cookPresenceLinksInputFrom,
    cookPresenceLinksNormalize,
} from '../../../shared/cookPresenceLinks';
import { COOKING_PHILOSOPHIES, CUISINE_STYLES } from '../../../shared/cookProfile';
import type { Locale } from '../../../shared/locale';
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
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '../../components/base/combobox';
import { Skeleton } from '../../components/base/skeleton';
import { Spinner } from '../../components/base/spinner';
import { Switch } from '../../components/base/switch';
import { Textarea } from '../../components/base/textarea';
import { BiographySuggestionReview } from '../../components/BiographySuggestionReview';
import { CookBiographyContactNotice } from '../../components/CookBiographyContactNotice';
import { CookDefaultOfferMessageFields } from '../../components/CookDefaultOfferMessageFields';
import { CookLogoEditor } from '../../components/CookLogoEditor';
import { CookPathNameFields } from '../../components/CookPathNameFields';
import { CookPresenceLinksFields, cookPresenceLinksIssueMessage } from '../../components/CookPresenceLinksEditor';
import { ProfilePictureEditor } from '../../components/ProfilePictureEditor';
import { ProfilePinnedFooterLayout } from '../../components/ProfilePinnedFooterLayout';
import type { GqlCProfileCookChefProfileCookFragment, GqlCProfileCookChefProfilePageQuery } from '../../graphql/generated';
import {
    ProfileCookBiographySuggestDocument,
    ProfileCookChefProfilePageUpdatesDocument,
    ProfileCookChefProfileUserUpdateDocument,
    ProfileCookPathNameAvailableDocument,
    ProfileCookPresenceLinksReplaceDocument,
    ProfileCookUpdateDocument,
} from '../../graphql/generated';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useFeatureToggleActive } from '../../hooks/useFeatureToggleActive';
import { useLocale } from '../../hooks/useLocale';
import { useUserUpdatesSeed } from '../../hooks/useUserUpdatesSeed';

import { cookNavRouteBySlug } from './cookCatalog';

const route = cookNavRouteBySlug('chef-profile');
export function profileCookChefProfileEditPageTitle(locale: Locale): string {
    return t(locale, 'profileCook', 'chefProfileEdit.title');
}
export const profileCookChefProfileEditPageDescription = route.description;

const CUISINE_STYLE_ITEMS = [...CUISINE_STYLES];
const COOKING_PHILOSOPHY_ITEMS = [...COOKING_PHILOSOPHIES];

type ChefProfileFormValues = {
    biography: string;
    cuisineStyle: string;
    cookingPhilosophy: string;
    pathName: string;
    presenceLinks: ReturnType<typeof cookPresenceLinksFormFrom>;
} & ReturnType<typeof cookDefaultOfferMessageFormFrom>;

function formFromCook(next: GqlCProfileCookChefProfileCookFragment): ChefProfileFormValues {
    return {
        biography: next.biography,
        cuisineStyle: next.cuisineStyle ?? '',
        cookingPhilosophy: next.cookingPhilosophy ?? '',
        pathName: next.pathName,
        presenceLinks: cookPresenceLinksFormFrom(next.presenceLinks),
        ...cookDefaultOfferMessageFormFrom(next.defaultOfferMessage ?? null),
    };
}

export function ProfileCookChefProfileEditPage({ data }: { data: GqlCProfileCookChefProfilePageQuery }) {
    const locale = useLocale();
    const navigate = useNavigate();
    const seedUser = data.currentSession.user ?? null;
    const user = useUserUpdatesSeed(seedUser, ProfileCookChefProfilePageUpdatesDocument);
    const [, updateCook] = useMutation(ProfileCookUpdateDocument);
    const [, replacePresenceLinks] = useMutation(ProfileCookPresenceLinksReplaceDocument);
    const [{ fetching: biographySuggestFetching }, biographySuggest] = useMutation(ProfileCookBiographySuggestDocument);
    const [, userUpdate] = useMutation(ProfileCookChefProfileUserUpdateDocument);
    const biographyAiWriteEnabled = useFeatureToggleActive('COOK_BIOGRAPHY_AI_WRITE');
    const presenceLinksEnabled = useFeatureToggleActive('COOK_PRESENCE_LINKS');
    const pathNameEnabled = useFeatureToggleActive('COOK_PUBLIC_PROFILE_PATH_NAME');
    const [profilePictureBusy, setProfilePictureBusy] = useState(false);
    const [logoBusy, setLogoBusy] = useState(false);
    const [visibilitySaving, setVisibilitySaving] = useState(false);
    const [pendingVisible, setPendingVisible] = useState<boolean | null>(null);
    const [biographySuggestion, setBiographySuggestion] = useState<string | null>(null);
    const [summaryRefreshPending, setSummaryRefreshPending] = useState(false);

    const cook = user?.cook ?? null;

    const form = useForm({
        defaultValues: cook
            ? formFromCook(cook)
            : {
                  biography: '',
                  cuisineStyle: '',
                  cookingPhilosophy: '',
                  pathName: '',
                  presenceLinks: cookPresenceLinksFormFrom(null),
                  ...cookDefaultOfferMessageFormFrom(null),
              },
        onSubmit: async ({ value }) => {
            if (!cook) return;

            const nextCuisine = value.cuisineStyle.trim();
            const nextPhilosophy = value.cookingPhilosophy.trim();
            const biography = cookBiographyNormalize(value.biography);
            const biographyChanged = biography !== cook.biography;
            if (value.defaultOfferMessageMode === 'custom' && containsPhoneNumber(value.defaultOfferMessageText)) {
                toast.error(t(locale, 'profileCook', 'actions.phoneSharingBlocked'));
                return;
            }
            const defaultOfferMessage = cookDefaultOfferMessageUpdateFrom({
                current: cook.defaultOfferMessage ?? null,
                mode: value.defaultOfferMessageMode,
                text: value.defaultOfferMessageText,
            });

            if (presenceLinksEnabled) {
                const normalized = cookPresenceLinksNormalize(cookPresenceLinksInputFrom(value.presenceLinks));
                if (!normalized.ok) {
                    toast.error(cookPresenceLinksIssueMessage(normalized.issue, locale));
                    return;
                }
                const current = cookPresenceLinksFromStored(cook.presenceLinks);
                if (!cookPresenceLinksEqual(current, normalized.value)) {
                    const presenceResult = await replacePresenceLinks({
                        input: cookPresenceLinksInputFrom(value.presenceLinks),
                    });
                    if (presenceResult.error || !presenceResult.data?.user.cook.presenceLinksReplace.success) {
                        toast.error(t(locale, 'common', 'saveFailed'));
                        return;
                    }
                }
            }

            const result = await updateCook({
                input: {
                    biography,
                    cuisineStyle: nextCuisine || null,
                    cookingPhilosophy: nextPhilosophy || null,
                    ...(pathNameEnabled && value.pathName !== cook.pathName ? { pathName: value.pathName } : {}),
                    ...(defaultOfferMessage !== undefined ? { defaultOfferMessage } : {}),
                },
            });
            if (result.error || !result.data?.user.cook.update.success) {
                toast.error(t(locale, 'common', 'saveFailed'));
                return;
            }

            form.reset({
                biography,
                cuisineStyle: nextCuisine,
                cookingPhilosophy: nextPhilosophy,
                pathName: value.pathName,
                presenceLinks: value.presenceLinks,
                defaultOfferMessageMode: value.defaultOfferMessageMode,
                defaultOfferMessageText: value.defaultOfferMessageText,
            });

            if (biographyChanged) {
                if (biography) {
                    setSummaryRefreshPending(true);
                    toast.success(t(locale, 'profileCook', 'chefProfileEdit.savedUpdating'));
                } else {
                    setSummaryRefreshPending(false);
                    toast.success(t(locale, 'profileCook', 'actions.saved'));
                }
                return;
            }

            toast.success(t(locale, 'profileCook', 'actions.saved'));
            await navigate({ to: '/{-$locale}/profile/chef-profile' });
        },
    });

    const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
    const isDirty = useSelector(form.store, (state) => state.isDirty);
    const biographyValue = useSelector(form.store, (state) => state.values.biography);
    const pathNameValue = useSelector(form.store, (state) => state.values.pathName);
    const debouncedPathName = useDebouncedValue(pathNameValue, 300);
    const [{ data: pathNameAvailabilityData, fetching: pathNameChecking }] = useQuery({
        query: ProfileCookPathNameAvailableDocument,
        variables: { pathName: debouncedPathName },
        pause: !pathNameEnabled || !cook || debouncedPathName.length === 0,
    });
    const pathNameAvailability = pathNameAvailabilityData?.currentSession.user?.cook?.pathNameAvailable ?? null;
    const pathNameChanged = Boolean(pathNameEnabled && cook && pathNameValue !== cook.pathName);
    const pathNameBlocked =
        pathNameChanged &&
        (pathNameValue !== debouncedPathName ||
            pathNameChecking ||
            pathNameAvailability === 'TAKEN' ||
            pathNameAvailability === 'INVALID' ||
            cookPathNameTryNormalize(pathNameValue) == null);

    useEffect(() => {
        if (!cook) return;
        if (!isDirty) {
            form.reset(formFromCook(cook));
        }
    }, [form, isDirty, cook]);

    useEffect(() => {
        if (!summaryRefreshPending) return;
        if (cook?.biographySummaryGenerating) {
            // Server owns the flag for the rest of the run.
            setSummaryRefreshPending(false);
        }
    }, [cook?.biographySummaryGenerating, summaryRefreshPending]);

    if (!user || !cook) {
        return null;
    }

    async function onProfilePictureLink(fileUploadId: string) {
        const result = await userUpdate({ user: { profilePictureFileUploadId: fileUploadId } });
        if (result.error || !result.data?.user.userUpdate.success) {
            throw result.error ?? new Error('Could not save.');
        }
    }

    async function onProfilePictureClear() {
        const result = await userUpdate({ user: { profilePictureFileUploadId: null } });
        if (result.error || !result.data?.user.userUpdate.success) {
            throw result.error ?? new Error('Could not save.');
        }
    }

    async function onLogoLink(fileUploadId: string) {
        const result = await updateCook({ input: { logoFileUploadId: fileUploadId } });
        if (result.error || !result.data?.user.cook.update.success) {
            throw result.error ?? new Error('Could not save.');
        }
    }

    async function onLogoClear() {
        const result = await updateCook({ input: { logoFileUploadId: null } });
        if (result.error || !result.data?.user.cook.update.success) {
            throw result.error ?? new Error('Could not save.');
        }
    }

    const formBusy = isSubmitting || profilePictureBusy || logoBusy || visibilitySaving;
    const confirmCopy =
        cook == null || pendingVisible == null
            ? null
            : visibilityConfirmCopy({
                  nextVisible: pendingVisible,
                  isApprovedByAdmin: cook.isApprovedByAdmin,
                  locale,
              });

    async function confirmVisibilityChange() {
        if (!cook || pendingVisible == null || visibilitySaving || pendingVisible === cook.isVisible) {
            setPendingVisible(null);
            return;
        }
        setVisibilitySaving(true);
        const result = await updateCook({ input: { isVisible: pendingVisible } });
        setVisibilitySaving(false);
        setPendingVisible(null);
        if (result.error || !result.data?.user.cook.update.success) {
            toast.error(t(locale, 'common', 'saveFailed'));
            return;
        }
        toast.success(t(locale, 'profileCook', 'actions.saved'));
    }
    const reviewingSuggestion = biographySuggestion != null;
    const summaryGenerating = summaryRefreshPending || cook.biographySummaryGenerating;

    async function onBiographySuggest(currentBiography: string) {
        const result = await biographySuggest({ currentBiography });
        const suggestion = result.data?.user.cook.biographySuggest;
        if (result.error || !suggestion) {
            toast.error(t(locale, 'profileCook', 'chefProfileEdit.bioGenerateFailed'));
            return;
        }
        setBiographySuggestion(suggestion);
    }

    function onAcceptBiographySuggestion() {
        if (!biographySuggestion) return;
        form.setFieldValue('biography', cookBiographyNormalize(biographySuggestion));
        setBiographySuggestion(null);
    }

    return (
        <ProfilePinnedFooterLayout
            contentClassName="grid min-w-0 content-start gap-8"
            footer={
                isDirty ? (
                    <>
                        <Button type="button" variant="outline" disabled={formBusy} asChild>
                            <Link to="/{-$locale}/profile/chef-profile">{t(locale, 'common', 'cancel')}</Link>
                        </Button>
                        <Button type="submit" form="chef-profile-form" disabled={formBusy || reviewingSuggestion || pathNameBlocked}>
                            {isSubmitting ? t(locale, 'profileCook', 'actions.saving') : t(locale, 'common', 'save')}
                        </Button>
                    </>
                ) : (
                    <Button type="button" disabled={formBusy} asChild>
                        <Link to="/{-$locale}/profile/chef-profile">{t(locale, 'profileCook', 'chefProfileEdit.backToProfile')}</Link>
                    </Button>
                )
            }
        >
            <h1 className="sr-only">{profileCookChefProfileEditPageTitle(locale)}</h1>

            <div className="grid min-w-0 gap-8 sm:grid-cols-2 sm:items-start">
                <section className="grid min-w-0 gap-3">
                    <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
                        {t(locale, 'profileCook', 'chefProfileEdit.picture')}
                    </h2>
                    <ProfilePictureEditor
                        profilePictureUrl={user.profilePicture?.url ?? null}
                        displayName={userDisplayName(user)}
                        disabled={isSubmitting}
                        onLink={onProfilePictureLink}
                        onClear={onProfilePictureClear}
                        onBusyChange={setProfilePictureBusy}
                    />
                </section>

                <div className="grid min-w-0 content-start gap-0.5">
                    <div className="flex min-w-0 items-center justify-between gap-3">
                        <span className="text-sm font-medium">{t(locale, 'profileCook', 'public.publiclyVisible')}</span>
                        <Switch
                            checked={cook.isVisible}
                            disabled={formBusy}
                            aria-label={t(locale, 'profileCook', 'public.publiclyVisible')}
                            onCheckedChange={(checked) => setPendingVisible(checked)}
                        />
                    </div>
                    <span className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'public.requiresApproval')}</span>
                </div>
            </div>

            <section className="grid min-w-0 gap-3">
                <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
                    {t(locale, 'profileCook', 'chefProfileEdit.extraPicture')}
                </h2>
                <CookLogoEditor
                    logoUrl={cook.logo?.url ?? null}
                    disabled={isSubmitting}
                    onLink={onLogoLink}
                    onClear={onLogoClear}
                    onBusyChange={setLogoBusy}
                />
            </section>

            <form
                id="chef-profile-form"
                className="grid min-w-0 content-start gap-8"
                onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void form.handleSubmit();
                }}
            >
                <section className="grid min-w-0 gap-4">
                    <form.Field name="biography">
                        {(field) => (
                            <div className="grid min-w-0 gap-2">
                                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                                    <label htmlFor="chef-biography" className="text-sm font-medium">
                                        {t(locale, 'profileCook', 'chefProfileEdit.biography')}
                                    </label>
                                    {reviewingSuggestion || !biographyAiWriteEnabled ? null : (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={formBusy || biographySuggestFetching || summaryGenerating}
                                            onClick={() => void onBiographySuggest(field.state.value)}
                                        >
                                            {biographySuggestFetching ? (
                                                <Spinner className="size-4" />
                                            ) : (
                                                <SparklesIcon className="size-4" aria-hidden />
                                            )}
                                            {biographySuggestFetching
                                                ? t(locale, 'profileCook', 'chefProfileEdit.generating')
                                                : field.state.value.trim()
                                                  ? t(locale, 'profileCook', 'chefProfileEdit.improveWithAi')
                                                  : t(locale, 'profileCook', 'chefProfileEdit.writeWithAi')}
                                        </Button>
                                    )}
                                </div>
                                {biographySuggestion != null ? (
                                    <BiographySuggestionReview
                                        currentBiography={biographyValue}
                                        suggestedBiography={biographySuggestion}
                                        locale={locale}
                                        onAccept={onAcceptBiographySuggestion}
                                        onDiscard={() => setBiographySuggestion(null)}
                                    />
                                ) : (
                                    <>
                                        <Textarea
                                            id="chef-biography"
                                            name={field.name}
                                            rows={6}
                                            value={field.state.value}
                                            disabled={formBusy || biographySuggestFetching}
                                            onBlur={field.handleBlur}
                                            onChange={(event) => field.handleChange(event.target.value)}
                                        />
                                        <CookBiographyContactNotice
                                            text={field.state.value}
                                            warning={t(locale, 'profileCook', 'chefProfileEdit.contactWarning')}
                                            previewLabel={t(locale, 'profileCook', 'chefProfileEdit.contactPreview')}
                                        />
                                    </>
                                )}
                            </div>
                        )}
                    </form.Field>
                    <div className="grid min-w-0 gap-2">
                        <span className="text-sm font-medium">{t(locale, 'profileCook', 'chefProfileEdit.summary')}</span>
                        <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'chefProfileEdit.summaryHint')}</p>
                        {summaryGenerating ? (
                            <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3" aria-busy="true">
                                <Skeleton className="h-4 w-full" />
                                <Skeleton className="h-4 w-3/4" />
                                <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'chefProfile.summaryUpdating')}</p>
                            </div>
                        ) : (
                            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm whitespace-pre-wrap">
                                {cook.biographySummary.trim() ? cook.biographySummary : t(locale, 'profileCook', 'chefProfile.noSummary')}
                            </p>
                        )}
                    </div>
                    <div className="grid min-w-0 gap-2 sm:grid-cols-2 sm:gap-4">
                        <form.Field name="cuisineStyle">
                            {(field) => (
                                <div className="grid min-w-0 gap-2">
                                    <label htmlFor="chef-cuisine" className="text-sm font-medium">
                                        {t(locale, 'profileCook', 'chefProfileEdit.cuisine')}
                                    </label>
                                    <CatalogCombobox
                                        id="chef-cuisine"
                                        items={CUISINE_STYLE_ITEMS}
                                        value={field.state.value}
                                        onChange={(next) => field.handleChange(next)}
                                        placeholder={t(locale, 'profileCook', 'chefProfileEdit.cuisinePlaceholder')}
                                        emptyLabel={t(locale, 'profileCook', 'actions.noMatches')}
                                    />
                                </div>
                            )}
                        </form.Field>
                        <form.Field name="cookingPhilosophy">
                            {(field) => (
                                <div className="grid min-w-0 gap-2">
                                    <label htmlFor="chef-philosophy" className="text-sm font-medium">
                                        {t(locale, 'profileCook', 'chefProfileEdit.philosophy')}
                                    </label>
                                    <CatalogCombobox
                                        id="chef-philosophy"
                                        items={COOKING_PHILOSOPHY_ITEMS}
                                        value={field.state.value}
                                        onChange={(next) => field.handleChange(next)}
                                        placeholder={t(locale, 'profileCook', 'chefProfileEdit.philosophyPlaceholder')}
                                        emptyLabel={t(locale, 'profileCook', 'actions.noMatches')}
                                    />
                                </div>
                            )}
                        </form.Field>
                    </div>
                </section>

                {pathNameEnabled ? (
                    <section className="grid min-w-0 gap-4">
                        <form.Field name="pathName">
                            {(field) => (
                                <CookPathNameFields
                                    id="chef-path-name"
                                    locale={locale}
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    onBlur={field.handleBlur}
                                    disabled={formBusy}
                                    availability={
                                        pathNameChanged
                                            ? pathNameAvailability
                                            : field.state.value === cook.pathName
                                              ? 'AVAILABLE'
                                              : pathNameAvailability
                                    }
                                    checking={pathNameChanged && (pathNameChecking || pathNameValue !== debouncedPathName)}
                                />
                            )}
                        </form.Field>
                    </section>
                ) : null}

                <div className="grid min-w-0 gap-1 border-t border-border pt-8">
                    <h2 className="font-serif text-xl/tight text-foreground">{t(locale, 'profileCook', 'chefProfile.privateZoneTitle')}</h2>
                    <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'chefProfile.privateZoneHint')}</p>
                </div>

                <section className="grid min-w-0 gap-4">
                    <form.Field name="defaultOfferMessageMode">
                        {(modeField) => (
                            <form.Field name="defaultOfferMessageText">
                                {(textField) => (
                                    <CookDefaultOfferMessageFields
                                        idPrefix="chef-default-offer-message"
                                        mode={modeField.state.value}
                                        text={textField.state.value}
                                        allowTemplate={cook.defaultOfferMessage == null}
                                        disabled={formBusy}
                                        onModeChange={modeField.handleChange}
                                        onTextChange={textField.handleChange}
                                    />
                                )}
                            </form.Field>
                        )}
                    </form.Field>
                </section>

                {presenceLinksEnabled ? (
                    <section className="grid min-w-0 gap-4">
                        <div className="grid gap-1">
                            <h3 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
                                {t(locale, 'profileCook', 'chefProfile.otherProfiles')}
                            </h3>
                            <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'chefProfile.otherProfilesHint')}</p>
                        </div>
                        <form.Field name="presenceLinks">
                            {(field) => (
                                <CookPresenceLinksFields
                                    idPrefix="chef-presence"
                                    value={field.state.value}
                                    disabled={formBusy}
                                    onChange={field.handleChange}
                                />
                            )}
                        </form.Field>
                    </section>
                ) : null}
            </form>

            <AlertDialog
                open={pendingVisible != null}
                onOpenChange={(open) => {
                    if (!open && !visibilitySaving) setPendingVisible(null);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{confirmCopy?.title}</AlertDialogTitle>
                        <AlertDialogDescription>{confirmCopy?.description}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={visibilitySaving}>{t(locale, 'common', 'cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            variant={pendingVisible === false ? 'destructive' : 'default'}
                            disabled={visibilitySaving}
                            onClick={(event) => {
                                event.preventDefault();
                                void confirmVisibilityChange();
                            }}
                        >
                            {visibilitySaving
                                ? t(locale, 'profileCook', 'actions.saving')
                                : (confirmCopy?.confirm ?? t(locale, 'profileCook', 'actions.confirm'))}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </ProfilePinnedFooterLayout>
    );
}

function visibilityConfirmCopy({
    nextVisible,
    isApprovedByAdmin,
    locale,
}: {
    nextVisible: boolean;
    isApprovedByAdmin: boolean;
    locale: Locale;
}): { title: string; description: string; confirm: string } {
    if (nextVisible) {
        return {
            title: t(locale, 'profileCook', 'public.makePublicTitle'),
            description: isApprovedByAdmin
                ? t(locale, 'profileCook', 'public.makePublicBody')
                : t(locale, 'profileCook', 'public.makePublicPending'),
            confirm: t(locale, 'profileCook', 'public.makePublic'),
        };
    }

    return {
        title: t(locale, 'profileCook', 'public.hideTitle'),
        description: isApprovedByAdmin ? t(locale, 'profileCook', 'public.hideBody') : t(locale, 'profileCook', 'public.hidePending'),
        confirm: t(locale, 'profileCook', 'actions.hide'),
    };
}

function CatalogCombobox({
    id,
    items,
    value,
    onChange,
    placeholder,
    emptyLabel,
}: {
    id: string;
    items: string[];
    value: string;
    onChange: (next: string) => void;
    placeholder: string;
    emptyLabel: string;
}) {
    const [inputValue, setInputValue] = useState(value);

    useEffect(() => {
        setInputValue(value);
    }, [value]);

    return (
        <Combobox
            items={items}
            value={value.trim().length > 0 ? value : null}
            inputValue={inputValue}
            onValueChange={(next) => {
                if (next == null) {
                    onChange('');
                    setInputValue('');
                    return;
                }
                onChange(next);
                setInputValue(next);
            }}
            onInputValueChange={setInputValue}
            itemToStringLabel={(item: string) => item}
        >
            <ComboboxInput id={id} className="w-full min-w-0" placeholder={placeholder} showClear={value.trim().length > 0} />
            <ComboboxContent>
                <ComboboxEmpty>{emptyLabel}</ComboboxEmpty>
                <ComboboxList>
                    {(item: string) => (
                        <ComboboxItem key={item} value={item}>
                            {item}
                        </ComboboxItem>
                    )}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}
