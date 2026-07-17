// =============================================================================
// Utilitários de documento (CPF / CNPJ)
// Normalização (só dígitos), classificação PF/PJ e validação de dígitos.
// =============================================================================

/** Remove tudo que não for dígito. Ex.: "12.345.678/0001-95" -> "12345678000195" */
export function soDigitos(doc) {
  return String(doc ?? '').replace(/\D/g, '');
}

/**
 * Classifica o documento pela quantidade de dígitos.
 * CPFs vindos do QSA da Receita costumam vir MASCARADOS (***456789**),
 * então tratamos qualquer coisa com <= 11 dígitos como PF.
 */
export function tipoPessoa(doc) {
  return soDigitos(doc).length > 11 ? 'PJ' : 'PF';
}

/** Valida os dígitos verificadores de um CNPJ (14 dígitos). */
export function isCnpjValido(doc) {
  const cnpj = soDigitos(doc);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;

  const calc = (base) => {
    let pos = base.length - 7;
    let soma = 0;
    for (let i = base.length; i >= 1; i--) {
      soma += Number(base[base.length - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const d1 = calc(cnpj.slice(0, 12));
  const d2 = calc(cnpj.slice(0, 12) + d1);
  return cnpj.endsWith(`${d1}${d2}`);
}

/** Valida os dígitos verificadores de um CPF (11 dígitos, sem máscara). */
export function isCpfValido(doc) {
  const cpf = soDigitos(doc);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (fator) => {
    let soma = 0;
    for (let i = 0; i < fator - 1; i++) soma += Number(cpf[i]) * (fator - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(10) === Number(cpf[9]) && dv(11) === Number(cpf[10]);
}

/** True se o CNPJ é matriz (estabelecimento 0001). */
export function isMatriz(cnpj) {
  const c = soDigitos(cnpj);
  return c.length === 14 && c.slice(8, 12) === '0001';
}

/** Calcula os 2 dígitos verificadores de um CNPJ a partir dos 12 primeiros dígitos. */
function dvCnpj(base12) {
  const calc = (b) => {
    let pos = b.length - 7;
    let soma = 0;
    for (let i = b.length; i >= 1; i--) {
      soma += Number(b[b.length - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = calc(base12);
  const d2 = calc(base12 + d1);
  return `${d1}${d2}`;
}

/**
 * Monta o CNPJ da MATRIZ (14 dígitos) a partir do CNPJ base (8 dígitos) que
 * vem na base da Receita: base + "0001" + dígitos verificadores calculados.
 * Ex.: "33040122" -> "33040122000160".
 */
export function cnpjMatrizDeBasico(basico) {
  const b = soDigitos(basico).padStart(8, '0').slice(0, 8) + '0001';
  return b + dvCnpj(b);
}

/** Extrai o CNPJ base (8 dígitos) de um CNPJ completo ou já-base. */
export function cnpjBasico(cnpj) {
  return soDigitos(cnpj).slice(0, 8).padStart(8, '0');
}
