import React, { useDeferredValue, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { downloadText } from '../export/exporters';
import type { GalaxyData, SelectionTarget } from '../types/galaxy';
import { Dialog } from './Dialog';
import { buildTable, selectRows, TABLE_TABS, toCSV } from './tables';

const PAGE = 100;

export const TablesDialog: React.FC<{
  galaxy: GalaxyData;
  onSelect: (target: SelectionTarget) => void;
  onClose: () => void;
}> = ({ galaxy, onSelect, onClose }) => {
  const [tab, setTab] = useState<string>('systems');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ by: 0, descending: false });
  const [shown, setShown] = useState(PAGE);
  const query = useDeferredValue(search);
  const table = useMemo(() => buildTable(galaxy, tab), [galaxy, tab]);
  const rows = useMemo(() => selectRows(table, query, sort.by, sort.descending), [table, query, sort]);

  return (
    <Dialog
      title={galaxy.focus ? `Tables: ${galaxy.name}` : 'Tables'}
      className="dialog-wide"
      onClose={onClose}
      tools={
        <button
          className="btn"
          disabled={!rows.length}
          onClick={() => downloadText(toCSV(table, rows), `${galaxy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${tab}.csv`, 'text/csv')}
        >
          <Download size={13} /> CSV
        </button>
      }
    >
      <div className="table-tools">
        <div className="tab-row" role="tablist">
          {TABLE_TABS.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={`btn btn-sm ${tab === id ? 'btn-active' : ''}`}
              onClick={() => {
                setTab(id);
                setSort({ by: 0, descending: false });
                setShown(PAGE);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className="input"
          type="search"
          aria-label="Search the table"
          placeholder="Search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShown(PAGE);
          }}
        />
        <span className="life-dim">
          {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'}
        </span>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {table.columns.map((c, i) => (
                <th key={c} aria-sort={sort.by === i ? (sort.descending ? 'descending' : 'ascending') : 'none'}>
                  <button
                    onClick={() =>
                      setSort((s) =>
                        s.by === i ? { by: i, descending: !s.descending } : { by: i, descending: typeof table.rows[0]?.cells[i] === 'number' }
                      )
                    }
                  >
                    {c} {sort.by === i ? (sort.descending ? '↓' : '↑') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((r) => (
              <tr key={r.key}>
                {r.cells.map((c, i) => (
                  <td key={i} className={typeof c === 'number' ? 'is-number' : table.columns[i] === 'Effect' ? 'is-long' : undefined}>
                    {i === 0 && r.target ? (
                      <button className="link-button" onClick={() => onSelect(r.target)}>
                        {c || 'Unnamed'}
                      </button>
                    ) : typeof c === 'number' ? (
                      c.toLocaleString(undefined, { useGrouping: !['Founded', 'Ended', 'Since'].includes(table.columns[i]) })
                    ) : (
                      c
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="life-dim table-empty">{search ? 'Nothing matches that search.' : 'Nothing here yet.'}</p>}
        {rows.length > shown && (
          <button className="btn table-empty" onClick={() => setShown((n) => n + PAGE * 3)}>
            Show more
          </button>
        )}
      </div>
    </Dialog>
  );
};
