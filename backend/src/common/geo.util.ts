/**
 * Calculate great-circle distance between two coordinates in kilometers using Haversine formula.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Normalize a part code by stripping whitespace, hyphens, underscores, and uppercasing
 * so sloppy entries like "6205 2rs" match "SKF-6205-2RS".
 */
export function normalizePartCode(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

/**
 * Estimate local road travel minutes inside Nagpur MIDC / MIHAN clusters.
 */
export function estimateTravelMins(distanceKm: number): number {
  if (distanceKm <= 0.5) return 5;
  // Average urban/industrial corridor speed ~24 km/h + 5 min gate dispatch overhead
  return Math.max(6, Math.round((distanceKm / 24) * 60 + 5));
}
