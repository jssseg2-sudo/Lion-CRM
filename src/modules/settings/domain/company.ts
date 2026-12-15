import type { CompanyProfile } from "../types";

/** Só os dígitos (o banco também limpa a pontuação antes de gravar). */
export const digits = (value: string) => value.replace(/\D/g, "");

export function formatCnpj(value: string) {
  // CNPJ alfanumérico (IN RFB 2.229/2024): letras também valem.
  const raw = value.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 14);
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    if (i === 2 || i === 5) out += ".";
    if (i === 8) out += "/";
    if (i === 12) out += "-";
    out += raw[i];
  }
  return out;
}

export function formatCep(value: string) {
  const d = digits(value).slice(0, 8);
  return d.replace(/^(\d{5})(\d)/, "$1-$2");
}

/** Telefone com DDD: (85) 99999-9999, fixo de 10 dígitos e, com o país, +55 (85) 99999-9999. */
export function formatPhone(value: string) {
  const d = digits(value).slice(0, 13);
  const country = d.length > 11 ? d.slice(0, d.length - 11) : "";
  const local = d.slice(-11);
  const body = local.length <= 10
    ? local.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2")
    : local.replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
  return country ? `+${country} ${body}` : body;
}

export type CompanyForm = {
  legal_name: string; cnpj: string; postal_code: string; street: string; street_number: string; complement: string;
  district: string; city: string; state: string; phone: string; email: string; website: string;
  instagram: string; facebook: string; linkedin: string; youtube: string;
};

export const EMPTY_COMPANY_FORM: CompanyForm = {
  legal_name: "", cnpj: "", postal_code: "", street: "", street_number: "", complement: "", district: "",
  city: "", state: "CE", phone: "", email: "", website: "", instagram: "", facebook: "", linkedin: "", youtube: "",
};

/** Campo com erro vindo do `hint` do banco (contrato da migration 023). */
export const PROFILE_ERROR_FIELD: Record<string, keyof CompanyForm> = {
  invalid_cnpj: "cnpj",
  invalid_email: "email",
  invalid_phone: "phone",
  invalid_postal_code: "postal_code",
  invalid_state: "state",
  invalid_website: "website",
};

export function companyForm(profile: CompanyProfile | null | undefined): CompanyForm {
  if (!profile) return EMPTY_COMPANY_FORM;
  const text = (value: string | null) => value ?? "";
  return {
    legal_name: text(profile.legal_name),
    cnpj: formatCnpj(text(profile.cnpj)),
    postal_code: formatCep(text(profile.postal_code)),
    street: text(profile.street),
    street_number: text(profile.street_number),
    complement: text(profile.complement),
    district: text(profile.district),
    city: text(profile.city),
    state: text(profile.state),
    phone: formatPhone(text(profile.phone)),
    email: text(profile.email),
    website: text(profile.website),
    instagram: text(profile.instagram),
    facebook: text(profile.facebook),
    linkedin: text(profile.linkedin),
    youtube: text(profile.youtube),
  };
}

/** O que mudou, para não gravar quando nada mudou. */
export function sameCompanyForm(a: CompanyForm, b: CompanyForm) {
  return (Object.keys(a) as (keyof CompanyForm)[]).every((k) => a[k].trim() === b[k].trim());
}

/** Data e hora no fuso da empresa (só leitura nesta fase). */
export const TIMEZONE_LABEL = "America/Fortaleza (horário de Fortaleza, sem horário de verão)";
