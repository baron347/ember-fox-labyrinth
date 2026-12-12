// Synthesized sound effects with WebAudio — no audio files, no network.
// Every effect is a short oscillator tone shaped by a gain envelope.

let sharedAudioContext = null;

export function getAudioContext() {
  if (sharedAudioContext === null) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    sharedAudioContext = new AudioCtor();
  }
  if (sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume();
  }
  return sharedAudioContext;
}

export function playTone(frequency, durationSeconds, options = {}) {
  const context = getAudioContext();
  if (!context) return;
  const {
    type = 'sine',
    volume = 0.12,
    delaySeconds = 0,
    slideToFrequency = null,
  } = options;
  const startAt = context.currentTime + delaySeconds;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  if (slideToFrequency !== null) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(30, slideToFrequency),
      startAt + durationSeconds,
    );
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSeconds);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + durationSeconds + 0.05);
}

export const soundEffects = {
  step() {
    playTone(220, 0.05, { type: 'triangle', volume: 0.03 });
  },
  bump() {
    playTone(120, 0.09, { type: 'square', volume: 0.05, slideToFrequency: 80 });
  },
  orb() {
    playTone(880, 0.16, { volume: 0.12 });
    playTone(1318, 0.22, { volume: 0.1, delaySeconds: 0.07 });
  },
  key() {
    playTone(1046, 0.14, { type: 'triangle', volume: 0.12 });
    playTone(1568, 0.2, { type: 'triangle', volume: 0.1, delaySeconds: 0.09 });
  },
  door() {
    playTone(196, 0.3, { type: 'sawtooth', volume: 0.06, slideToFrequency: 392 });
  },
  thorn() {
    playTone(660, 0.18, { type: 'sawtooth', volume: 0.08, slideToFrequency: 220 });
  },
  dash() {
    playTone(440, 0.2, { type: 'triangle', volume: 0.09, slideToFrequency: 990 });
  },
  floorClear() {
    [523, 659, 784, 1046].forEach((frequency, index) => {
      playTone(frequency, 0.24, { volume: 0.11, delaySeconds: index * 0.09 });
    });
  },
  foxfireOut() {
    playTone(392, 0.5, { type: 'triangle', volume: 0.1, slideToFrequency: 131 });
  },
  win() {
    [523, 659, 784, 1046, 1318, 1568].forEach((frequency, index) => {
      playTone(frequency, 0.34, { volume: 0.12, delaySeconds: index * 0.12 });
    });
  },
};
