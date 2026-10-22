import { useState } from 'react';
import { Icon } from './Icon.jsx';
import { DotText, Skeleton, cn } from './kit.jsx';

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };

/** So sánh để sắp xếp: chuỗi theo thứ tự tiếng Việt, còn lại so sánh trực tiếp (số, ngày dạng ISO). */
function compareValues(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'vi');
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Bảng dữ liệu mật độ cao: đầu bảng 34px dính trên, dòng 38px, chữ 13.5px.
 * columns: [{ key, label, render?, sortable?, sortVal?, align?, width?, nowrap?, wrap?, className? }]
 * selected: khóa dòng đang chọn (tô nền + vạch trái). bare: không viền ngoài (đặt trong Panel).
 * fill: chiếm hết chiều cao khối cha và tự cuộn.
 */
export function DataTable({ columns, rows, rowKey = (r) => r.id, loading, empty, onRowClick, rowLabel, maxHeight, selected, rowClassName, bare, fill, minWidth = 640 }) {
  const [sort, setSort] = useState(null);
  const sortCol = sort && columns.find((c) => c.key === sort.key);
  let data = rows || [];
  if (sortCol) {
    const val = (r) => (sortCol.sortVal ? sortCol.sortVal(r) : r[sortCol.key]) ?? '';
    data = [...data].sort((a, b) => {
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
    <div className={cn('bg-white', !bare && 'overflow-hidden rounded-md border border-line', fill && 'flex min-h-0 flex-1 flex-col')}>
      <div className={cn('scroll-thin overflow-auto', fill && 'min-h-0 flex-1')} style={{ maxHeight }}>
        <table className="w-full border-collapse" style={{ minWidth }}>
          <thead>
            <tr>
              {columns.map((c) => {
                const on = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" style={{ width: c.width }}
                    aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('sticky top-0 z-[1] h-[34px] whitespace-nowrap border-b border-line bg-[#f4f7fa] px-3 text-xs font-semibold text-ink-2', align(c))}>
                    {c.sortable ? (
                      <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 font-semibold hover:text-ink">
                        {c.label}
                        <Icon name={on && sort.dir === 'desc' ? 'arrowDown' : 'arrowUp'} size={11} className={on ? 'text-primary' : 'opacity-35'} />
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
                  {columns.map((c, j) => <td key={j} className="h-[38px] px-3"><Skeleton w={j === 0 ? '60%' : '75%'} h={12} /></td>)}
                </tr>
              ))
              : data.length === 0
                ? <tr><td colSpan={columns.length}>{empty}</td></tr>
                : data.map((r) => {
                  const k = rowKey(r);
                  const sel = selected != null && selected === k;
                  return (
                    <tr key={k}
                      onClick={onRowClick ? () => onRowClick(r) : undefined}
                      onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(r); } : undefined}
                      tabIndex={onRowClick ? 0 : undefined}
                      aria-selected={selected != null ? sel : undefined}
                      aria-label={onRowClick && rowLabel ? rowLabel(r) : undefined}
                      className={cn('border-b border-line last:border-b-0',
                        sel ? 'bg-primary-tint shadow-[inset_3px_0_0_var(--color-primary)]' : 'hover:bg-[#f7f9fb]',
                        onRowClick && 'cursor-pointer focus-visible:bg-primary-tint focus-visible:outline-none',
                        rowClassName?.(r))}>
                      {columns.map((c) => (
                        <td key={c.key} className={cn('h-[38px] px-3 py-1.5 align-middle text-[13.5px]', align(c), !c.wrap && 'whitespace-nowrap', c.className)}>
                          {c.render ? c.render(r) : r[c.key]}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ActiveCell({ active, on = 'Hoạt động', off = 'Đã khóa' }) {
  return active ? <DotText tone="green">{on}</DotText> : <DotText tone="red">{off}</DotText>;
}
