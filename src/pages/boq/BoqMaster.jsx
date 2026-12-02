import { useAuth } from '../../auth/AuthContext';
import Pagination, { usePagination } from '../../components/Pagination';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, RefreshCw, ClipboardList, AlertTriangle } from 'lucide-react';
import { ordersApi } from '../../api/client';
import { tableWrap, theadCls, thCls, tdCls } from '../../components/table';
import { fmtDate, today } from '../../lib/util';
import SearchSelect from '../../components/SearchSelect';
import { Badge } from '../../lib/util';
import { ItemDetailLines } from '../../lib/items';
import { FileDown } from 'lucide-react';
import { useCatalog } from '../../lib/catalog';
import { downloadSavedBoqPdf } from './BoqPage';

// Order items whose BOQ is not made yet (open orders, not dispatched), earliest delivery first.
export default function BoqMaster({pendingIssue=false}) {
  const {canCreateStock}=useAuth();
  const navigate = useNavigate();
  const catalog = useCatalog();
  const [pdfError, setPdfError] = useState('');
  const downloadPdf = async (id) => { setPdfError(''); try { await downloadSavedBoqPdf(id, catalog); } catch (e) { setPdfError(e.message); } };
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = (rows || []).filter((it) => !status || (pendingIssue?it.issue_status:it.boq_status) === status);

  useEffect(() => { const t = setTimeout(() => setQ(search), 300); return () => clearTimeout(t); }, [search]);
  const load = useCallback(() => {
    setLoadError('');
    (pendingIssue?ordersApi.pendingIssue(q):ordersApi.boqMaster(q)).then((r) => setRows(r.data)).catch((e) => setLoadError(e.message));
  }, [q,pendingIssue]);
  useEffect(() => { load(); }, [load]);

  const pagination = usePagination(list, JSON.stringify([q, status]));
  const th = `${thCls} whitespace-nowrap !px-3 !py-2.5`;
  const td = `${tdCls} !px-3 !py-2`;
  const DASH = <span className="text-gray-300">—</span>;
  const cols = 11;
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {pdfError && <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">BOQ PDF: {pdfError}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchSelect id="boq-status" className="w-44" options={[{ value: '', label: 'All statuses' }, ...(pendingIssue?[{value:'Not Issued',label:'Not Issued'},{value:'Partially Issued',label:'Partially Issued'}]:[{ value: 'Draft', label: 'Draft' }, { value: 'Final', label: 'Final' }])]} value={status} onChange={setStatus} placeholder="All statuses" />
        <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
          <Search size={16} className="text-gray-400" />
          <input id="search-boq-master" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order no., customer, project, area, item…" className="w-full bg-transparent text-sm focus:outline-none" />
        </label>
        {rows && <span className="text-sm text-gray-500">{list.length} {list.length === 1 ? 'item' : 'items'} {pendingIssue?'pending material issue':'with saved BOQ'}</span>}
      </div>
      <div className={tableWrap}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] border-collapse text-sm">
            <thead className={theadCls}>
              <tr>
                <th className={th}>Order No.</th>
                <th className={th}>Item</th>
                <th className={th}>Order Date</th>
                <th className={th}>Customer</th>
                <th className={th}>Project</th>
                <th className={th}>Area</th>
                <th className={th}>Order Item</th>
                <th className={th}>Remarks</th>
                <th className={th}>Delivery Date</th>
                <th className={th}>{pendingIssue?'Issue Status':'BOQ Status'}</th>
                <th className={`${th} text-center`}>Action</th>
              </tr>
            </thead>
            <tbody>
              {!rows && !loadError && [1, 2, 3].map((i) => <tr key={i}><td colSpan={cols} className={tdCls}><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>)}
              {loadError && <tr><td colSpan={cols} className={`${tdCls} py-10 text-center`}><p className="text-red-600">{loadError}</p><button onClick={load} className="mt-2 inline-flex items-center gap-1 text-brand-600 hover:underline"><RefreshCw size={14} /> Try again</button></td></tr>}
              {rows && list.length === 0 && <tr><td colSpan={cols} className={`${tdCls} py-14 text-center text-gray-500`}>{q ? 'No items match.' : 'No saved BOQs yet.'}</td></tr>}
              {pagination.rows.map((it) => {
                const late = it.delivery_date && it.delivery_date < today();
                return (
                  <tr key={it.id} className="hover:bg-gray-50">
                    <td className={`${td} whitespace-nowrap font-mono text-xs font-medium`}><button onClick={() => navigate(`/orders/${it.order_id}`)} className="text-brand-600 hover:underline">{it.order_no}</button></td>
                    <td className={`${td} tabular-nums text-gray-600`}>#{it.line_no}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{fmtDate(it.order_date)}</td>
                    <td className={`${td} min-w-[9rem] font-medium text-gray-900`}>{it.customer_name}</td>
                    <td className={`${td} min-w-[8rem]`}>{it.project_name || DASH}</td>
                    <td className={`${td} min-w-[7rem]`}>{it.area || DASH}</td>
                    <td className={`${td} min-w-[320px] w-[360px] whitespace-normal break-words`}><ItemDetailLines details={it.details} empty={DASH} /></td>
                    <td className={`${td} min-w-[10rem] text-gray-700`}>{it.remarks || DASH}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{it.delivery_date ? <span className={late ? 'inline-flex items-center gap-1 font-medium text-red-600' : ''}>{late && <AlertTriangle size={12} />}{fmtDate(it.delivery_date)}</span> : DASH}</td>
                    <td className={td}><Badge color={!pendingIssue&&it.boq_status === 'Final' ? 'green' : 'amber'}>{pendingIssue?it.issue_status:it.boq_status}</Badge></td>
                    <td className={`${td} text-center`}>
                      {['Draft', 'Final'].includes(it.boq_status) && <button type="button" title="Download BOQ PDF" aria-label={`Download BOQ PDF for item ${it.line_no}`} onClick={() => downloadPdf(it.id)} className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 text-xs font-medium text-brand-600 hover:bg-blue-50"><FileDown size={14}/> PDF</button>}
                      <button onClick={() => navigate(pendingIssue&&canCreateStock?`/material-issue/new/item/${it.id}`:`/boq/${it.id}`)} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-700"><ClipboardList size={13} /> {pendingIssue&&canCreateStock?'Issue Material':'Open BOQ'}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination {...pagination} />
      </div>
    </div>
  );
}
