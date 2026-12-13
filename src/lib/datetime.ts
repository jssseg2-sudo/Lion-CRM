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

/** Deslocamento fixo de Fortaleza (sem horário de verão desde 2008). */
export const APP_UTC_OFFSET = "-03:00";

/**
 * Faixa de datas aceita, em Fortaleza. É a mesma das restrições do banco (migration 015):
 * fora dela (infinito, antes de Cristo, ano 20000) as telas não conseguem formatar.
 */
export const DATE_MIN = "2000-01-01";
export const DATE_MAX = "2100-12-31";
export const DATE_RANGE_MESSAGE = "A data precisa estar entre 01/01/2000 e 31/12/2100.";

/** true se a data (ISO com fuso) existe e está dentro da faixa. */
export function isDateInRange(value: string) {
  const time = Date.parse(value);
  return time >= fortalezaDayBoundary(DATE_MIN, "start").getTime() && time <= fortalezaDayBoundary(DATE_MAX, "end").getTime();
}

/** "YYYY-MM-DD" (data civil em Fortaleza) → início ou fim desse dia como Date. */
export function fortalezaDayBoundary(day: string, edge: "start" | "end") {
  return new Date(`${day}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}${APP_UTC_OFFSET}`);
}

/** Date → valor de <input type="datetime-local"> no horário de Fortaleza. */
export function toFortalezaInput(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Valor de <input type="datetime-local"> (horário de Fortaleza) → ISO em UTC. */
export function fromFortalezaInput(value: string) {
  return new Date(`${value}:00${APP_UTC_OFFSET}`).toISOString();
}
