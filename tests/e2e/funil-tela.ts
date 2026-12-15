/** Passos da tela do Funil usados por várias suítes (botão de funil e resumo recolhível). */
import type { Page } from "playwright";

/** O resumo ("Oportunidades em andamento") começa fechado; a escolha fica no navegador. */
export async function abrirResumo(page: Page) {
  const button = page.getByRole("button", { name: "Resumo", exact: true });
  await button.waitFor();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await page.getByRole("heading", { name: "Oportunidades em andamento" }).waitFor();
}

/** Botão do funil: sem nome, qualquer funil; com nome, só quando ele é o aberto. */
export const botaoFunil = (page: Page, name?: string) =>
  page.getByRole("button", name ? { name: `Funil: ${name}`, exact: true } : { name: /^Funil:/ });

export async function escolherFunil(page: Page, name: string) {
  await botaoFunil(page).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await botaoFunil(page, name).waitFor();
}
