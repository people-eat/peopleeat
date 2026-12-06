import { Link, useNavigate } from '@tanstack/react-router';
import type { SortingState, Updater } from '@tanstack/react-table';
import { useEffect, useState } from 'react';

import { t } from '../../../i18n/t';
import { AdminListPaginationBar } from '../../components/AdminListPaginationBar';
import { AdminPathPageChrome } from '../../components/AdminPageChrome';
import { AdminPinnedFooterLayout } from '../../components/AdminPinnedFooterLayout';
import { Checkbox } from '../../components/base/checkbox';
import { Input } from '../../components/base/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/base/select';
import { Tabs, TabsList, TabsTrigger } from '../../components/base/tabs';
import type { GqlCAdminUsersPageQuery, GqlCAdminUserType, GqlCUserStatus } from '../../graphql/generated';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useLocale } from '../../hooks/useLocale';
import type { Locale } from '../../utils/locale';

import type { AdminListPageSize } from './adminListPaginationSearch';
import {
    adminListPageCount,
    adminListPageSize,
    adminListPaginationForUrl,
    adminListSkipTake,
    parseAdminListPage,
    parseAdminListPageSize,
} from './adminListPaginationSearch';
import {
    adminListSortFromSortingState,
    adminListSortingState,
    adminListSortSearchForUrl,
    adminListSortToCriterion,
    parseAdminListSortSearch,
} from './adminListSortSearch';
import type { AdminUsersSortField } from './adminUsersColumns';
import { ADMIN_USERS_SORT_FIELDS, adminUserStatusLabel, adminUserTypeLabel } from './adminUsersColumns';
import { AdminUsersDataTable } from './AdminUsersDataTable';

export function adminUsersPageTitle(locale: Locale): string {
    return t(locale, 'admin', 'pages.users.title');
}
export function adminUsersPageDescription(locale: Locale): string {
    return t(locale, 'admin', 'pages.users.description');
}

const ADMIN_USERS_ALL_TYPES: GqlCAdminUserType[] = ['customer', 'cook', 'admin'];
const ADMIN_USERS_STATUS_OPTIONS: Array<GqlCUserStatus | undefined> = [undefined, 'ACTIVE', 'BANNED', 'ANONYMIZED'];

export type AdminUsersSearch = {
    q?: string;
    type?: GqlCAdminUserType;
    status?: GqlCUserStatus;
    unapproved?: true;
    page?: number;
    pageSize?: AdminListPageSize;
    sort?: AdminUsersSortField;
    dir?: 'asc' | 'desc';
};

function adminUsersSearchForUrl(search: AdminUsersSearch) {
    return {
        q: search.q,
        type: search.type,
        status: search.status,
        unapproved: search.type === 'cook' ? search.unapproved : undefined,
        ...adminListPaginationForUrl(search),
        ...adminListSortSearchForUrl(search),
    };
}

export function parseAdminUsersSearch(search: Record<string, unknown>): AdminUsersSearch {
    const q = typeof search.q === 'string' && search.q.trim().length > 0 ? search.q.trim() : undefined;
    const type = search.type === 'customer' || search.type === 'cook' || search.type === 'admin' ? search.type : undefined;
    const status = search.status === 'ACTIVE' || search.status === 'BANNED' || search.status === 'ANONYMIZED' ? search.status : undefined;
    const unapproved = search.unapproved === '1' || search.unapproved === true ? true : undefined;
    const page = parseAdminListPage(search);
    const pageSize = parseAdminListPageSize(search);
    const { sort, dir } = parseAdminListSortSearch(search, ADMIN_USERS_SORT_FIELDS);
    return { q, type, status, unapproved: type === 'cook' ? unapproved : undefined, page, pageSize, sort, dir };
}

export function adminUsersPageVariables(search: AdminUsersSearch) {
    return {
        criterion: {
            ...adminListSkipTake(search),
            searchText: search.q,
            types: search.type ? [search.type] : ADMIN_USERS_ALL_TYPES,
            isApprovedByAdmin: search.unapproved ? false : undefined,
            status: search.status,
            ...adminListSortToCriterion(search),
        },
    };
}

