// Classifica cada empresa da teia quanto ao VÍNCULO com o alvo pesquisado:
//   'direto'   — contém a PESSOA PRINCIPAL do alvo (o sócio mais central da
//                empresa pesquisada). São as empresas do próprio investigado.
//   'indireto' — entrou na teia por um sócio SECUNDÁRIO (co-sócio do alvo), sem
//                a pessoa principal — ligação de 2º grau.
// A empresa pesquisada e a holding controladora são sempre 'direto'.
export function calcularVinculos(empresas = [], rede = [], origemDoc = '') {
  const origem = String(origemDoc).replace(/\D/g, '');
  const chave = (r) => `${r.socio_documento || ''}|${r.socio_nome || ''}`;
  const ehPF = (r) => (r.socio_tipo || '') !== 'PJ';

  // Sócios (pessoas) por empresa.
  const sociosPorEmpresa = new Map();
  for (const r of rede) {
    if (!ehPF(r)) continue;
    if (!sociosPorEmpresa.has(r.empresa_cnpj)) sociosPorEmpresa.set(r.empresa_cnpj, new Set());
    const k = chave(r);
    if (k !== '|') sociosPorEmpresa.get(r.empresa_cnpj).add(k);
  }

  // Núcleo = sócios PF da empresa pesquisada.
  const nucleo = [...(sociosPorEmpresa.get(origem) || new Set())];

  // Pessoa(s) PRINCIPAL(is) = as que aparecem em MAIS empresas da teia.
  const apar = (pessoa) => {
    let n = 0;
    for (const set of sociosPorEmpresa.values()) if (set.has(pessoa)) n += 1;
    return n;
  };
  let maxAp = 0;
  for (const p of nucleo) maxAp = Math.max(maxAp, apar(p));
  const principais = new Set(nucleo.filter((p) => apar(p) === maxAp && maxAp > 0));

  const m = new Map();
  for (const e of empresas) {
    if (e.cnpj === origem || e.is_cnpj_mae) { m.set(e.cnpj, 'direto'); continue; }
    // Sem núcleo identificável → não dá para distinguir: trata como direto.
    if (principais.size === 0) { m.set(e.cnpj, 'direto'); continue; }
    const socios = sociosPorEmpresa.get(e.cnpj) || new Set();
    const temPrincipal = [...principais].some((p) => socios.has(p));
    m.set(e.cnpj, temPrincipal ? 'direto' : 'indireto');
  }
  return m;
}
