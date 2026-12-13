import type { CommercialRole } from "../types";

/** O que cada cargo pode fazer, em uma frase (mostrado ao escolher o cargo). */
export const ROLE_HINT: Record<CommercialRole, string> = {
  seller: "Vê e mexe só nos próprios clientes, negócios e tarefas.",
  supervisor: "Vê tudo da equipe e pode passar negócios para outro vendedor.",
  manager: "Como o supervisor, e também cadastra vendedores e supervisores e configura o funil.",
  admin: "Acesso completo, inclusive cadastrar gerentes e administradores.",
};
