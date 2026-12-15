/**
 * Signal am Ende der Pause: Vibration (Android) und kurzer Ton.
 * Bei gesperrtem Handy ist das in Web-Apps nicht zuverlässig – wir versprechen es nicht.
 */

let ctx: AudioContext | null = null;

/** Muss bei einem Tippen aufgerufen werden, sonst blockiert der Browser den Ton. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function restDoneSignal() {
  try {
    navigator.vibrate?.([180, 90, 180]);
  } catch {
    // ignorieren
  }
  if (!ctx || ctx.state !== 'running' || document.visibilityState !== 'visible') return;
  const t = ctx.currentTime;
  for (const [offset, freq] of [
    [0, 880],
    [0.18, 1175],
  ] as const) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t + offset);
    gain.gain.exponentialRampToValueAtTime(0.25, t + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + offset);
    osc.stop(t + offset + 0.18);
  }
}
