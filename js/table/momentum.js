import { reducedMotion } from "./media.js";

const VELOCITY_WINDOW = 100;
const MIN_SAMPLE_SPAN = 16;
const MAX_SPEED = 3;
const DECAY_TIME = 325;
const STOP_SPEED = 0.02;

/**
 * Pans `pan` on after a drag. Feed it the drag's moves with `track`, then call `release` on letting go.
 * `onGlide` is told when the table starts gliding on (true) and when it stops (false).
 */
export function createMomentum(pan, { onGlide = () => {} } = {}) {
  let samples = [];
  let frame = null;

  function stop() {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      onGlide(false);
    }
    frame = null;
    samples = [];
  }

  function track(dx, dy) {
    samples.push({ dx, dy, time: performance.now() });
  }

  function releaseVelocity() {
    const now = performance.now();
    const recent = samples.filter((sample) => now - sample.time <= VELOCITY_WINDOW);
    if (recent.length === 0) return { x: 0, y: 0 };
    const span = Math.max(now - recent[0].time, MIN_SAMPLE_SPAN);
    const velocity = {
      x: recent.reduce((sum, sample) => sum + sample.dx, 0) / span,
      y: recent.reduce((sum, sample) => sum + sample.dy, 0) / span,
    };
    const speed = Math.hypot(velocity.x, velocity.y);
    const scale = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
    return { x: velocity.x * scale, y: velocity.y * scale };
  }

  function release() {
    const velocity = releaseVelocity();
    stop();
    if (reducedMotion.matches) return;

    let last = performance.now();
    function step(now) {
      const elapsed = now - last;
      last = now;
      pan.panBy(-velocity.x * elapsed, -velocity.y * elapsed);
      const decay = Math.exp(-elapsed / DECAY_TIME);
      velocity.x *= decay;
      velocity.y *= decay;
      frame = Math.hypot(velocity.x, velocity.y) < STOP_SPEED ? null : requestAnimationFrame(step);
      if (frame === null) onGlide(false);
    }
    frame = requestAnimationFrame(step);
    onGlide(true);
  }

  return { track, release, stop };
}
