// =============================================================================
// Confiança de pertencimento ao grupo (item 3).
// Em vez de tratar todo vínculo como igual, classifica cada empresa por quão
// FORTE é seu vínculo com o restante do grupo — usando a recorrência de sócios.
//
// Sinal: quantos sócios DISTINTOS da empresa também aparecem em OUTRAS empresas
// do grupo (sócios recorrentes). Vínculo por 1 sócio isolado = baixa.
// =============================================================================

export const ROTULO_CONF = {
  alta: { lbl: 'Confiança alta', cor: 'alta' },
  media: { lbl: 'Confiança média', cor: 'media' },
  baixa: { lbl: 'Confiança baixa', cor: 'baixa' },
};

/**
 * @param {object[]} empresas  vw_dim_empresa
 * @param {object[]} rede      vw_rede_societaria
 * @returns {Map<string,{nivel:string, compartilhados:number, motivo:string}>}  por CNPJ
 */
export function calcularConfiancas(empresas = [], rede = []) {
  const chave = (r) => (r.socio_documento || '') + '|' + (r.socio_nome || '');

  // sócio -> conjunto de empresas em que aparece
  const socioEmpresas = new Map();
  for (const r of rede) {
    const k = chave(r);
    if (!socioEmpresas.has(k)) socioEmpresas.set(k, new Set());
    socioEmpresas.get(k).add(r.empresa_cnpj);
  }
  // sócios recorrentes (em >= 2 empresas do grupo)
  const recorrentes = new Set();
  for (const [k, set] of socioEmpresas) if (set.size >= 2) recorrentes.add(k);

  // sócios por empresa
  const sociosDaEmpresa = new Map();
  for (const r of rede) {
    if (!sociosDaEmpresa.has(r.empresa_cnpj)) sociosDaEmpresa.set(r.empresa_cnpj, new Set());
    sociosDaEmpresa.get(r.empresa_cnpj).add(chave(r));
  }

  const out = new Map();
  for (const e of empresas) {
    if (e.is_cnpj_mae) {
      out.set(e.cnpj, { nivel: 'alta', compartilhados: 99, motivo: 'Holding controladora do grupo' });
      continue;
    }
    const socios = sociosDaEmpresa.get(e.cnpj) || new Set();
    let comp = 0;
    for (const s of socios) if (recorrentes.has(s)) comp += 1;
    let nivel = 'baixa';
    if (comp >= 2) nivel = 'alta';
    else if (comp === 1) nivel = 'media';
    const motivo =
      comp >= 2 ? `${comp} sócios recorrentes em comum com o grupo`
        : comp === 1 ? 'Apenas 1 sócio em comum com o grupo'
          : 'Vínculo fraco — nenhum sócio recorrente em comum';
    out.set(e.cnpj, { nivel, compartilhados: comp, motivo });
  }
  return out;
}
