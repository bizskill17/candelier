// CSV import accepts quoted commas, line breaks, escaped quotes and UTF-8 BOM.
export function readCsvRows(text) {
  const rows = []; let row = [], cell = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === '"' && cell === '' && !closed) quoted = true;
    else if (c === ',') { row.push(cell.trim()); cell = ''; closed = false; }
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; closed = false;
    } else {
      if (c === '"' || (closed && c.trim())) throw new Error('Invalid CSV quoting. Save the template as CSV and retry.');
      if (!closed) cell += c;
    }
  }
  if (quoted) throw new Error('The CSV has an unclosed quotation mark.');
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function parseMaterialCsv(text) {
  const rows = readCsvRows(text);
  const header = rows.shift();
  const key = header ? header.map((x) => x.toLowerCase()).join('|') : '';
  // The current template has Size and Opening Qty; the earlier 6-column template still works.
  const full = key === 'name|code|colour|size|category|photo|unit|opening qty';
  if (!full && key !== 'name|code|colour|category|photo|unit') throw new Error('Use the template columns: Name, Code, Colour, Size, Category, Photo, Unit, Opening Qty.');
  if (!rows.length || rows.length > 500) throw new Error('Upload between 1 and 500 material rows.');
  const count = full ? 8 : 6;
  return rows.map((r, i) => {
    if (r.length !== count) throw new Error(`Row ${i + 2}: expected ${count} columns.`);
    return full
      ? { name: r[0], material_code: r[1], color: r[2], size: r[3], category: r[4], photo_path: r[5], unit: r[6], opening_qty: r[7] }
      : { name: r[0], material_code: r[1], color: r[2], category: r[3], photo_path: r[4], unit: r[5] };
  });
}
