import { ReactNode } from 'react';
import { Empty } from './ui';

export interface Column<T> {
    key: string;
    title: string;
    render?: (row: T) => ReactNode;
}

function cellValue<T extends { id?: string }>(column: Column<T>, row: T): ReactNode {
    if (column.render) return column.render(row);
    const value = (row as any)[column.key];
    if (value === null || value === undefined || value === '') return '-';
    return String(value);
}

function isEmpty(value: ReactNode): boolean {
    if (value === null || value === undefined || value === false) return true;
    if (typeof value === 'string') return value.trim() === '' || value.trim() === '-';
    if (Array.isArray(value)) return value.length === 0;
    return false;
}

export function DataTable<T extends { id?: string }>({
    columns,
    rows,
}: {
    columns: Column<T>[];
    rows: T[];
}) {
    if (!rows?.length) return <Empty />;

    return (
        <>
            {/* Phone: one card per row, so no column is cut off at the screen edge */}
            <div className="space-y-3 md:hidden">
                {rows.map((row, index) => (
                    <div
                        key={row.id || index}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                        <div className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                            {cellValue(columns[0], row)}
                        </div>
                        <dl className="mt-2 space-y-1.5">
                            {columns
                                .slice(1)
                                .map((column) => ({ column, value: cellValue(column, row) }))
                                .filter(({ value }) => !isEmpty(value))
                                .map(({ column, value }) => (
                                    <div
                                        key={column.key}
                                        className="flex items-start justify-between gap-3 text-sm"
                                    >
                                        <dt className="shrink-0 text-slate-500">{column.title}</dt>
                                        <dd className="text-left font-medium text-slate-800">
                                            {value}
                                        </dd>
                                    </div>
                                ))}
                        </dl>
                    </div>
                ))}
            </div>

            <div className="table-wrap hidden md:block">
                <table className="table">
                    <thead>
                        <tr>
                            {columns.map((column) => (
                                <th key={column.key}>{column.title}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, index) => (
                            <tr key={row.id || index}>
                                {columns.map((column) => (
                                    <td key={column.key}>{cellValue(column, row)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}
