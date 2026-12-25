/** Reads a CSV file as a spreadsheet does, so that a test never trusts the
    code that wrote it. The first line names the columns. */
export function readCsv(file: string): Record<string, string>[] {
  const lines: string[][] = [[""]];
  let quoted = false;
  const text = file.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const line = lines[lines.length - 1];
    const letter = text[i];
    if (quoted) {
      if (letter !== '"') line[line.length - 1] += letter;
      else if (text[i + 1] === '"') line[line.length - 1] += text[++i];
      else quoted = false;
    } else if (letter === '"') quoted = true;
    else if (letter === ",") line.push("");
    else if (letter === "\r" && text[i + 1] === "\n") {
      lines.push([""]);
      i++;
    } else line[line.length - 1] += letter;
  }
  const [head, ...rows] = lines.filter((line) => line.length > 1 || line[0]);
  for (const row of rows)
    if (row.length !== head.length)
      throw new Error(`${row.length} columns, not ${head.length}: ${row}`);
  return rows.map((row) =>
    Object.fromEntries(row.map((value, i) => [head[i], value])),
  );
}
/** Adds up a column of money in whole paisas. */
export const sumOf = (rows: Record<string, string>[], column: string) =>
  rows.reduce((sum, row) => {
    if (row[column] && !/^-?\d+\.\d\d$/.test(row[column]))
      throw new Error(`${column}: ${row[column]} is not a number.`);
    return sum + Math.round(Number(row[column]) * 100);
  }, 0);
