import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@mtool/ui/components/table";
import { cn } from "@mtool/ui/lib/utils";
import { useLayoutEffect, useRef, useState, type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

export interface Column<T> {
  name: string;
  value?: (row: T) => string;
  /** What the column sorts by, when that is not the text it shows. */
  sortValue?: (row: T) => string;
  cell?: (row: T) => ReactNode;
  sortable?: boolean;
  width?: string;
  /** For a column without `width`: the narrowest it gets, as the table scrolls sideways instead (#406). */
  minWidth?: string;
  /** Keeps the column in view at the right edge when the table is wider than its container (#358). */
  pinned?: boolean;
}

// Cut off with "..." and shown in full on hover; a tablet can't hover, so there the text wraps instead (#232).
const textCell = "truncate [@media(hover:none)]:py-2 [@media(hover:none)]:whitespace-normal [@media(hover:none)]:[overflow-wrap:anywhere]";

// Opaque, as the other columns scroll underneath; the mix is the translucent hover colour of the row on the page background.
// Not on a phone, where the buttons would cover almost all of the other columns (#406).
const pinnedCell =
  "sm:sticky right-0 z-10 bg-background transition-colors [tr:hover>&]:bg-[color-mix(in_srgb,var(--muted)_50%,var(--background))] [tr:has([aria-expanded=true])>&]:bg-[color-mix(in_srgb,var(--muted)_50%,var(--background))]";

// Room for the sort arrow, so a column made as narrow as it goes still shows it after a sort.
const SORT_ARROW = 16;

const contentWidth = (el: Element) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().width;
};

const padding = (el: Element) => {
  const style = getComputedStyle(el);
  return parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
};

/** The narrowest a column can be: its header in full, and in a column of buttons the buttons in full. */
function minWidth(th: HTMLElement, index: number, buttons: boolean) {
  const label = th.querySelector("[data-label]")!;
  let min = contentWidth(label) + SORT_ARROW;
  if (buttons) {
    for (const row of th.closest("table")!.tBodies[0]!.rows) {
      const content = row.cells[index]?.firstElementChild;
      if (content) min = Math.max(min, contentWidth(content));
    }
  }
  return Math.ceil(min + padding(th));
}

/** Table with sortable columns, in place of react-data-table-component of the reference version. */
export function SortableTable<T>({
  columns,
  rows,
  rowKey,
  label,
  rowProps,
  empty,
  resizable,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  label: string;
  /** E.g. to make rows draggable. */
  rowProps?: (row: T) => ComponentProps<"tr">;
  /** Shown in place of the rows when there are none. */
  empty?: string;
  /** Lets the user drag the right border of a header to change the width of its column (#241). */
  resizable?: boolean;
}) {
  const [sort, setSort] = useState<{ index: number; asc: boolean } | null>(null);
  // Null until the first resize, so the columns keep their default widths until then.
  const [widths, setWidths] = useState<number[] | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  // Without it, the columns without a width get narrower than their text and overlap in a narrow window (#406).
  const tableMinWidth = columns.some((c) => c.minWidth) ? `calc(${columns.map((c) => c.width ?? c.minWidth ?? "0px").join(" + ")})` : undefined;
  const sorted = [...rows];
  const sortColumn = sort && columns[sort.index];
  if (sort && sortColumn?.value) {
    const value = sortColumn.sortValue ?? sortColumn.value;
    sorted.sort((a, b) => value(a).localeCompare(value(b), undefined, { numeric: true }) * (sort.asc ? 1 : -1));
  }

  // A column of buttons made narrow while there were no rows to measure (an empty folder, a search without
  // results) gets wide enough again for the buttons once rows are back.
  useLayoutEffect(() => {
    const headers = tableRef.current?.tHead?.rows[0]?.cells;
    if (!widths || !headers) return;
    const next = widths.map((w, i) => (columns[i]?.cell ? Math.max(w, minWidth(headers[i]!, i, true)) : w));
    if (next.some((w, i) => w !== widths[i])) setWidths(next);
  }, [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer events cover both a mouse and a finger. The listeners are on the window, so a drag that leaves the
  // handle keeps going.
  const startResize = (index: number, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const th = e.currentTarget.parentElement!;
    const start = widths ?? [...th.parentElement!.children].map((h) => h.getBoundingClientRect().width);
    const min = minWidth(th, index, !!columns[index]?.cell);
    const x = e.clientX;
    // Only the finger that grabbed the border: another finger on the screen doesn't move or end the resize.
    const id = e.pointerId;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      // A mouse button let go outside the window can come without a pointerup.
      if (ev.buttons === 0) return end(ev);
      setWidths(start.map((w, i) => (i === index ? Math.max(min, start[index]! + ev.clientX - x) : w)));
    };
    const end = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      // The click that ends a mouse drag must not sort the column.
      const swallow = (ev: MouseEvent) => ev.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <Table
      ref={tableRef}
      aria-label={label}
      className="table-fixed text-[13px] text-black/87"
      // Once resized, the table is as wide as its columns: wider scrolls, narrower leaves room on the right.
      style={widths ? { width: widths.reduce((a, b) => a + b, 0) } : tableMinWidth ? { minWidth: tableMinWidth } : undefined}
    >
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((c, index) => (
            <TableHead
              key={index}
              style={widths ? { width: widths[index] } : c.width ? { width: c.width } : undefined}
              className={cn("h-14 px-4 text-xs font-medium text-black/87", c.sortable && "cursor-pointer select-none", resizable && "relative", c.pinned && "right-0 z-10 bg-background sm:sticky")}
              aria-sort={sort?.index === index ? (sort.asc ? "ascending" : "descending") : undefined}
              onClick={c.sortable ? () => setSort({ index, asc: sort?.index === index ? !sort.asc : true }) : undefined}
            >
              <span data-label>{c.name}</span>
              {sort?.index === index && <span aria-hidden="true">{sort.asc ? " ▴" : " ▾"}</span>}
              {resizable && (
                // Wider than the line it shows, so a finger can grab it too. Hidden from screen readers, as it is
                // mouse and touch only and would otherwise end up in the name of the header.
                <div
                  aria-hidden="true"
                  data-resize
                  className="absolute inset-y-0 right-0 flex w-4 cursor-col-resize touch-none justify-end select-none after:my-4 after:w-px after:bg-black/12 hover:after:bg-black/38"
                  onPointerDown={(e) => startResize(index, e)}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody className="[&_tr:last-child]:border-b">
        {sorted.length === 0 && empty && (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={columns.length} className="h-12 px-4 py-0 text-center text-muted-foreground">
              {empty}
            </TableCell>
          </TableRow>
        )}
        {sorted.map((row) => (
          <TableRow key={rowKey(row)} {...rowProps?.(row)}>
            {columns.map((c, index) => (
              <TableCell key={index} className={cn("h-12 px-4 py-0", c.pinned && pinnedCell)}>
                {c.cell ? c.cell(row) : <div className={textCell} title={c.value?.(row)}>{c.value?.(row)}</div>}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** A date as the reference version showed it (JavaScript `toDateString`, e.g. "Tue Nov 23 2021"). */
export const dateString = (iso: string) => new Date(iso).toDateString();

/** A date as `dateString` shows it, with the time in hours and minutes, e.g. "Tue Nov 23 2021 14:05". */
export const dateTimeString = (iso: string) => {
  const date = new Date(iso);
  // Not toLocaleTimeString: some locales use a dot or other digits, next to the English date.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dateString(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
