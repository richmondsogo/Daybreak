/**
 * Lightweight 1D physical spring driver parameterized by Apple's damping ratio
 * and response time (WWDC Designing Fluid Interfaces). Inherits finger release
 * velocity seamlessly and supports instant interruption at any frame.
 */

export interface SpringConfig {
  /** Damping ratio (1.0 = critically damped, ~0.82-0.92 = tactile settle). */
  dampingRatio?: number;
  /** Response time in seconds (~0.24-0.36 for crisp UI gestures). */
  response?: number;
  /** Position epsilon in pixels to snap and stop. */
  restDelta?: number;
  /** Velocity epsilon in px/s to snap and stop. */
  restSpeed?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

const DEFAULT_DAMPING_RATIO = 0.88;
const DEFAULT_RESPONSE = 0.28;
const DEFAULT_REST_DELTA = 0.35;
const DEFAULT_REST_SPEED = 4;
const MAX_SUBSTEP_SEC = 1 / 120;

export function stepSpring(
  state: SpringState,
  target: number,
  dtSec: number,
  config: SpringConfig = {}
): SpringState {
  const dampingRatio = config.dampingRatio ?? DEFAULT_DAMPING_RATIO;
  const response = Math.max(0.05, config.response ?? DEFAULT_RESPONSE);
  const stiffness = Math.pow((2 * Math.PI) / response, 2);
  const damping = (4 * Math.PI * dampingRatio) / response;

  let value = state.value;
  let velocity = state.velocity;
  let remaining = Math.min(Math.max(dtSec, 0), 0.064);

  while (remaining > 0) {
    const step = Math.min(remaining, MAX_SUBSTEP_SEC);
    const force = -stiffness * (value - target);
    const dampingForce = -damping * velocity;
    const accel = force + dampingForce;
    velocity += accel * step;
    value += velocity * step;
    remaining -= step;
  }

  return { value, velocity };
}

export interface SpringAnimationHandle {
  stop: () => SpringState;
  getState: () => SpringState;
}

export function animateSpring({
  from,
  to,
  velocity = 0,
  config = {},
  onUpdate,
  onComplete,
}: {
  from: number;
  to: number;
  velocity?: number;
  config?: SpringConfig;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}): SpringAnimationHandle {
  const restDelta = config.restDelta ?? DEFAULT_REST_DELTA;
  const restSpeed = config.restSpeed ?? DEFAULT_REST_SPEED;

  let current: SpringState = { value: from, velocity };
  let frameId: number | null = null;
  let lastTime: number | null = null;
  let stopped = false;

  const isAtRest = (s: SpringState) =>
    Math.abs(s.value - to) <= restDelta && Math.abs(s.velocity) <= restSpeed;

  if (isAtRest(current)) {
    current = { value: to, velocity: 0 };
    onUpdate(to);
    onComplete?.();
    return {
      stop: () => current,
      getState: () => current,
    };
  }

  const tick = (now: number) => {
    if (stopped) return;
    if (lastTime === null) {
      lastTime = now;
      frameId = window.requestAnimationFrame(tick);
      return;
    }

    const dtSec = Math.max(0.001, (now - lastTime) / 1000);
    lastTime = now;
    current = stepSpring(current, to, dtSec, config);

    if (isAtRest(current)) {
      current = { value: to, velocity: 0 };
      frameId = null;
      stopped = true;
      onUpdate(to);
      onComplete?.();
      return;
    }

    onUpdate(current.value);
    frameId = window.requestAnimationFrame(tick);
  };

  frameId = window.requestAnimationFrame(tick);

  return {
    stop: () => {
      if (!stopped) {
        stopped = true;
        if (frameId !== null) {
          window.cancelAnimationFrame(frameId);
          frameId = null;
        }
      }
      return current;
    },
    getState: () => current,
  };
}
