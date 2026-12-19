const FORMULA_STARTERS = new Set(["=", "+", "-", "@", "\t", "\r"]);

export function isFormulaTrigger(value: string): boolean {
  const trimmed = value.trimStart();
  return trimmed.length > 0 && FORMULA_STARTERS.has(trimmed[0]);
}

export function escapeCsvCell(value: string): string {
  let cell = value;
  if (isFormulaTrigger(cell)) {
    cell = "'" + cell;
  }
  if (cell.includes(",") || cell.includes('"') || cell.includes("\r") || cell.includes("\n")) {
    cell = '"' + cell.replace(/"/g, '""') + '"';
  }
  return cell;
}

export const CSV_COLUMNS = [
  "id",
  "created_at",
  "action",
  "entity_type",
  "entity_id",
  "actor_id",
  "reason",
] as const;

export function buildCsvHeader(): string {
  return CSV_COLUMNS.join(",") + "\r\n";
}

export function buildCsvRow(values: readonly string[]): string {
  return values.map(escapeCsvCell).join(",") + "\r\n";
}
