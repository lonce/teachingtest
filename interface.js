import { controls, FMSynth } from './synth.js';

const synth = new FMSynth();
const play = document.querySelector('#play');
const stop = document.querySelector('#stop');
const status = document.querySelector('#status');
const container = document.querySelector('#controls');

for (const [title, names] of [
  ['Carrier', ['carrierAmplitude', 'carrierFrequency']],
  ['Modulator', ['modulationIndex', 'modulatorFrequency']],
]) {
  const panel = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = title;
  panel.append(legend);

  for (const name of names) {
    const config = controls[name];
    const control = document.createElement('div');
    control.className = 'control';
    const readout = document.createElement('div');
    readout.className = 'readout';
    const label = document.createElement('label');
    label.htmlFor = name;
    label.textContent = config.label;
    const value = document.createElement('output');
    value.setAttribute('for', name);
    value.setAttribute('aria-live', 'off');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.id = name;
    for (const key of ['min', 'max', 'step', 'value']) slider[key] = config[key];

    const update = () => {
      const number = slider.valueAsNumber;
      const formatted = number.toLocaleString(undefined, {
        minimumFractionDigits: config.step < 1 ? 2 : 0,
        maximumFractionDigits: 2,
      }) + config.unit;
      value.value = formatted;
      slider.setAttribute('aria-valuetext', formatted);
      synth.set(name, number);
    };
    slider.addEventListener('input', update);
    update();
    readout.append(label, value);
    control.append(readout, slider);
    panel.append(control);
  }
  container.append(panel);
}

play.addEventListener('click', async () => {
  play.disabled = true;
  status.textContent = 'Starting…';
  try {
    await synth.play();
    stop.disabled = false;
    status.textContent = 'Playing';
  } catch (error) {
    status.textContent = error.message || 'Audio could not start.';
    play.disabled = false;
  }
});

stop.addEventListener('click', () => {
  synth.stop();
  stop.disabled = true;
  play.disabled = false;
  status.textContent = 'Stopped';
});
