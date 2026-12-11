/** Datas e horários do Lion CRM: pt-BR, fuso America/Fortaleza. */
export const APP_LOCALE = "pt-BR";
export const APP_TIME_ZONE = "America/Fortaleza";

export function formatDateTime(value: Date | string, options: Intl.DateTimeFormatOptions = {}) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: APP_TIME_ZONE,
    dateStyle: "short",
    timeStyle: "short",
    ...options,
  }).format(date);
}

export function formatLongDate(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: APP_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

/** Saudação conforme a hora local de Fortaleza. */
export function greetingFor(value: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: APP_TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(value),
  );
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}
