// Reads a stock Excel sheet (.xlsx) with one material per row and a photo placed in each row.
// Accepted headings: Component/Material Name, Component/Material Code, Colour, Size, QTY / Opening Qty,
// and optionally Category and Unit. The heading row may sit below blank rows.
import { unzipSync, strFromU8 } from 'fflate';

const UNITS = ['Nos', 'Pcs', 'Set', 'Pair', 'Mtr', 'Ft', 'Kg', 'g', 'Box', 'Pkt', 'Roll', 'Coil', 'Ltr'];
const HEADINGS = {
  name: ['name', 'componentname', 'materialname', 'material', 'component'],
  material_code: ['code', 'componentcode', 'materialcode'],
  color: ['colour', 'color'],
  size: ['size'],
  opening_qty: ['qty', 'quantity', 'openingqty', 'openingstock', 'stock'],
  category: ['category', 'materialcategory'],
  unit: ['unit'],
};
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

const xml = (files, path) => (files[path] ? new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml') : null);
const all = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/[^A-Z]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// Resolve a relationship target ("../media/image1.png") against the folder of the file that names it.
function resolve(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const p of target.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
  return parts.join('/');
}
function relations(files, path) {
  const dir = path.split('/'); const file = dir.pop();
  const doc = xml(files, `${dir.join('/')}/_rels/${file}.rels`);
  const map = {};
  if (doc) for (const r of all(doc, 'Relationship')) map[r.getAttribute('Id')] = { type: r.getAttribute('Type') || '', path: resolve(path, r.getAttribute('Target') || '') };
  return map;
}

export function parseMaterialXlsx(buffer) {
  let files;
  try { files = unzipSync(new Uint8Array(buffer), { filter: (f) => /^xl\/(workbook\.xml|_rels\/|sharedStrings\.xml|worksheets\/|drawings\/|media\/)/.test(f.name) }); }
  catch { throw new Error('This file could not be opened. Save it as an Excel workbook (.xlsx) and retry.'); }
  const workbook = xml(files, 'xl/workbook.xml');
  if (!workbook) throw new Error('This is not an Excel workbook (.xlsx).');
  const bookRels = relations(files, 'xl/workbook.xml');
  const strings = [];
  const shared = xml(files, 'xl/sharedStrings.xml');
  if (shared) for (const si of all(shared, 'si')) strings.push(all(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));

  for (const sheet of all(workbook, 'sheet')) {
    const rel = bookRels[sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sheet.getAttribute('r:id')];
    const doc = rel && xml(files, rel.path);
    if (!doc) continue;
    const grid = new Map(); // sheet row number -> cell values by column
    for (const row of all(doc, 'row')) {
      const cells = [];
      for (const c of all(row, 'c')) {
        const type = c.getAttribute('t');
        const v = all(c, 'v')[0]?.textContent;
        let value = '';
        if (type === 's') value = strings[Number(v)] ?? '';
        else if (type === 'inlineStr') value = all(c, 't').map((t) => t.textContent).join('');
        else if (v !== undefined) value = type === 'str' || type === 'b' || type === 'e' ? v : Number(v);
        cells[colIndex(c.getAttribute('r') || '')] = value;
      }
      grid.set(Number(row.getAttribute('r')), cells);
    }
    // The heading row is the first one that names both a material and its code.
    let headRow = null; let cols = null;
    for (const [n, cells] of [...grid].sort((a, b) => a[0] - b[0]).slice(0, 30)) {
      const found = {};
      cells.forEach((value, i) => {
        const key = clean(value).toLowerCase().replace(/[^a-z]/g, '');
        for (const [field, names] of Object.entries(HEADINGS)) if (found[field] === undefined && names.includes(key)) found[field] = i;
      });
      if (found.name !== undefined && found.material_code !== undefined) { headRow = n; cols = found; break; }
    }
    if (!cols) continue;

    // Photos: each picture belongs to the sheet row its top-left corner sits in.
    const photos = new Map();
    const sheetRels = relations(files, rel.path);
    for (const d of Object.values(sheetRels).filter((r) => r.type.endsWith('/drawing'))) {
      const drawing = xml(files, d.path); if (!drawing) continue;
      const drawRels = relations(files, d.path);
      for (const anchor of [...all(drawing, 'twoCellAnchor'), ...all(drawing, 'oneCellAnchor')]) {
        const from = all(anchor, 'from')[0]; const blip = all(anchor, 'blip')[0];
        if (!from || !blip) continue;
        const row = Number(all(from, 'row')[0]?.textContent) + 1;
        const target = drawRels[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip.getAttribute('r:embed')];
        const ext = target?.path.split('.').pop().toLowerCase();
        if (!target || !files[target.path] || !MIME[ext] || photos.has(row)) continue;
        photos.set(row, new File([files[target.path]], `material-row-${row}.${ext}`, { type: MIME[ext] }));
      }
    }

    const rows = []; const problems = [];
    for (const [n, cells] of [...grid].sort((a, b) => a[0] - b[0])) {
      if (n <= headRow) continue;
      const get = (field) => (cols[field] === undefined ? '' : cells[cols[field]] ?? '');
      const name = clean(get('name')); const code = clean(get('material_code')).toUpperCase();
      if (!name && !code) continue;
      let unit = clean(get('unit')); let qty = get('opening_qty');
      if (typeof qty !== 'number') {
        const m = clean(qty).match(/^(\d+(?:\.\d+)?)\s*([A-Za-z.]*)$/);
        if (clean(qty) === '') qty = '';
        else if (m) { qty = Number(m[1]); if (m[2] && !unit) unit = m[2].replace(/\./g, ''); }
        else { problems.push(`Row ${n}: quantity "${clean(qty)}" is not a number.`); qty = ''; }
      }
      if (unit) {
        const known = UNITS.find((u) => u.toLowerCase() === unit.toLowerCase());
        if (known) unit = known; else problems.push(`Row ${n}: unit "${unit}" is not in the unit list (${UNITS.join(', ')}).`);
      }
      rows.push({ row: n, name, material_code: code, color: clean(get('color')), size: clean(get('size')), category: clean(get('category')), unit: unit || 'Pcs', opening_qty: qty === '' ? '' : String(qty), image: photos.get(n) || null, photo_path: '' });
    }
    if (!rows.length) continue;
    if (rows.length > 500) throw new Error(`This sheet has ${rows.length} materials. Upload up to 500 at a time.`);
    return { rows, problems, hasCategory: cols.category !== undefined };
  }
  throw new Error('No sheet with Name and Code columns was found. Keep headings such as Component Name, Component Code, Colour, Size, QTY.');
}
