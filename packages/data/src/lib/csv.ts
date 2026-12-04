import { createReadStream } from "node:fs";
import { parse } from "csv-parse";

export interface CsvOptions {
  delimiter?: string;
  quoted?: boolean;
  fromLine?: number;
}

export async function* readCsv(
  path: string,
  { delimiter = ",", quoted = true, fromLine = 1 }: CsvOptions = {},
): AsyncGenerator<Record<string, string>> {
  const parser = createReadStream(path).pipe(
    parse({
      columns: true,
      delimiter,
      bom: true,
      from_line: fromLine,
      relax_column_count: true,
      skip_empty_lines: true,
      quote: quoted ? '"' : false,
      relax_quotes: true,
    }),
  );
  for await (const record of parser) yield record as Record<string, string>;
}

export async function readCsvAll(path: string, options?: CsvOptions) {
  const rows: Record<string, string>[] = [];
  for await (const row of readCsv(path, options)) rows.push(row);
  return rows;
}
