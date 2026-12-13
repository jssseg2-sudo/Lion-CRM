/** Texto de erro do Calendário: sempre em português, nunca o texto técnico. */
import { CalendarInputError } from "../domain/calendar.ts";
import { CalendarError, OFFLINE_MESSAGE } from "../services/calendar-service.ts";

const NETWORK = /failed to fetch|fetch failed|networkerror|load failed|aborterror|timeouterror/i;

export function errorText(error: unknown) {
  // Os erros do Calendário já vêm do serviço com a mensagem pronta.
  if (error instanceof CalendarError || error instanceof CalendarInputError) return error.message;
  // Listas de oportunidades e clientes vêm do serviço do funil, que repassa o texto do banco.
  const { code, message = "" } = (error ?? {}) as { code?: string; message?: string };
  if (code === "network" || NETWORK.test(message)) return OFFLINE_MESSAGE;
  if (code === "42501") return "Você não tem permissão para esta ação.";
  return "Não foi possível concluir a ação. Tente de novo.";
}
