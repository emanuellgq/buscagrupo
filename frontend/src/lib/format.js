// Formatadores compartilhados.
export function formatCnpj(c) {
  if (!c) return '—';
  const d = String(c).replace(/\D/g, '');
  if (d.length !== 14) return c;
  return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
}

export const brl = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const brlExato = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Valor em reais abreviado (R$ 64,6 bi / R$ 12,3 mi / R$ 850 mil) para caber em cards. */
export const brlCompacto = (v) => {
  const n = Number(v || 0);
  const abs = Math.abs(n);
  const fmt = (x, casas) => x.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
  if (abs >= 1e12) return `R$ ${fmt(n / 1e12, 1)} tri`;
  if (abs >= 1e9) return `R$ ${fmt(n / 1e9, 1)} bi`;
  if (abs >= 1e6) return `R$ ${fmt(n / 1e6, 1)} mi`;
  if (abs >= 1e3) return `R$ ${fmt(n / 1e3, 0)} mil`;
  return brl(n);
};

/** Máscara progressiva de CNPJ enquanto digita (somente CNPJ). */
export function mascararDoc(v) {
  const d = String(v).replace(/\D/g, '').slice(0, 14);
  return d
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

/** Classifica a empresa por heurística simples na razão social (para filtros/ícone). */
export function tipoEmpresa(razao = '') {
  const r = razao.toUpperCase();
  if (/PARTICIPA|HOLDING|S\.?A\.?$|EMPREEND/.test(r)) return 'holding';
  if (/IMOB|INCORP|CONDOMINIO|IMOVEIS/.test(r)) return 'imobiliaria';
  if (/FUNDA[CÇ]/.test(r)) return 'fundacao';
  return 'operacional';
}
