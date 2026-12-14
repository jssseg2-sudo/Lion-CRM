/**
 * CSV para o Excel em português (D40): separador ";", UTF-8 com BOM, linhas
 * terminadas em CRLF e número com vírgula decimal. Sem banco, sem navegador.
 */
export type CsvCell = string | number | null | undefined;
export type CsvTable = { headers: string[]; rows: CsvCell[][] };

export const CSV_BOM = "﻿";

/** Número em pt-BR sem separador de milhar, para o Excel tratar como número. */
export function csvNumber(value: number, decimals?: number) {
  return (decimals === undefined ? String(value) : value.toFixed(decimals)).replace(".", ",");
}

const PLAIN_NUMBER = /^-?\d+(,\d+)?%?$/;
/** Começos que o Excel executa como fórmula. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CsvCell) {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? csvNumber(value) : value;
  // Texto digitado por alguém (nome, observação...) nunca vira fórmula na planilha.
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Conteúdo completo do arquivo, já com o BOM. */
export function toCsv({ headers, rows }: CsvTable) {
  const line = (cells: CsvCell[]) => cells.map(csvCell).join(";");
  return `${CSV_BOM}${[headers, ...rows].map(line).join("\r\n")}\r\n`;
}
