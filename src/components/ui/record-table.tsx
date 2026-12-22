import * as React from "react";
import { cn } from "@/lib/utils";

export type Column<Row> = {
  name: string;
  cell: (row: Row) => React.ReactNode;
  /** Numbers line up at the end of the column. */
  end?: boolean;
  /** Says its name to screen readers only, for example above a button. */
  quiet?: boolean;
};

/** A table that turns into a list of cards when it has little room. The roles
    are written out because browsers forget them once the display changes. The
    first column names the row. */
function RecordTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  className,
}: {
  label: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  className?: string;
}) {
  return (
    <div className="@container">
      <table
        role="table"
        aria-label={label}
        data-slot="record-table"
        className={cn("record-table", className)}
      >
        <thead role="rowgroup">
          <tr role="row">
            {columns.map(({ name, end, quiet }) => (
              <th
                key={name}
                role="columnheader"
                scope="col"
                data-end={end || undefined}
              >
                {quiet ? <span className="sr-only">{name}</span> : name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr key={rowKey(row)} role="row">
              {columns.map(({ name, cell, end, quiet }, index) => {
                const Cell = index ? "td" : "th";
                return (
                  <Cell
                    key={name}
                    role={index ? "cell" : "rowheader"}
                    scope={index ? undefined : "row"}
                    data-label={index && !quiet ? name : undefined}
                    data-end={end || undefined}
                  >
                    <div>{cell(row)}</div>
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { RecordTable };
