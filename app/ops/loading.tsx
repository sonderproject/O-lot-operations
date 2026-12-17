// Shows the moment a page is tapped, while its data loads (Speed, 2026-12-17).
export default function Loading() {
  return (
    <div className="stack skel" aria-busy="true" aria-label="Loading">
      <div className="skel-line w40" />
      <div className="card skel-card"><div className="skel-line w60" /><div className="skel-line" /><div className="skel-line w80" /></div>
      <div className="card skel-card"><div className="skel-line w50" /><div className="skel-line" /><div className="skel-line w70" /></div>
    </div>
  );
}
