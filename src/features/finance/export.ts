export function exportRows(name: string, rows: object[]) {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const csv = [
    keys.join(","),
    ...rows.map((r) =>
      keys
        .map(
          (k) =>
            `"${String((r as Record<string, unknown>)[k] ?? "")
              .replaceAll('"', '""')
              .replace(/^[=+\-@]/, "'")}"`,
        )
        .join(","),
    ),
  ].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
