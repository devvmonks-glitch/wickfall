/** Radius of the playable district, meters. The raft is at the center. */
export const WORLD_RADIUS = 70;

/** Seabed height in meters. Smooth and deterministic so client and server agree exactly. */
export function groundHeight(x: number, z: number): number {
  // Flatten around the raft so it sits level.
  const d = Math.sqrt(x * x + z * z);
  const flat = Math.min(1, Math.max(0, (d - 6) / 6));
  const h = Math.sin(x * 0.15) * 0.35 + Math.cos(z * 0.12) * 0.35 + Math.sin((x + z) * 0.31) * 0.15;
  return h * flat;
}
