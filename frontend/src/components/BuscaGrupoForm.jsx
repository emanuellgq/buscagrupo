// =============================================================================
// BuscaGrupoForm — formulário de input (CPF/CNPJ) + orquestração da busca.
// Renderiza o resultado via <GrupoEconomico/>.
// =============================================================================
import { useState } from 'react';
import { buscarGrupo } from '../api.js';
import GrupoEconomico from './GrupoEconomico.jsx';

/** Máscara visual simples para CPF/CNPJ conforme o tamanho. */
function formatarDoc(v) {
  const d = v.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export default function BuscaGrupoForm() {
  const [doc, setDoc] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);
  const [resultado, setResultado] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    setErro(null);
    setResultado(null);
    setCarregando(true);
    try {
      const dados = await buscarGrupo(doc.replace(/\D/g, ''));
      setResultado(dados);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.h1}>🔎 BuscaGrupo</h1>
        <p style={styles.sub}>Descoberta e mapeamento de grupos econômicos</p>
      </header>

      <form onSubmit={onSubmit} style={styles.form}>
        <input
          style={styles.input}
          placeholder="Informe um CNPJ ou CPF"
          value={doc}
          onChange={(e) => {
            setDoc(formatarDoc(e.target.value));
            // Ao mudar o documento, descarta o resultado anterior — evita que um
            // card antigo fique na tela parecendo pertencer ao novo CNPJ.
            if (resultado) setResultado(null);
            if (erro) setErro(null);
          }}
          inputMode="numeric"
          aria-label="CPF ou CNPJ"
        />
        <button style={styles.btn} disabled={carregando || !doc}>
          {carregando ? 'Mapeando teia…' : 'Mapear grupo'}
        </button>
      </form>

      {carregando && (
        <p style={styles.info}>
          Varredura profunda em andamento — consultando QSA e expandindo a teia
          societária respeitando os limites das APIs…
        </p>
      )}
      {erro && <p style={styles.erro}>⚠️ {erro}</p>}

      {resultado && <GrupoEconomico dados={resultado} />}
    </div>
  );
}

const styles = {
  page: { maxWidth: 960, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', color: '#1a202c' },
  header: { marginBottom: 24 },
  h1: { margin: 0, fontSize: 32 },
  sub: { margin: '4px 0 0', color: '#718096' },
  form: { display: 'flex', gap: 12 },
  input: { flex: 1, padding: '12px 16px', fontSize: 16, border: '1px solid #cbd5e0', borderRadius: 8 },
  btn: { padding: '12px 24px', fontSize: 16, fontWeight: 600, color: '#fff', background: '#3182ce', border: 'none', borderRadius: 8, cursor: 'pointer' },
  info: { marginTop: 16, color: '#3182ce' },
  erro: { marginTop: 16, color: '#e53e3e' },
};
