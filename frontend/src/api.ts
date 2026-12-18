const API_BASE = '';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, options);
  if (!res.ok) {
    const errText = await res.text();
    let msg = `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.message || msg;
    } catch {
      if (errText) msg = errText;
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getNodes: () => request<import('./types').NodeRecord[]>('/api/nodes'),
  createNode: (body: Record<string, unknown>) =>
    request<import('./types').NodeRecord>('/api/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  searchParts: (params: {
    q: string;
    requesterNodeId?: string;
    category?: string;
    maxRadiusKm?: number;
  }) => {
    const sp = new URLSearchParams();
    sp.set('q', params.q);
    if (params.requesterNodeId) sp.set('requesterNodeId', params.requesterNodeId);
    if (params.category) sp.set('category', params.category);
    if (params.maxRadiusKm) sp.set('maxRadiusKm', String(params.maxRadiusKm));
    return request<import('./types').SearchMatch[]>(
      `/api/parts/search?${sp.toString()}`,
    );
  },

  getNodeInventory: (nodeId: string) =>
    request<Array<Record<string, unknown>>>(`/api/parts/node/${nodeId}`),

  identifyPartPhoto: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{
      suggestedQuery: string;
      category: string;
      inspectionNote: string;
      engineUsed: string;
      confidence: number;
    }>('/api/parts/identify-photo', {
      method: 'POST',
      body: fd,
    });
  },

  listSos: () => request<import('./types').SosRecord[]>('/api/sos'),

  createSos: (body: Record<string, unknown>) =>
    request<import('./types').SosRecord>('/api/sos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  confirmSos: (id: string, body: Record<string, unknown>) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  submitSosOffer: (id: string, body: Record<string, unknown>) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/offer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  selectSosOffer: (id: string, offerId: string) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/select-offer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offerId }),
    }),

  dispatchSos: (id: string, body: Record<string, unknown>) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  completeSos: (id: string, otp: string) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ otp }),
    }),

  escalateSos: (id: string, radiusKm?: number) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/escalate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ radiusKm }),
    }),

  returnLoan: (id: string) =>
    request<import('./types').SosRecord>(`/api/sos/${id}/return-loan`, {
      method: 'POST',
    }),

  parseFile: async (file: File, nodeId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (nodeId) fd.append('nodeId', nodeId);
    return request<{
      engine_used: string;
      sourceType: 'excel' | 'ocr_photo';
      filename: string;
      ocr_text?: string;
      detected_headers?: string[];
      items: import('./types').ParsedPartCandidate[];
    }>('/api/ingestion/parse-file', {
      method: 'POST',
      body: fd,
    });
  },

  parseText: (rawText: string) =>
    request<{
      engine_used: string;
      sourceType: 'whatsapp_text';
      items: import('./types').ParsedPartCandidate[];
    }>('/api/ingestion/parse-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText }),
    }),

  commitIngestion: (body: {
    nodeId: string;
    items: import('./types').ParsedPartCandidate[];
    sourceType: 'excel' | 'ocr_photo' | 'whatsapp_text';
    filename: string;
    engineUsed: string;
  }) =>
    request<{ importedCount: number; nodeName: string }>(
      '/api/ingestion/commit',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    ),

  getIngestionLogs: () =>
    request<Array<Record<string, unknown>>>('/api/ingestion/logs'),

  getAnalytics: () =>
    request<import('./types').AnalyticsOverview>('/api/analytics/overview'),

  resetDemo: () =>
    request<import('./types').AnalyticsOverview>('/api/analytics/reset-demo', {
      method: 'POST',
    }),
};
