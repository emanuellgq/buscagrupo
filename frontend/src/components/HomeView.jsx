import { useState } from 'react';
import { Search, Sparkles, Clock, Bookmark, Landmark, ArrowRight, Building2, Network } from 'lucide-react';
import { mascararDoc, formatCnpj } from '../lib/format.js';

/** Página Inicial — hub com busca em destaque, atalhos, recentes e salvos. */
export default function HomeView({ historico = [], salvos = [], onPesquisar, onNav, inputRef }) {
  const [doc, setDoc] = useState('');
  const submit = (e) => { e.preventDefault(); onPesquisar(doc); };

  return (
    <div className="home result-fade">
      <div className="home-hero">
        <div className="home-badge"><Sparkles size={13} /> Inteligência de grupos econômicos</div>
        <h1>Mapeie um grupo econômico</h1>
        <p>Informe um CNPJ e descubra a holding controladora, as empresas vinculadas, os sócios e o grupo — com pesquisa na web e análise por IA.</p>
        <form className="home-search" onSubmit={submit}>
          <Search size={20} />
          <input ref={inputRef} value={doc} onChange={(e) => setDoc(mascararDoc(e.target.value))} placeholder="Digite um CNPJ…" inputMode="numeric" autoFocus />
          <button className="btn" disabled={!doc}>Pesquisar <ArrowRight size={16} /></button>
        </form>
      </div>

      <div className="home-grid">
        {/* Recentes */}
        <div className="home-card">
          <div className="home-card-h"><Clock size={16} /> Consultas recentes</div>
          {historico.length === 0 ? (
            <div className="home-empty">Nenhuma consulta ainda.</div>
          ) : (
            <div className="home-list">
              {historico.slice(0, 5).map((h) => (
                <button key={h.documento} className="home-item" onClick={() => onPesquisar(h.documento)}>
                  <Building2 size={15} />
                  <span className="hi-nome">{h.nome}</span>
                  <span className="hi-doc">{formatCnpj(h.documento)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Salvos */}
        <div className="home-card">
          <div className="home-card-h"><Bookmark size={16} /> CNPJs salvos <span className="chip">{salvos.length}</span></div>
          {salvos.length === 0 ? (
            <div className="home-empty">Salve consultas para acessá-las rápido.</div>
          ) : (
            <div className="home-list">
              {salvos.slice(0, 5).map((s) => (
                <button key={s.documento} className="home-item" onClick={() => onPesquisar(s.documento)}>
                  <Bookmark size={15} />
                  <span className="hi-nome">{s.nome}</span>
                  <span className="hi-doc">{formatCnpj(s.documento)}</span>
                </button>
              ))}
            </div>
          )}
          <button className="home-link" onClick={() => onNav('salvos')}>Ver todos os salvos <ArrowRight size={14} /></button>
        </div>

        {/* Pesquisa Patrimonial */}
        <div className="home-card home-feature" onClick={() => onNav('patrimonial')} role="button">
          <div className="home-feature-ic"><Landmark size={22} /></div>
          <div className="home-card-h" style={{ marginTop: 8 }}>Pesquisa Patrimonial</div>
          <p className="home-feature-p">Localize bens, empresas e ativos em nome de pessoas ou empresas — útil em cobranças, inventários e investigações financeiras.</p>
          <button className="home-link">Abrir ferramenta <ArrowRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
