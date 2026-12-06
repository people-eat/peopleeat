import type { OnChangeFn, SortingState } from '@tanstack/react-table';

import { t } from '../../../i18n/t';
import { useLocale } from '../../hooks/useLocale';
import { useTimeZone } from '../../hooks/useTimeZone';

import { AdminDataTable } from './AdminDataTable';
import type { AdminSessionsTableRow } from './adminSessionsColumns';
import { adminSessionsColumns } from './adminSessionsColumns';
import { adminSessionsDataTableFeatures } from './adminSessionsDataTableFeatures';

type AdminSessionsDataTableProps = {
    data: AdminSessionsTableRow[];
    sorting: SortingState;
    onSortingChange: OnChangeFn<SortingState>;
};

export function AdminSessionsDataTable({ data, sorting, onSortingChange }: AdminSessionsDataTableProps) {
    const locale = useLocale();
    const timeZone = useTimeZone();

    return (
        <AdminDataTable
            features={adminSessionsDataTableFeatures}
            columns={adminSessionsColumns(locale, timeZone)}
            data={data}
            sorting={sorting}
            onSortingChange={onSortingChange}
            showPagination={false}
            getRowTo={(row) => ({
                to: '/{-$locale}/admin/sessions/$sessionId',
                params: { sessionId: row.sessionId },
            })}
            emptyMessage={t(locale, 'admin', 'copy.noSessionsFound')}
        />
    );
}
