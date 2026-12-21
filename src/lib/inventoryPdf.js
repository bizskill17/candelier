import { downloadCanvasPdf } from './canvasPdf';
import { imageUrl } from '../api/client';
import { fmtDate, fmtQty, today } from './util';

const WIDTH = 1754, HEIGHT = 1240, MARGIN = 48;
const INK = '#17283d', BLUE = '#2951d9', BORDER = '#b9cee9';
const inventoryColumns = [
  ['Material Category', 'category_name', 150],
  ['Material', 'material_name', 225],
  ['Color', 'color', 100],
  ['Size', 'size', 130],
  ['Code', 'material_code', 120],
  ['Photo', 'photo_path', 105],
  ['Unit', 'unit', 70],
  ['Opening', 'opening', 115, true],
  ['Purchased', 'purchased', 115, true],
  ['Issued', 'issued', 105, true],
  ['Damaged', 'damaged', 105, true],
  ['In Stock', 'in_stock', 115, true],
  ['Blocked', 'booked', 110, true],
  ['Available to Block', 'available', 160, true],
];

function loadPhoto(path) {
  return new Promise(resolve => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    let done = false;
    const finish = photo => {
      if (done) return;
      done = true; clearTimeout(timer); img.onload = null; img.onerror = null;
      if (!photo) img.src = '';
      resolve(photo);
    };
    const timer = setTimeout(() => finish(null), 8000);
    img.onerror = () => finish(null);
    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
        if (!width || !height) return finish(null);
        const thumbnail = document.createElement('canvas'); thumbnail.width = 80; thumbnail.height = 80;
        const ctx = thumbnail.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 80, 80);
        const scale = Math.min(80 / width, 80 / height);
        ctx.drawImage(img, (80 - width * scale) / 2, (80 - height * scale) / 2, width * scale, height * scale);
        // Check canvas access here so a broken or restricted photo cannot prevent the PDF download.
        thumbnail.toDataURL('image/jpeg');
        finish(thumbnail);
      } catch { finish(null); }
    };
    img.src = imageUrl(path);
  });
}

async function inventoryPhotos(rows) {
  const paths = [...new Set(rows.map(row => row.photo_path).filter(Boolean))];
  const photos = new Map(); let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, paths.length) }, async () => {
    while (next < paths.length) {
      const path = paths[next++]; photos.set(path, await loadPhoto(path));
    }
  }));
  return photos;
}

function wrap(ctx, value, width) {
  const words = (String(value ?? '').trim() || '-').split(/\s+/);
  const lines = []; let line = '';
  for (const word of words) {
    if (line && ctx.measureText(line + ' ' + word).width <= width) { line += ' ' + word; continue; }
    if (line) { lines.push(line); line = ''; }
    const letters = typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)].map(s => s.segment)
      : Array.from(word);
    for (const letter of letters) {
      if (line && ctx.measureText(line + letter).width > width) { lines.push(line); line = letter; }
      else line += letter;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ['-'];
}

