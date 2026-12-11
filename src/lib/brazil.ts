/**
 * Formatos e validações brasileiros compartilhados entre módulos
 * (telefone, CPF/CNPJ, CEP, UF). Funções puras, testáveis com node --test.
 * O banco repete a validação de CPF/CNPJ em crm.is_valid_cpf_cnpj().
 */

export function onlyDigits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

// --- Telefone --------------------------------------------------------------
/** Link tel: com DDI 55, sem duplicar quando o número já vem com 55. */
export function telHref(value: string | null | undefined) {
  const d = onlyDigits(value);
  return `tel:+${d.length >= 12 && d.startsWith("55") ? d : `55${d}`}`;
}

/** Link do WhatsApp (wa.me) com DDI 55. */
export function whatsappHref(value: string | null | undefined) {
  const d = onlyDigits(value);
  return `https://wa.me/${d.length >= 12 && d.startsWith("55") ? d : `55${d}`}`;
}

export function formatPhone(value: string | null | undefined): string {
  const d = onlyDigits(value);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length >= 12 && d.startsWith("55")) return `+55 ${formatPhone(d.slice(2))}`;
  return d;
}

/** Máscara enquanto digita: (85) 99999-0000. Mais de 11 dígitos fica sem máscara (DDI). */
export function maskPhone(input: string) {
  const d = onlyDigits(input).slice(0, 13);
  if (d.length > 11) return d;
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// --- CPF / CNPJ ------------------------------------------------------------
// Desde julho de 2026 a Receita emite CNPJ alfanumérico (IN RFB 2.229/2024):
// 12 posições [0-9A-Z] + 2 dígitos verificadores numéricos. Cada posição vale
// o código ASCII menos 48 (0-9 → 0-9; A-Z → 17-42), com os pesos de sempre.

function allSame(d: string) {
  return /^(.)\1*$/.test(d);
}

/** Normaliza o documento: CPF só dígitos; CNPJ dígitos e letras maiúsculas. */
export function normalizeDocument(value: string | null | undefined, type: "pf" | "pj") {
  const v = (value ?? "").toUpperCase();
  return type === "pf" ? v.replace(/\D/g, "").slice(0, 11) : v.replace(/[^0-9A-Z]/g, "").slice(0, 14);
}

export function isValidCpf(value: string | null | undefined) {
  const d = onlyDigits(value);
  if (d.length !== 11 || allSame(d)) return false;
  const n = [...d].map(Number);
  const check = (len: number) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += n[i] * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === n[9] && check(10) === n[10];
}

export function isValidCnpj(value: string | null | undefined) {
  const d = normalizeDocument(value, "pj");
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(d) || allSame(d)) return false;
  const n = [...d].map((c) => c.charCodeAt(0) - 48);
  const check = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = weights.reduce((acc, w, i) => acc + w * n[i], 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return check(12) === n[12] && check(13) === n[13];
}

export function formatDocument(value: string | null | undefined) {
  const d = (value ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (d.length === 11 && /^\d+$/.test(d)) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return d;
}

/** Máscara enquanto digita, conforme o tipo (CPF para PF, CNPJ, inclusive alfanumérico, para PJ). */
export function maskDocument(input: string, type: "pf" | "pj") {
  const d = normalizeDocument(input, type);
  if (type === "pf") {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

// --- CEP e UF ----------------------------------------------------------------
export function formatCep(value: string | null | undefined) {
  const d = onlyDigits(value);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function maskCep(input: string) {
  const d = onlyDigits(input).slice(0, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB",
  "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export function isValidUf(value: string | null | undefined) {
  return (UFS as readonly string[]).includes((value ?? "").trim().toUpperCase());
}