export function AdminUsersPage({ data, search }: { data: GqlCAdminUsersPageQuery; search: AdminUsersSearch }) {
    const locale = useLocale();
    const navigate = useNavigate({ from: '/{-$locale}/admin/users/list' });
    const admin = data.currentSession.user?.admin;
    const users = admin?.users ?? [];
    const total = admin?.userCounts[0] ?? 0;
    const page = search.page ?? 1;
    const pageSize = adminListPageSize(search);
    const pageCount = adminListPageCount(total, pageSize);
    const sorting = adminListSortingState(search);

    const [draftQ, setDraftQ] = useState(search.q ?? '');
    const debouncedQ = useDebouncedValue(draftQ, 300);

    useEffect(() => {
        setDraftQ(search.q ?? '');
    }, [search.q]);

    useEffect(() => {
        const nextQ = debouncedQ.trim() || undefined;
        if (nextQ === search.q) return;
        void navigate({
            search: adminUsersSearchForUrl({
                ...search,
                q: nextQ,
                page: undefined,
            }),
            replace: true,
        });
    }, [debouncedQ, navigate, search]);

    function updateSearch(next: AdminUsersSearch) {
        void navigate({
            search: adminUsersSearchForUrl(next),
        });
    }

    function onSortingChange(updater: Updater<SortingState>) {
        const nextSort = adminListSortFromSortingState(updater, sorting, ADMIN_USERS_SORT_FIELDS);
        updateSearch({ ...search, page: undefined, sort: nextSort.sort, dir: nextSort.dir });
    }

    const typeTabs: { value: GqlCAdminUserType | undefined; label: string }[] = [
        { value: undefined, label: t(locale, 'admin', 'copy.all') },
        ...ADMIN_USERS_ALL_TYPES.map((type) => ({
            value: type,
            label: adminUserTypeLabel(type, locale),
        })),
    ];

    return (
        <AdminPathPageChrome contentClassName="min-h-0 overflow-hidden gap-0">
            <AdminPinnedFooterLayout
                contentClassName="grid w-full content-start gap-6"
                footer={
                    <AdminListPaginationBar
                        page={page}
                        pageCount={pageCount}
                        pageSize={pageSize}
                        total={total}
                        onPageChange={(nextPage) => updateSearch({ ...search, page: nextPage })}
                        onPageSizeChange={(nextPageSize) =>
                            updateSearch({
                                ...search,
                                page: undefined,
                                pageSize: nextPageSize,
                            })
                        }
                    />
                }
            >
                <Tabs value={search.type ?? 'all'}>
                    <TabsList variant="line" aria-label={t(locale, 'admin', 'copy.userType')}>
                        {typeTabs.map((tab) => (
                            <TabsTrigger key={tab.value ?? 'all'} value={tab.value ?? 'all'} asChild>
                                <Link
                                    to="/{-$locale}/admin/users/list"
                                    search={adminUsersSearchForUrl({
                                        ...search,
                                        type: tab.value,
                                        unapproved: undefined,
                                        page: undefined,
                                    })}
                                    replace
                                >
                                    {tab.label}
                                </Link>
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>

                <div className="flex flex-wrap items-center gap-3">
                    <Input
                        type="search"
                        value={draftQ}
                        onChange={(event) => setDraftQ(event.target.value)}
                        placeholder={t(locale, 'admin', 'copy.searchNameOrEmail')}
                        aria-label={t(locale, 'admin', 'copy.searchUsers2')}
                        className="w-full min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-56"
                    />
                    <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto sm:flex-1">
                        <label className="flex shrink-0 items-center gap-2 text-sm">
                            <span className="text-muted-foreground">{t(locale, 'admin', 'copy.status')}</span>
                            <Select
                                value={search.status ?? '__all__'}
                                onValueChange={(value) => {
                                    updateSearch({
                                        ...search,
                                        page: undefined,
                                        status: value === 'ACTIVE' || value === 'BANNED' || value === 'ANONYMIZED' ? value : undefined,
                                    });
                                }}
                            >
                                <SelectTrigger size="sm" className="w-auto shrink-0" aria-label={t(locale, 'admin', 'copy.filterByStatus')}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ADMIN_USERS_STATUS_OPTIONS.map((status) => (
                                        <SelectItem key={status ?? 'all'} value={status ?? '__all__'}>
                                            {status == null ? t(locale, 'admin', 'copy.allStatuses') : adminUserStatusLabel(status, locale)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </label>

                        {search.type === 'cook' ? (
                            <label className="flex shrink-0 items-center gap-2 text-sm">
                                <Checkbox
                                    checked={Boolean(search.unapproved)}
                                    onCheckedChange={(checked) =>
                                        updateSearch({
                                            ...search,
                                            page: undefined,
                                            unapproved: checked === true ? true : undefined,
                                        })
                                    }
                                />
                                {t(locale, 'admin', 'copy.unapprovedOnly')}
                            </label>
                        ) : null}

                        <p className="ml-auto text-sm text-muted-foreground tabular-nums">
                            {t(locale, 'admin', 'copy.userCount', { count: total })}
                        </p>
                    </div>
                </div>

                <AdminUsersDataTable data={users} sorting={sorting} onSortingChange={onSortingChange} />
            </AdminPinnedFooterLayout>
        </AdminPathPageChrome>
    );
}
