import { brand } from '../lib/brand';

// One continuous, closed stroke per strand. Same polar curve as the native overlay.
const tau = 2 * Math.PI;
const wires = Array.from({ length: brand.ringCount }, (_, strand) => {
  const shift = tau * strand / brand.ringCount;
  return Array.from({ length: 144 }, (_, i) => {
    const a = tau * i / 144;
    const r = brand.ringRadius + brand.ringAmplitude * Math.sin(shift)
      + 2.8*Math.cos(5*a + 2*shift) + 1.3*Math.sin(3*a - 3*shift);
    return (i ? 'L' : 'M') + (r*Math.cos(a)).toFixed(2) + ' ' + (r*Math.sin(a)).toFixed(2);
  }).join('') + 'Z';
});
const states = {
  waiting: 'listening', command: 'listening', starting: 'listening', speaking: 'listening',
  processing: 'draft', thinking: 'draft', focusing: 'draft', executing: 'inspecting',
  attention: 'approval', celebrating: 'ready', error: 'stopped', off: 'idle',
};

export default function SignalSculpture({ state = 'idle', indicator = false }) {
  return <span className="locken-orb" aria-hidden="true" data-state={states[state] || state}>
    <svg viewBox="-52 -52 104 104" fill="none" stroke="currentColor" strokeWidth=".42">
      {wires.map((d, i) => <path key={i} d={d} />)}
    </svg>
    {indicator && <i />}
  </span>;
}
