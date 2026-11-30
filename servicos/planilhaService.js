
function escapeField(value, separator = ';') {
    if (value === null || value === undefined) return '';
    const str = String(value);
    const needsQuotes =
    str.includes(separator) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

    const escaped = str.replace(/"/g, '""');
    return needsQuotes ? `"${escaped}"` : escaped;
}

export function gerarCsvDinamico(rows = [], options = {}) {
    const separator = options.separator || ';';
    const fileName = options.fileName || 'relatorio.csv';

    if (!Array.isArray(rows) || rows.length === 0) {
        const vazioBuffer = Buffer.from('\uFEFFSem dados para o filtro selecionado.', 'utf-8');
        return {
            buffer: vazioBuffer,
            fileName,
            contentType: 'text/csv; charset=utf-8',
        };
    }

    const columns =
    Array.isArray(options.columns) && options.columns.length > 0
        ? options.columns
        : Object.keys(rows[0]).map((key) => ({ key, label: key }));

    const headerLine = columns.map((col) => escapeField(col.label, separator))
    .join(separator);

    const dataLines = rows.map((row) =>
    columns
        .map((col) => escapeField(row[col.key], separator))
        .join(separator)
    );

    const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
    const buffer = Buffer.from(csvContent, 'utf-8');

    return {
        buffer,
        fileName,
        contentType: 'text/csv; charset=utf-8',
    };
}