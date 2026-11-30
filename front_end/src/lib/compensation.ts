// TEMPORARY cable / sensor compensation — carried over unchanged from the original site.
// Remove (or set the flag to false) once the physical cable and sensor repairs are done.
//
// Every value shown is a real API reading. While enabled:
//  1. A disconnected sensor on a cable shows the average of the nearest working sensors
//     above and below it, or the nearest working sensor's reading at either end.
//  2. A fully disconnected cable in a two-cable silo shows the readings of the working cable.
//  Only a silo whose cables are all disconnected stays gray.
export const TEMPORARY_SENSOR_COMPENSATION = true;

export const DISCONNECTED_COLORS = new Set(['#9ca3af', '#8c9494', '8c9494', '#808080', '#6b7280', 'gray', 'grey']);

// Same palette and default thresholds as the backend (status_colors / products tables)
export const API_NORMAL = '#46d446';
export const API_WARN = '#c7c150';
export const API_CRITICAL = '#d14141';
export const WARN_TEMP = 35;
export const CRITICAL_TEMP = 40;

export const colorRank = (color?: string) => {
  const c = color?.toLowerCase() ?? '';
  if (['#d14141', '#ef4444', '#dc2626', '#ff0000', '#ff4444'].includes(c)) return 3;
  if (['#c7c150', '#ff9800', '#eab308', '#f59e0b', '#facc15'].includes(c)) return 2;
  if (['#46d446', '#22c55e', '#00ff00', '#44ff44'].includes(c)) return 1;
  return 0;
};

export const isWorking = (value: number, color?: string) =>
  Number.isFinite(value) && value !== -127 && value !== 85 && value !== 0 && !DISCONNECTED_COLORS.has(color?.toLowerCase() ?? '');

// Color of an estimated reading: a copied reading keeps its source color; an averaged reading
// keeps the shared color of its neighbours, or is classified by the backend thresholds
// without going outside the range of the two neighbouring colors.
const estimatedColor = (value: number, lowerColor: string | undefined, upperColor: string | undefined) => {
  if (lowerColor === undefined || upperColor === undefined || lowerColor === upperColor) {
    return lowerColor ?? upperColor ?? API_NORMAL;
  }
  const lowerRank = colorRank(lowerColor) || 1;
  const upperRank = colorRank(upperColor) || 1;
  const rank = Math.min(
    Math.max(value >= CRITICAL_TEMP ? 3 : value >= WARN_TEMP ? 2 : 1, Math.min(lowerRank, upperRank)),
    Math.max(lowerRank, upperRank),
  );
  if (rank === lowerRank) return lowerColor;
  if (rank === upperRank) return upperColor;
  return [API_NORMAL, API_WARN, API_CRITICAL][rank - 1];
};

export interface CableReadings {
  sensors: number[];
  sensorColors: string[];
  estimated: boolean[];
}

export function compensateSensors(values: readonly number[], colors: readonly string[] = []): CableReadings {
  const sensors = [...values];
  const sensorColors = [...colors];
  const estimated = values.map(() => false);
  const valid = values.map((value, i) => isWorking(value, colors[i]));

  if (TEMPORARY_SENSOR_COMPENSATION) {
    values.forEach((_, i) => {
      if (valid[i]) return;
      let lower = i - 1;
      let upper = i + 1;
      while (lower >= 0 && !valid[lower]) lower--;
      while (upper < values.length && !valid[upper]) upper++;
      if (lower < 0 && upper === values.length) return;
      const hasLower = lower >= 0;
      const hasUpper = upper < values.length;
      const value = hasLower && hasUpper ? Math.round(((values[lower] + values[upper]) / 2) * 100) / 100 : values[hasLower ? lower : upper];
      sensors[i] = value;
      sensorColors[i] = estimatedColor(value, hasLower ? colors[lower] : undefined, hasUpper ? colors[upper] : undefined);
      estimated[i] = true;
    });
  }
  return { sensors, sensorColors, estimated };
}

// Compensates every cable of a silo, then lets each fully disconnected cable borrow the
// readings of the first working cable. Cables stay disconnected only if all are disconnected.
export function compensateCables(cables: readonly { levels: readonly number[]; colors: readonly string[] }[]): CableReadings[] {
  const compensated: CableReadings[] = cables.map(cable => compensateSensors(cable.levels, cable.colors));
  if (!TEMPORARY_SENSOR_COMPENSATION) return compensated;

  const working = compensated.find(cable => cable.sensors.some((v, i) => isWorking(v, cable.sensorColors[i])));
  if (!working) return compensated;
  return compensated.map(cable =>
    cable.sensors.some((v, i) => isWorking(v, cable.sensorColors[i]))
      ? cable
      : { sensors: [...working.sensors], sensorColors: [...working.sensorColors], estimated: working.sensors.map(() => true) },
  );
}

// The backend marks a silo gray when any cable is disconnected. While readings are compensated,
// derive the silo color from the (compensated) sensors instead, unless none of them work.
export function compensatedSiloColor(sensors: readonly number[], sensorColors: readonly string[], apiSiloColor: string) {
  if (!TEMPORARY_SENSOR_COMPENSATION || !DISCONNECTED_COLORS.has(apiSiloColor?.toLowerCase() ?? '')) return apiSiloColor;
  let worst: string | undefined;
  sensors.forEach((value, i) => {
    if (isWorking(value, sensorColors[i]) && (worst === undefined || colorRank(sensorColors[i]) > colorRank(worst))) {
      worst = sensorColors[i];
    }
  });
  return worst ?? apiSiloColor;
}
