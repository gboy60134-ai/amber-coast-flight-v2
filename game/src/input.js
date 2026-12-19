// Input: keyboard, mouse-drag steering and touch pads, all funnelled into
// one `controls` object the flight model reads each frame.

export const controls = {
  pitch: 0, roll: 0, throttleUp: false, throttleDown: false,
  boost: false, anyKey: false,
};

const held = new Set();
let drag = null;

export function bindInput(canvas, hooks) {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    held.add(k);
    controls.anyKey = true;
    if (k === 'p' || k === 'escape') hooks.onPause();
    if (k === 'r') hooks.onRestart();
    if (k === 'c') hooks.onCamera();
    if (k === 'm') hooks.onMute();
    if (k === 'enter') hooks.onConfirm();
  });
  window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { held.clear(); drag = null; });

  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.dx = (e.clientX - drag.x) / 160;
    drag.dy = (e.clientY - drag.y) / 160;
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  for (const btn of document.querySelectorAll('#touch button')) {
    const name = btn.dataset.key;
    const on = (e) => { e.preventDefault(); held.add('touch:' + name); };
    const off = (e) => { e.preventDefault(); held.delete('touch:' + name); };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointerleave', off);
    btn.addEventListener('pointercancel', off);
  }
}

// Smooth the raw keys into analogue pitch/roll so taps feel like a stick.
export function pollControls(dt) {
  const wantRoll = axis('arrowright', 'arrowleft') + axis('d', 'a') +
    axis('touch:right', 'touch:left') + (drag?.dx || 0);
  const wantPitch = axis('arrowup', 'arrowdown') + axis('touch:up', 'touch:down') -
    (drag?.dy || 0);
  const rate = Math.min(1, dt * 7);
  controls.roll += (clampUnit(wantRoll) - controls.roll) * rate;
  controls.pitch += (clampUnit(wantPitch) - controls.pitch) * rate;
  controls.throttleUp = held.has('w') || held.has('+') || held.has('=');
  controls.throttleDown = held.has('s') || held.has('-') || held.has('_');
  controls.boost = held.has(' ') || held.has('shift') || held.has('touch:boost');
  return controls;
}

function axis(pos, neg) { return (held.has(pos) ? 1 : 0) - (held.has(neg) ? 1 : 0); }
function clampUnit(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