/** Download all matching inventory rows with photos, independent of screen pagination. */
export async function downloadInventoryPdf(rows, { filters = [], asOf = today(), title = 'Inventory' } = {}) {
  const columns = title === 'Out of Stock' ? inventoryColumns.filter(column => ['category_name','material_name','color','size','material_code','photo_path','unit','in_stock'].includes(column[1])) : inventoryColumns;
  if (!rows.length) throw new Error('No inventory rows to download.');
  const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDF download is unavailable in this browser.');
  const photos = await inventoryPhotos(rows);
  const tableWidth = WIDTH - MARGIN * 2;
  const weight = columns.reduce((total, column) => total + column[2], 0);
  const widths = columns.map(column => column[2] / weight * tableWidth);
  const edges = [MARGIN]; widths.forEach(width => edges.push(edges.at(-1) + width));
  ctx.font = '17px Arial';
  const filterLines = wrap(ctx, filters.filter(Boolean).join('  |  ') || (title === 'Out of Stock' ? 'All out-of-stock materials' : 'All in-stock materials'), tableWidth);
  ctx.font = 'bold 17px Arial';
  const headers = columns.map((column, i) => wrap(ctx, column[0], widths[i] - 16));
  const headerHeight = Math.max(...headers.map(lines => lines.length)) * 21 + 20;
  const headerTop = 132 + filterLines.length * 21;
  const bodyTop = headerTop + headerHeight;
  const bottom = HEIGHT - 72;
  if (bodyTop + 42 > bottom) throw new Error('Filter descriptions are too long to fit in the PDF.');

  const laidOut = rows.map(row => {
    const cells = columns.map(([, key, , numeric], i) => {
      if (key === 'photo_path') return { lines: [], size: 18 };
      const value = numeric ? (key === 'booked' && !Number(row[key]) ? '-' : fmtQty(row[key])) : row[key];
      const weight = ['in_stock', 'available'].includes(key) ? 'bold ' : '';
      let size = 18; ctx.font = `${weight}18px Arial`;
      if (numeric && ctx.measureText(String(value)).width > widths[i] - 16)
        size = Math.max(12, Math.floor(18 * (widths[i] - 16) / ctx.measureText(String(value)).width));
      ctx.font = `${weight}${size}px Arial`;
      return { lines: wrap(ctx, value, widths[i] - 16), size };
    });
    return { row, cells, height: Math.max(96, Math.max(1, ...cells.map(cell => cell.lines.length)) * 23 + 18) };
  });
  const batches = []; let batch = [], used = bodyTop;
  for (const row of laidOut) {
    if (row.height > bottom - bodyTop) throw new Error('A material description is too long to fit on one PDF page.');
    if (batch.length && used + row.height > bottom) { batches.push(batch); batch = []; used = bodyTop; }
    batch.push(row); used += row.height;
  }
  if (batch.length) batches.push(batch);

  const pages = []; let rowIndex = 0;
  for (const [pageIndex, pageRows] of batches.entries()) {
    const page = document.createElement('canvas'); page.width = WIDTH; page.height = HEIGHT;
    const ctx = page.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK; ctx.font = 'bold 32px Arial'; ctx.fillText(title, MARGIN, 76);
    ctx.font = '18px Arial'; ctx.fillStyle = '#526277'; ctx.fillText(`As on ${fmtDate(asOf)}`, MARGIN, 108);
    ctx.textAlign = 'right'; ctx.fillText(`${rows.length} ${title === 'Out of Stock' ? 'materials out of stock' : 'materials in stock'}`, WIDTH - MARGIN, 108); ctx.textAlign = 'left';
    ctx.font = '17px Arial'; filterLines.forEach((line, i) => ctx.fillText(line, MARGIN, 137 + i * 21));
    ctx.fillStyle = BLUE; ctx.fillRect(MARGIN, headerTop, tableWidth, headerHeight);
    ctx.font = 'bold 17px Arial'; ctx.fillStyle = '#fff';
    headers.forEach((lines, i) => {
      const numeric = columns[i][3]; ctx.textAlign = numeric ? 'right' : 'left';
      const x = numeric ? edges[i + 1] - 8 : edges[i] + 8;
      lines.forEach((line, j) => ctx.fillText(line, x, headerTop + 25 + j * 21));
    });
    ctx.strokeStyle = '#6782df'; ctx.lineWidth = 1;
    edges.forEach(x => { ctx.beginPath(); ctx.moveTo(x, headerTop); ctx.lineTo(x, bodyTop); ctx.stroke(); });
    let y = bodyTop;
    for (const { row, cells, height } of pageRows) {
      ctx.fillStyle = rowIndex++ % 2 ? '#f1f5ff' : '#fff'; ctx.fillRect(MARGIN, y, tableWidth, height);
      cells.forEach((cell, i) => {
        const key = columns[i][1], numeric = columns[i][3];
        if (key === 'photo_path') {
          const photo = photos.get(row.photo_path);
          if (photo) {
            const size = Math.min(80, widths[i] - 16, height - 16);
            ctx.drawImage(photo, edges[i] + (widths[i] - size) / 2, y + (height - size) / 2, size, size);
          } else {
            ctx.textAlign = 'center'; ctx.fillStyle = '#526277'; ctx.font = '18px Arial';
            ctx.fillText('-', edges[i] + widths[i] / 2, y + 26);
          }
          return;
        }
        ctx.textAlign = numeric ? 'right' : 'left';
        ctx.fillStyle = key === 'available' ? (Number(row.available) < 0 ? '#b91c1c' : '#166534') : INK;
        ctx.font = `${['in_stock', 'available'].includes(key) ? 'bold ' : ''}${cell.size}px Arial`;
        const x = numeric ? edges[i + 1] - 8 : edges[i] + 8;
        cell.lines.forEach((line, j) => ctx.fillText(line, x, y + 26 + j * 23));
      });
      ctx.strokeStyle = BORDER; ctx.lineWidth = 1;
      edges.forEach(x => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + height); ctx.stroke(); });
      ctx.beginPath(); ctx.moveTo(MARGIN, y + height); ctx.lineTo(WIDTH - MARGIN, y + height); ctx.stroke();
      y += height;
    }
    ctx.textAlign = 'right'; ctx.fillStyle = '#526277'; ctx.font = '17px Arial';
    ctx.fillText(`Page ${pageIndex + 1} of ${batches.length}`, WIDTH - MARGIN, HEIGHT - 34);
    pages.push(page.toDataURL('image/jpeg', 0.95).split(',')[1]);
    // Keep the page responsive while preparing a large inventory report.
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  downloadCanvasPdf(pages, WIDTH, HEIGHT, `${title.replaceAll(' ', '-')}-${asOf}.pdf`);
}
