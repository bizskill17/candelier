// Thin wrapper around fetch for the PHP API.
// All calls go to /api/index.php?r=<route>, which works on Hostinger without extra rewrite rules.

// The WordPress plugin sets window.CANDELIER; the live site uses the defaults.
const RUNTIME = (typeof window !== 'undefined' && window.CANDELIER) || {};
const BASE = RUNTIME.apiBase || '/api/index.php';
const FILES = RUNTIME.filesBase || '/';

export class ApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function request(method, route, { params, body } = {}) {
  const qs = new URLSearchParams({ r: route });
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  });

  let res;
  try {
    res = await fetch(`${BASE}?${qs}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your internet connection and try again.', 0);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }

  if (res.status === 401 && !route.startsWith('auth/')) {
    // Session expired: let the app show the sign-in screen.
    window.dispatchEvent(new Event('ims:signed-out'));
  }
  if (!res.ok) {
    if (method !== 'GET' && [409, 422].includes(res.status)) {
      const details = Object.entries(data?.fields || {}).filter(([, value]) => typeof value === 'string')
        .map(([field, value]) => field.replace(/_/g, ' ') + ' — ' + value);
      window.dispatchEvent(new CustomEvent('candelier:validation', {
        detail: details.length ? [data?.error, ...details].filter(Boolean) : [data?.error || 'Check the values and try again.'],
      }));
    }
    throw new ApiError(data?.error || `Server error (${res.status}).`, res.status, data?.fields || {});
  }
  // Something was saved, changed or deleted: let the left-menu counts refresh straight away.
  if (method !== 'GET' && !route.startsWith('auth/')) window.dispatchEvent(new Event('candelier:data-changed'));
  return data;
}

export const jobWorkApi = {
  list: params => request('GET', 'job-work', { params }),
  get: id => request('GET', `job-work/${id}`),
  create: body => request('POST', 'job-work', { body }),
  update: (id, body) => request('PUT', `job-work/${id}`, { body }),
  remove: id => request('DELETE', `job-work/${id}`),
  receive: (id, body) => request('POST', `job-work/${id}/returns`, { body }),
};

export const api = {
  list: (entity, params) => request('GET', `masters/${entity}`, { params }),
  get: (entity, id) => request('GET', `masters/${entity}/${id}`),
  create: (entity, body) => request('POST', `masters/${entity}`, { body }),
  update: (entity, id, body) => request('PUT', `masters/${entity}/${id}`, { body }),
  setStatus: (entity, id, isActive) => request('PATCH', `masters/${entity}/${id}/status`, { body: { is_active: isActive } }),
  remove: (entity, id) => request('DELETE', `masters/${entity}/${id}`),
  lookup: (entity) => request('GET', `lookup/${entity}`),
};


export const authApi = {
  me: () => request('GET', 'auth/me'),
  setup: (body) => request('POST', 'auth/setup', { body }),
  login: (body) => request('POST', 'auth/login', { body }),
  logout: () => request('POST', 'auth/logout'),
  changePassword: (body) => request('POST', 'auth/password', { body }),
};

export const materialsApi = {
  bulk: (rows) => request('POST', 'materials/bulk', { body: { rows } }),
  list: (params) => request('GET', 'materials', { params }),
  get: (id) => request('GET', `materials/${id}`),
  create: (body) => request('POST', 'materials', { body }),
  update: (id, body) => request('PUT', `materials/${id}`, { body }),
  setStatus: (id, isActive) => request('PATCH', `materials/${id}/status`, { body: { is_active: isActive } }),
  remove: (id) => request('DELETE', `materials/${id}`),
  catalog: () => request('GET', 'variants/catalog'),
  stats: (ids, orderItemId) => request('GET', 'variants/stats', { params: { ids: ids.join(','), order_item_id: orderItemId } }),
};

// Order item fields (your own list) and photo uploads
export const itemsApi = {
  fields: () => request('GET', 'item-fields'),
  addField: (name) => request('POST', 'item-fields', { body: { name } }),
  saveFields: (fields) => request('PUT', 'item-fields', { body: { fields } }),
  upload: async (file, kind) => {
    const fd = new FormData();
    fd.append('file', file);
    let res;
    try {
      res = await fetch(`${BASE}?r=uploads${kind ? `&kind=${kind}` : ''}`, { method: 'POST', body: fd, credentials: 'same-origin' });
    } catch {
      throw new ApiError('Could not reach the server. Check your internet connection and try again.', 0);
    }
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON */ }
    if (!res.ok) throw new ApiError(data?.error || `Server error (${res.status}).`, res.status, data?.fields || {});
    return data;
  },
};

// Address of an uploaded photo (stored as uploads/items/2026/10/xxx.jpg)
export const imageUrl = (path) => (!path ? '' : /^(data:|blob:|https?:)/.test(path) ? path : `${FILES}${path}`);

export const ordersApi = {
  pendingIssue: q => request('GET','order-items',{params:{pending_issue:1,q}}),
  list: (params) => request('GET', 'orders', { params }),
  get: (id) => request('GET', `orders/${id}`),
  create: (body) => request('POST', 'orders', { body }),
  update: (id, body) => request('PUT', `orders/${id}`, { body }),
  setStatus: (id, status) => request('PATCH', `orders/${id}/status`, { body: { status } }),
  remove: (id) => request('DELETE', `orders/${id}`),
  users: () => request('GET', 'users-list'),
  openItems: (include, finalBoq = false) => request('GET', 'order-items', { params: { include, final_boq: finalBoq ? 1 : undefined } }),
  boqMaster: (q) => request('GET', 'order-items', { params: { saved_boq: 1, q } }),
  pendingBoq: (q) => request('GET', 'order-items', { params: { pending_boq: 1, q } }),
  dispatch: (itemId, body) => request('PUT', `order-items/${itemId}/dispatch`, { body }),
  undoDispatch: (itemId) => request('DELETE', `order-items/${itemId}/dispatch`),
  saveDirectDispatch: (id, body) => request(id ? 'PUT' : 'POST', id ? `dispatches/${id}` : 'dispatches', { body }),
  deleteDirectDispatch: (id) => request('DELETE', `dispatches/${id}`),
  dispatches: (params) => request('GET', 'dispatches', { params }),
};

export const productionApi = {
  updateMany: (changes) => request('PATCH', 'production/bulk', { body: { changes } }),
  list: (params) => request('GET', 'production', { params }),
  filters: (status) => request('GET', 'production/filters', { params: { status } }),
  setStatus: (id, status) => request('PATCH', `order-items/${id}/production-status`, { body: { status } }),
};

export const boqApi = {
  get: (itemId) => request('GET', `boq/${itemId}`),
  save: (itemId, lines, status) => request('PUT', `boq/${itemId}`, { body: { lines, status } }),
  sources: (exclude) => request('GET', 'boq/sources', { params: { exclude } }),
  book: (itemId, variantId, quantity) => request('POST', `boq/${itemId}/book`, { body: { variant_id: variantId, quantity } }),
  release: (itemId, variantId, quantity) => request('POST', `boq/${itemId}/release`, { body: { variant_id: variantId, quantity } }),
};

// Material In, Material Issue, Damage
export const docsApi = {
  issueFilters: () => request('GET', 'docs/material-issue/filters'),
  list: (type, params) => request('GET', `docs/${type}`, { params }),
  get: (type, id) => request('GET', `docs/${type}/${id}`),
  create: (type, body) => request('POST', `docs/${type}`, { body }),
  update: (type, id, body) => request('PUT', `docs/${type}/${id}`, { body }),
  remove: (type, id) => request('DELETE', `docs/${type}/${id}`),
  issuePrefill: (orderItemId, exceptId) => request('GET', 'docs/issue-prefill', { params: { order_item_id: orderItemId, except_id: exceptId } }),
  opening: () => request('GET', 'opening-stock'),
  saveOpening: (lines, openingId) => request('PUT', 'opening-stock', { body: { lines, opening_id: openingId } }),
  addOpening: (lines) => request('POST', 'opening-stock', { body: { lines } }),
};

export const inventoryApi = {
  list: (params) => request('GET', 'inventory', { params }),
  detail: (variantId) => request('GET', `inventory/${variantId}`),
  setReorder: (variantId, level) => request('PATCH', `inventory/${variantId}`, { body: { reorder_level: level } }),
  adjust: (variantId, body) => request('POST', `inventory/${variantId}/adjust`, { body }),
  lowStock: (params) => request('GET', 'low-stock', { params }),
  dashboard: () => request('GET', 'dashboard'),
};

// CRM: leads and follow-ups
export const crmApi = {
  list: (params) => request('GET', 'leads', { params }),
  get: (id) => request('GET', `leads/${id}`),
  create: (body) => request('POST', 'leads', { body }),
  update: (id, body) => request('PUT', `leads/${id}`, { body }),
  remove: (id) => request('DELETE', `leads/${id}`),
  followUp: (id, body) => request('POST', `leads/${id}/followups`, { body }),
  customer: (id) => request('POST', `leads/${id}/customer`),
  due: (params) => request('GET', 'follow-ups', { params }),
  logs: (params) => request('GET', 'followup-logs', { params }),
};

export const contactsApi = {
  list: (params) => request('GET', 'contacts', { params }),
  get: (id) => request('GET', `contacts/${id}`),
  remove: (id) => request('DELETE', `contacts/${id}`),
  save: (id, body) => request(id ? 'PUT' : 'POST', id ? `contacts/${id}` : 'contacts', { body }),
  bulk: (rows) => request('POST', 'contacts/bulk', { body: { rows } }),
};
export const historyApi = {
  save: (body) => request('POST', 'crm-followups', { body }),
  list: (params) => request('GET', 'crm-followups', { params }),
};

export const whatsappApi = { get:(route,params)=>request('GET','whatsapp/'+route,{params}), post:(route,body)=>request('POST','whatsapp/'+route,{body}), settings:(body)=>request('PUT','whatsapp/settings',{body}) };

export const enquiriesApi = {create:body=>request('POST','enquiries',{body}),filters:()=>request('GET','enquiries/filters'),list:p=>request('GET','enquiries',{params:p}),get:id=>request('GET',`enquiries/${id}`),followup:(id,body)=>request('POST',`enquiries/${id}/followups`,{body}),settings:()=>request('GET','enquiries/settings'),saveSettings:body=>request('PUT','enquiries/settings',{body}),script:()=>request('POST','enquiries/connection-script',{body:{}}),requestSync:()=>request('POST','enquiries/request-sync',{body:{}}),history:p=>request('GET','enquiries/sync-history',{params:p})};

export const samplesApi={out:body=>request('POST','samples/out',{body}),orders:p=>request('GET','samples/orders',{params:p}),list:p=>request('GET','samples',{params:p}),history:p=>request('GET','samples/history',{params:p}),issue:body=>request('POST','samples/issue',{body}),review:(id,body)=>request('POST',`samples/${id}/review`,{body})};
export const drawingApi={save:(id,body)=>request('PUT',`order-items/${id}/drawing`,{body}),pending:q=>request('GET','order-items',{params:{pending_drawing:1,q}})};
export const materialPhotoApi=(id,photo_path)=>request('PATCH',`materials/${id}/photo`,{body:{photo_path}});

export const settingsApi = {
  branding: () => request('GET', 'branding'),
  get: () => request('GET', 'settings'),
  save: (body) => request('PUT', 'settings', { body }),
};

export const tasksApi = {
  list: params => request('GET', 'tasks', { params }),
  log: () => request('GET', 'tasks/log'),
  create: body => request('POST', 'tasks', { body }),
  update: (id, body) => request('PUT', `tasks/${id}`, { body }),
  complete: id => request('POST', `tasks/${id}/complete`, { body: {} }),
  progress: (id, body) => request('POST', `tasks/${id}/update`, { body }),
  history: id => request('GET', `tasks/${id}/history`),
  remove: id => request('DELETE', `tasks/${id}`),
};

export const clientRequestsApi={
 list:params=>request('GET','client-requests',{params}),
 get:id=>request('GET',`client-requests/${id}`),
 action:(id,body)=>request('POST',`client-requests/${id}/actions`,{body})
};
