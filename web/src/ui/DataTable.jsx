import { useState } from 'react';
import { Icon } from './Icon.jsx';
import { Badge, Skeleton, cn } from './kit.jsx';

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };

/** So sánh để sắp xếp: chuỗi theo thứ tự tiếng Việt, còn lại so sánh trực tiếp (số, ngày dạng ISO). */
function compareValues(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'vi');
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Bảng dữ liệu có sắp xếp, trạng thái tải và rỗng.
 * columns: [{ key, label, render?, sortable?, sortVal?, align?, width?, nowrap?, className? }]
 */
export function DataTable({ columns, rows, rowKey = (r) => r.id, loading, empty, onRowClick, rowLabel, maxHeight }) {
  const [sort, setSort] = useState(null);
  const sortCol = sort && columns.find((c) => c.key === sort.key);
  let data = rows;
  if (sortCol) {
    const val = (r) => (sortCol.sortVal ? sortCol.sortVal(r) : r[sortCol.key]) ?? '';
    data = [...rows].sort((a, b) => {
      const cmp = compareValues(val(a), val(b));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }
  // Bấm lần lượt: tăng dần → giảm dần → bỏ sắp xếp
  const toggleSort = (key) => setSort((s) => {
    if (s?.key !== key) return { key, dir: 'asc' };
    return s.dir === 'asc' ? { key, dir: 'desc' } : null;
  });
  const align = (c) => ALIGN[c.align] || ALIGN.left;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
      <div className="scroll-thin overflow-auto" style={{ maxHeight }}>
        <table className="w-full min-w-[680px] border-collapse">
          <thead>
            <tr>
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" style={{ width: c.width }}
                    aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('sticky top-0 z-[1] h-10 whitespace-nowrap border-b border-line bg-canvas px-4 text-xs font-semibold text-ink-2', align(c))}>
                    {c.sortable ? (
                      <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 font-semibold hover:text-ink">
                        {c.label}
                        <Icon name={on && sort.dir === 'desc' ? 'arrowDown' : 'arrowUp'} size={12} className={on ? 'text-primary' : 'opacity-40'} />
                      </button>
                    ) : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-line">
                  {columns.map((c, j) => <td key={j} className="px-4 py-4"><Skeleton w={j === 0 ? '60%' : '75%'} h={14} /></td>)}
                </tr>
              ))
              : data.length === 0
                ? <tr><td colSpan={columns.length}>{empty}</td></tr>
                : data.map((r) => (
                  <tr key={rowKey(r)}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    aria-label={onRowClick && rowLabel ? rowLabel(r) : undefined}
                    className={cn('border-b border-line transition-colors last:border-b-0 hover:bg-canvas',
                      onRowClick && 'cursor-pointer focus-visible:bg-primary-tint focus-visible:outline-none')}>
                    {columns.map((c) => (
                      <td key={c.key} className={cn('h-12 px-4 py-2 align-middle text-sm', align(c), c.nowrap && 'whitespace-nowrap', c.className)}>
                        {c.render ? c.render(r) : r[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ActiveCell({ active, on = 'Hoạt động', off = 'Đã khóa' }) {
  return active ? <Badge variant="green" dot>{on}</Badge> : <Badge variant="red" dot>{off}</Badge>;
}
