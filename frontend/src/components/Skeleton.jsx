// Skeletons de carregamento — nunca mostrar tela vazia durante a busca.

export function GroupSkeleton() {
  return (
    <div className="anim-in">
      <div className="skel-card" style={{ borderRadius: 20, padding: 26 }}>
        <div className="skel" style={{ width: 120, height: 14 }} />
        <div className="skel" style={{ width: '55%', height: 30, marginTop: 14 }} />
        <div className="skel" style={{ width: '40%', height: 16, marginTop: 14 }} />
      </div>

      <div className="kpis">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skel-card">
            <div className="skel" style={{ width: 36, height: 36, borderRadius: 10 }} />
            <div className="skel" style={{ width: '60%', height: 22, marginTop: 14 }} />
            <div className="skel" style={{ width: '45%', height: 13, marginTop: 8 }} />
          </div>
        ))}
      </div>

      <div className="grid" style={{ marginTop: 28 }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skel-card">
            <div className="skel" style={{ width: 40, height: 40, borderRadius: 11 }} />
            <div className="skel" style={{ width: '85%', height: 16, marginTop: 14 }} />
            <div className="skel" style={{ width: '50%', height: 12, marginTop: 8 }} />
            <div className="skel" style={{ width: '100%', height: 6, marginTop: 18 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
