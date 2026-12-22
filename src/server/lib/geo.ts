export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: '100 Feet Road, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, defaultAddress: 'Linking Road, Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, defaultAddress: 'Jubilee Hills Road No. 36, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'Anna Nagar 2nd Avenue, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'FC Road, Shivajinagar, Pune' },
};

export function normalizeCity(city?: string): string {
  if (!city) return 'Bengaluru';
  const match = Object.keys(CITY_COORDS).find(
    (c) => c.toLowerCase() === city.trim().toLowerCase(),
  );
  if (match) return match;
  if (city.toLowerCase().includes('bangalore')) return 'Bengaluru';
  if (city.toLowerCase().includes('bombay')) return 'Mumbai';
  if (city.toLowerCase().includes('new delhi')) return 'Delhi';
  return city.trim();
}

export function getCityDefaults(city?: string) {
  const normalized = normalizeCity(city);
  return CITY_COORDS[normalized] ?? CITY_COORDS.Bengaluru;
}

/** Haversine distance in kilometers between two lat/lng points. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Travel time model for Indian metro traffic:
 * 4 min base pickup/handoff + 2.5 min per km (minimum 5 min, rounded).
 */
export function estimateTravelMinutes(distanceKm: number): number {
  return Math.max(5, Math.round(4 + distanceKm * 2.5));
}

/** Total delivery ETA = prep_minutes + distance-based travel time. */
export function calculateEtaMinutes(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number,
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const distance_km = haversineKm(restLat, restLng, userLat, userLng);
  const travel_minutes = estimateTravelMinutes(distance_km);
  return {
    distance_km,
    travel_minutes,
    eta_minutes: prepMinutes + travel_minutes,
  };
}

/**
 * Returns minutes since midnight in IST (Asia/Kolkata, UTC+5:30),
 * independent of the server's local timezone.
 */
export function getMinutesSinceMidnightIST(date = new Date()): number {
  const istOffsetMs = 330 * 60 * 1000; // UTC+05:30
  const istDate = new Date(date.getTime() + istOffsetMs);
  return istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
}

/**
 * Checks whether `now` falls inside an `HH:MM-HH:MM` operating window in IST.
 * Correctly handles overnight spans such as `"18:00-02:00"` (start > end).
 */
export function isWithinOpenHoursIST(openHours: string, now = new Date()): boolean {
  const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec((openHours || '').trim());
  if (!match) return true;
  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);
  const nowMin = getMinutesSinceMidnightIST(now);

  if (startMin === endMin) return true; // 24-hour
  if (startMin < endMin) {
    return nowMin >= startMin && nowMin < endMin;
  }
  // Overnight window (e.g., 18:00-02:00): open from 18:00..23:59 OR 00:00..01:59 IST
  return nowMin >= startMin || nowMin < endMin;
}
