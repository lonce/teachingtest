export const SAMPLE_RATE = 48_000;

export const controls = {
  carrierAmplitude: { label: 'Amplitude', min: 0, max: 1, step: 0.01, value: 0.2, unit: '' },
  carrierFrequency: { label: 'Frequency', min: 20, max: 4_000, step: 1, value: 220, unit: ' Hz' },
  modulationIndex: { label: 'Index of modulation', min: 0, max: 8, step: 0.01, value: 2, unit: ' rad' },
  modulatorFrequency: { label: 'Frequency', min: 1, max: 1_000, step: 1, value: 110, unit: ' Hz' },
};

export class FMSynth {
  #context;
  #node;
  #values = Object.fromEntries(Object.entries(controls).map(([name, control]) => [name, control.value]));

  set(name, value) {
    const control = controls[name];
    const bounded = Math.min(control.max, Math.max(control.min, value));
    this.#values[name] = bounded;
    this.#setTarget(name, bounded);
  }

  #setTarget(name, value) {
    this.#node?.parameters.get(name).setTargetAtTime(value, this.#context.currentTime, 0.012);
  }

  async play() {
    this.#context ??= new AudioContext({ sampleRate: SAMPLE_RATE });
    const context = this.#context;
    if (context.sampleRate !== SAMPLE_RATE) throw new Error('48 kHz audio is unavailable.');
    await context.resume();
    if (!this.#node) {
      await context.audioWorklet.addModule(import.meta.url);
      this.#node = new AudioWorkletNode(context, 'fm-synth', {
        outputChannelCount: [1],
        parameterData: this.#values,
      });
      this.#node.connect(context.destination);
    }
    this.#setTarget('gate', 1);
  }

  stop() {
    this.#setTarget('gate', 0);
  }
}

// Eighteen orders at the highest modulator frequency plus the carrier reach
// 22 kHz. At index <= 8 the omitted sidebands are below -119 dB individually.
const ORDER = 18;
const TAU = 2 * Math.PI;

function sidebandWeights(index, weights) {
  // Bessel function J_n(index), evaluated by its power series.
  const half = index / 2;
  let leading = 1;
  for (let order = 0; order <= ORDER; order++) {
    let term = leading;
    let sum = term;
    for (let k = 1; k <= 24; k++) {
      term *= -(half * half) / (k * (k + order));
      sum += term;
    }
    weights[order] = sum;
    leading *= half / (order + 1);
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('fm-synth', class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      const descriptors = Object.entries(controls).map(([name, control]) => ({
        name,
        defaultValue: control.value,
        minValue: control.min,
        maxValue: control.max,
        automationRate: name === 'modulationIndex' ? 'k-rate' : 'a-rate',
      }));
      return [...descriptors, { name: 'gate', defaultValue: 0, minValue: 0, maxValue: 1 }];
    }

    carrierPhase = 0;
    modulatorPhase = 0;
    weights = new Float64Array(ORDER + 1);
    lastIndex = -1;

    process(_inputs, outputs, parameters) {
      const channel = outputs[0][0];
      const { carrierAmplitude, carrierFrequency, modulationIndex, modulatorFrequency, gate } = parameters;
      if (gate.length === 1 && gate[0] < 0.00001) {
        channel.fill(0);
        return true;
      }

      if (modulationIndex[0] !== this.lastIndex) {
        this.lastIndex = modulationIndex[0];
        sidebandWeights(this.lastIndex, this.weights);
      }

      let carrier = this.carrierPhase;
      let modulator = this.modulatorPhase;
      for (let i = 0; i < channel.length; i++) {
        const sinCarrier = Math.sin(carrier);
        const cosCarrier = Math.cos(carrier);
        const sinModulator = Math.sin(modulator);
        const cosModulator = Math.cos(modulator);
        let sinOrder = sinModulator;
        let cosOrder = cosModulator;
        let sample = this.weights[0] * sinCarrier;

        // Pair the +n and -n sidebands using J_-n = (-1)^n J_n.
        for (let n = 1; n <= ORDER; n++) {
          const pair = n % 2 ? cosCarrier * sinOrder : sinCarrier * cosOrder;
          sample += 2 * this.weights[n] * pair;
          const nextSin = sinOrder * cosModulator + cosOrder * sinModulator;
          cosOrder = cosOrder * cosModulator - sinOrder * sinModulator;
          sinOrder = nextSin;
        }

        channel[i] = sample * (carrierAmplitude[i] ?? carrierAmplitude[0]) * (gate[i] ?? gate[0]);
        carrier = (carrier + TAU * (carrierFrequency[i] ?? carrierFrequency[0]) / sampleRate) % TAU;
        modulator = (modulator + TAU * (modulatorFrequency[i] ?? modulatorFrequency[0]) / sampleRate) % TAU;
      }
      this.carrierPhase = carrier;
      this.modulatorPhase = modulator;
      return true;
    }
  });
}
