/** Datas e horários do Lion CRM: pt-BR, fuso America/Fortaleza. */
export const APP_LOCALE = "pt-BR";
export const APP_TIME_ZONE = "America/Fortaleza";

/** Texto de qualquer data que não dá para mostrar. Formatar uma data nunca derruba a tela. */
export const INVALID_DATE = "Data inválida";

/** Data que dá para mostrar, ou null ("infinity", antes de Cristo, ano com 5 ou 6 dígitos, texto torto). */
export function toDate(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  const year = date.getUTCFullYear(); // NaN quando a data não existe
  return year >= 1000 && year <= 9999 ? date : null;
}

export function formatDateTime(value: Date | string, options: Intl.DateTimeFormatOptions = {}) {
  const date = toDate(value);
  if (!date) return INVALID_DATE;
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: APP_TIME_ZONE,
    dateStyle: "short",
    timeStyle: "short",
    ...options,
  }).format(date);
}

/** "YYYY-MM-DD" (coluna só de data, ex.: previsão de fechamento) → "31/12/2026". */
export function formatDay(value: string) {
  return formatDateTime(`${value}T12:00:00${APP_UTC_OFFSET}`, { timeStyle: undefined });
}

export function formatLongDate(value: Date | string) {
  const date = toDate(value);
  if (!date) return INVALID_DATE;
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

/** Limites dos campos <input type="datetime-local">. */
export const DATE_TIME_MIN = `${DATE_MIN}T00:00`;
export const DATE_TIME_MAX = `${DATE_MAX}T23:59`;

/**
 * Confere o valor de um campo de data (ou data e hora) antes de converter ou enviar:
 * devolve a mensagem para a tela, ou null se estiver dentro da faixa. O navegador deixa
 * digitar ano com 6 dígitos, que faria `fromFortalezaInput` falhar.
 */
export function dateFieldError(value: string) {
  const day = value.split("T")[0];
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= DATE_MIN && day <= DATE_MAX;
  return ok ? null : DATE_RANGE_MESSAGE;
}

/** "YYYY-MM-DD" (data civil em Fortaleza) → início ou fim desse dia como Date. */
export function fortalezaDayBoundary(day: string, edge: "start" | "end") {
  return new Date(`${day}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}${APP_UTC_OFFSET}`);
}

/** Date → valor de <input type="datetime-local"> no horário de Fortaleza. */
export function toFortalezaInput(date: Date) {
  if (!toDate(date)) return ""; // campo em branco, para a pessoa escolher uma data boa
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
