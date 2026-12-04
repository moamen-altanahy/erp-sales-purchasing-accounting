import { ReactNode } from 'react';
import { Empty } from './ui';

export interface Column<T> {
    key: string;
    title: string;
    render?: (row: T) => ReactNode;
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
        <div className="table-wrap">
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
                               <td key={column.key}>

                                   {column.render
                                       ? column.render(row)
                                       : String((row as any)[column.key] ?? '-')}
                               </td>

                           ))}
                       </tr>
                    ))}
                </tbody>
            </table>

         </div>
    );

}
