export default function SignalSculpture() {
  return <div className="signal-sculpture" aria-hidden="true">
    {Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--strand': i }} />)}
  </div>;
}
