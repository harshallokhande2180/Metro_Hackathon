export interface NodeRecord {
  id: string;
  name: string;
  type: 'factory' | 'dealer' | 'repair_shop';
  zone: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  contact_person: string;
  downtime_cost_per_hour: number;
  avg_response_mins: number;
  trust_score: number;
}

export interface SearchMatch {
  part: {
    id: string;
    node_id: string;
    part_code: string;
    name: string;
    category: string;
    brand: string;
    specs: string;
    compatible_codes: string[];
    quantity: number;
    unit_price: number;
    condition: string;
    source_type: string;
  };
  supplier: NodeRecord;
  matchType: 'EXACT_CODE' | 'COMPATIBLE_EQUIVALENT' | 'SPEC_MATCH';
  matchScore: number;
  distanceKm: number;
  estimatedPickupMins: number;
  compatibilityNote?: string;
}

export interface SosOfferRecord {
  id: string;
  sos_id: string;
  supplier_node_id: string;
  supplier_name: string;
  part_id: string | null;
  part_name: string;
  is_compatible: number;
  settlement_mode?: 'PURCHASE' | 'RETURNABLE_LOAN';
  quoted_price: number;
  distance_km: number;
  estimated_pickup_mins: number;
  note: string;
  created_at: string;
}

export interface TimelineEntry {
  status: string;
  timestamp: string;
  actor: string;
  note: string;
}

export interface SosRecord {
  id: string;
  requester_node_id: string;
  requester_name: string;
  machine_name: string;
  part_query: string;
  part_code: string;
  category: string;
  quantity_needed: number;
  urgency: string;
  hourly_loss_inr: number;
  radius_km: number;
  notes: string;
  status:
    | 'SOS_SENT'
    | 'PART_CONFIRMED_HELD'
    | 'OUT_FOR_PICKUP'
    | 'DELIVERED_LINE_RESTARTED'
    | 'CANCELLED';
  confirmed_supplier_id: string | null;
  confirmed_supplier_name: string | null;
  confirmed_part_id: string | null;
  confirmed_part_name: string | null;
  quoted_price: number | null;
  pickup_otp: string | null;
  hold_expires_at: string | null;
  pickup_mode: string | null;
  runner_name: string | null;
  estimated_pickup_mins: number | null;
  downtime_saved_mins: number | null;
  money_saved_inr: number | null;
  settlement_mode?: 'PURCHASE' | 'RETURNABLE_LOAN';
  loan_due_at?: string | null;
  loan_status?: 'NONE' | 'PENDING_REPLACEMENT' | 'RETURNED';
  timeline: TimelineEntry[];
  offers?: SosOfferRecord[];
  created_at: string;
  updated_at: string;
  targetNodes?: Array<{
    id: string;
    name: string;
    type: string;
    zone: string;
    distanceKm: number;
  }>;
}

export interface ParsedPartCandidate {
  part_code: string;
  name: string;
  category: string;
  brand: string;
  specs: string;
  compatible_codes: string[];
  quantity: number;
  unit_price: number;
  condition: string;
  confidence: number;
  raw_row: string;
}

export interface AnalyticsOverview {
  nodes: {
    total: number;
    byType: Array<{ type: string; count: number }>;
    byZone: Array<{ zone: string; count: number }>;
  };
  inventory: {
    uniqueSkus: number;
    totalUnits: number;
    messyBatchesImported: number;
    messyItemsNormalized: number;
  };
  sos: {
    total: number;
    resolved: number;
    active: number;
    totalDowntimeSavedHours: number;
    totalMoneySavedInr: number;
    avgClusterResponseMins: number;
  };
  bottleneckInsights?: {
    topCategories: Array<{
      category: string;
      sos_count: number;
      risk_exposure_inr: number;
    }>;
    lowStockAlerts: Array<{
      part_code: string;
      name: string;
      category: string;
      quantity: number;
      node_name: string;
      zone: string;
    }>;
    pendingLoans: Array<{
      id: string;
      requester_name: string;
      confirmed_supplier_name: string;
      confirmed_part_name: string;
      loan_due_at: string;
    }>;
  };
  rolloutRoadmap: Array<{
    phase: string;
    status: string;
    target: string;
    focus: string;
  }>;
}
