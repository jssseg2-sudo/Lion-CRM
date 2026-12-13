/**
 * Falha de rede em português, usada pelos serviços (Calendário, Funil, Clientes e Membros).
 * Sem imports, para poder ser testado com `node --test`.
 */
export const OFFLINE_MESSAGE = "Sem conexão. Confira a internet e tente de novo.";

/** Textos do Chrome, Firefox, Safari e Node quando não chega resposta do servidor. */
const NETWORK_ERROR = /failed to fetch|fetch failed|networkerror|load failed|aborterror|timeouterror/i;

export const isNetworkError = (message: string) => NETWORK_ERROR.test(message);
