// Device orientation look-around for the mobile Step inside mode. We track the
// phone's relative rotation from a calibrated neutral pose and express it as a
// bounded look offset in the same [-1, 1] range as touch dragging.

const DEG = Math.PI / 180;
const YAW_RANGE = 26 * DEG;
const PITCH_RANGE = 18 * DEG;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function quatFromOrientation(alpha, beta, gamma) {
  // DeviceOrientation intrinsic Z-X'-Y'' rotation: q = Rz(alpha) Rx(beta) Ry(gamma).
  const ca = Math.cos(alpha / 2);
  const sa = Math.sin(alpha / 2);
  const cb = Math.cos(beta / 2);
  const sb = Math.sin(beta / 2);
  const cg = Math.cos(gamma / 2);
  const sg = Math.sin(gamma / 2);
  return {
    w: ca * cb * cg - sa * sb * sg,
    x: ca * sb * cg - sa * cb * sg,
    y: ca * cb * sg + sa * sb * cg,
    z: sa * cb * cg + ca * sb * sg,
  };
}

function quatConjugate(q) {
  return { w: q.w, x: -q.x, y: -q.y, z: -q.z };
}

function quatMultiply(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

function rotateVector(q, v) {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

// Ask for motion access synchronously inside a user gesture. iOS requires the
// requestPermission() call to happen before any await; Android resolves true
// without a prompt.
export function requestMotionAccess() {
  const DeviceOrientation = typeof window !== "undefined" ? window.DeviceOrientationEvent : undefined;
  if (!DeviceOrientation) return Promise.resolve({ supported: false, granted: false });
  if (typeof DeviceOrientation.requestPermission === "function") {
    try {
      return Promise.resolve(DeviceOrientation.requestPermission())
        .then((state) => ({ supported: true, granted: state === "granted" }))
        .catch(() => ({ supported: true, granted: false }));
    } catch {
      return Promise.resolve({ supported: true, granted: false });
    }
  }
  return Promise.resolve({ supported: true, granted: true });
}

export class MotionLook {
  constructor({ onChange }) {
    this.onChange = onChange;
    this.reference = null;
    this.latest = null;
    this.handle = this.handle.bind(this);
  }

  start() {
    window.addEventListener("deviceorientation", this.handle);
  }

  stop() {
    window.removeEventListener("deviceorientation", this.handle);
  }

  recenter() {
    if (this.latest) this.reference = this.latest;
  }

  handle(event) {
    const { alpha, beta, gamma } = event;
    if (typeof alpha !== "number" || typeof beta !== "number" || typeof gamma !== "number") return;
    const current = quatFromOrientation(alpha * DEG, beta * DEG, gamma * DEG);
    this.latest = current;
    if (!this.reference) {
      this.reference = current;
      this.onChange({ x: 0, y: 0 });
      return;
    }
    // Scene-facing direction (-z) expressed in the calibrated phone frame.
    const relative = quatMultiply(quatConjugate(this.reference), current);
    const direction = rotateVector(relative, { x: 0, y: 0, z: -1 });
    const yaw = Math.atan2(direction.x, -direction.z);
    const pitch = Math.asin(clamp(direction.y, -1, 1));
    this.onChange({
      x: clamp(yaw / YAW_RANGE, -1, 1),
      y: clamp(-pitch / PITCH_RANGE, -1, 1),
    });
  }
}
