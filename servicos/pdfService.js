import zlib from 'zlib';

function sanitizePdfText(text) {
    if (text === null || text === undefined) return '';
    // Converte caracteres acentuados básicos para WinAnsi/Latin1 aproximado e escapa parênteses
    const normalized = String(text)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, ' ');

    return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function truncateText(text, maxChars) {
    const str = String(text ?? '');
    if (str.length <= maxChars) return str;
    return maxChars > 3 ? str.slice(0, maxChars - 3) + '...' : str.slice(0, maxChars);
}

function buildPageStream({ companyName = '', title, subtitle, columns, rows, summaryLines = [], pageNum, totalPages }) {
    // A4 Paisagem: largura = 842 pt, altura = 595 pt
    const pageWidth = 842;
    const pageHeight = 595;
    const marginX = 36;
    const usableWidth = pageWidth - marginX * 2; // 770 pt
    const topY = pageHeight - 42;
    const bottomY = 42;

    const totalWeight = columns.reduce((acc, c) => acc + (c.widthWeight || 1), 0);
    const colWidths = columns.map((c) => ((c.widthWeight || 1) / totalWeight) * usableWidth);

    const ops = [];
    let currentY = topY;

    // Cabeçalho da empresa (opcional)
    if (companyName) {
        ops.push('BT');
        ops.push('/F2 10 Tf');
        ops.push('0.25 0.25 0.25 rg');
        ops.push(`${marginX} ${currentY} Td`);
        ops.push(`(${sanitizePdfText(companyName)}) Tj`);
        ops.push('ET');
        currentY -= 16;
    }

    // Título do relatório
    ops.push('BT');
    ops.push('/F2 14 Tf');
    ops.push('0 0 0 rg');
    ops.push(`${marginX} ${currentY} Td`);
    ops.push(`(${sanitizePdfText(title)}) Tj`);
    ops.push('ET');
    currentY -= 18;

    // Subtítulo (opcional)
    if (subtitle) {
        ops.push('BT');
        ops.push('/F1 9 Tf');
        ops.push('0 0 0 rg');
        ops.push(`${marginX} ${currentY} Td`);
        ops.push(`(${sanitizePdfText(subtitle)}) Tj`);
        ops.push('ET');
        currentY -= 16;
    }

    // Cabeçalho da tabela (fundo cinza claro + borda)
    const rowHeight = 20;
    let cursorX = marginX;
    ops.push('0.90 0.92 0.95 rg');
    ops.push(`${marginX} ${currentY - rowHeight + 4} ${usableWidth} ${rowHeight} re f`);
    ops.push('0.65 0.65 0.65 RG');
    ops.push('0.5 w');
    ops.push(`${marginX} ${currentY - rowHeight + 4} ${usableWidth} ${rowHeight} re S`);

    columns.forEach((col, idx) => {
        const w = colWidths[idx];
        const maxChars = Math.max(4, Math.floor((w - 8) / 5.2));
        const label = truncateText(col.label, maxChars);

        ops.push('BT');
        ops.push('/F2 8.5 Tf');
        ops.push('0 0 0 rg');
        ops.push(`${(cursorX + 4).toFixed(1)} ${(currentY - 9).toFixed(1)} Td`);
        ops.push(`(${sanitizePdfText(label)}) Tj`);
        ops.push('ET');

        cursorX += w;
    });

    currentY -= rowHeight;

    // Linhas de dados
    rows.forEach((row, rIdx) => {
        if (currentY - rowHeight < bottomY + 24) return;

        if (rIdx % 2 === 1) {
            ops.push('0.97 0.97 0.98 rg');
            ops.push(`${marginX} ${currentY - rowHeight + 4} ${usableWidth} ${rowHeight} re f`);
        }

        ops.push('0.82 0.82 0.82 RG');
        ops.push('0.4 w');
        ops.push(`${marginX} ${currentY - rowHeight + 4} ${usableWidth} ${rowHeight} re S`);

        let x = marginX;
        columns.forEach((col, cIdx) => {
            const w = colWidths[cIdx];
            const maxChars = Math.max(4, Math.floor((w - 8) / 4.8));
            const val = truncateText(row[col.key], maxChars);

            ops.push('BT');
            ops.push('/F1 8 Tf');
            ops.push('0 0 0 rg');
            ops.push(`${(x + 4).toFixed(1)} ${(currentY - 9).toFixed(1)} Td`);
            ops.push(`(${sanitizePdfText(val)}) Tj`);
            ops.push('ET');

            x += w;
        });

        currentY -= rowHeight;
    });

    // Resumo / totais no final da última página
    if (pageNum === totalPages && Array.isArray(summaryLines) && summaryLines.length > 0) {
        currentY -= 12;
        summaryLines.forEach((line) => {
            if (currentY < bottomY + 14) return;
            ops.push('BT');
            ops.push('/F2 9 Tf');
            ops.push('0 0 0 rg');
            ops.push(`${marginX} ${currentY} Td`);
            ops.push(`(${sanitizePdfText(line)}) Tj`);
            ops.push('ET');
            currentY -= 14;
        });
    }

    // Rodapé com paginação
    ops.push('BT');
    ops.push('/F1 8 Tf');
    ops.push('0 0 0 rg');
    ops.push(`${marginX} 22 Td`);
    ops.push(`(Pagina ${pageNum} de ${totalPages}) Tj`);
    ops.push('ET');

    const rawStream = ops.join('\n');
    const compressed = zlib.deflateSync(Buffer.from(rawStream, 'utf-8'));
    return compressed;
}

export function gerarPdfDinamico({
    companyName = '',
    title = 'Relatorio',
    subtitle = '',
    columns = [],
    rows = [],
    summaryLines = [],
    fileName = 'relatorio.pdf',
}) {
    const safeColumns =
    Array.isArray(columns) && columns.length > 0
        ? columns
        : rows.length > 0
        ? Object.keys(rows[0]).map((key) => ({ key, label: key, widthWeight: 1 }))
        : [{ key: 'info', label: 'Informacao', widthWeight: 1 }];

    const safeRows =
    Array.isArray(rows) && rows.length > 0
        ? rows
        : [{ [safeColumns[0].key]: 'Sem registros para o filtro selecionado.' }];

    // ~20 linhas por página em paisagem
    const rowsPerPage = 20;
    const chunks = [];
    for (let i = 0; i < safeRows.length; i += rowsPerPage) {
        chunks.push(safeRows.slice(i, i + rowsPerPage));
    }
    const totalPages = chunks.length;

    // Monta objetos PDF 1.4
    // Obj 1: Catalog, Obj 2: Pages, Obj 3: Font Helvetica, Obj 4: Font Helvetica-Bold
    const objects = [];
    const pageObjectIds = [];
    let nextObjId = 5;

    const pageEntries = chunks.map((chunkRows, idx) => {
        const pageNum = idx + 1;
        const contentObjId = nextObjId++;
        const pageObjId = nextObjId++;
        pageObjectIds.push(pageObjId);

        const streamData = buildPageStream({
            companyName,
            title,
            subtitle,
            columns: safeColumns,
            rows: chunkRows,
            summaryLines,
            pageNum,
            totalPages,
        });

        return { pageObjId, contentObjId, streamData };
    });

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`
    );
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

    pageEntries.forEach(({ pageObjId, contentObjId, streamData }) => {
        const headerStream = `${contentObjId} 0 obj\n<< /Length ${streamData.length} /Filter /FlateDecode >>\nstream\n`;
        const footerStream = '\nendstream\nendobj\n';
        const fullContentObj = Buffer.concat([
            Buffer.from(headerStream, 'latin1'),
            streamData,
            Buffer.from(footerStream, 'latin1'),
        ]);

        const pageObj = `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`;

        objects.push(fullContentObj);
        objects.push(Buffer.from(pageObj, 'latin1'));
    });

    // Constrói xref
    const headerPdf = Buffer.from('%PDF-1.4\n', 'latin1');
    const parts = [headerPdf];
    const offsets = [0]; // index 0 é livre no xref

    let currentOffset = headerPdf.length;
    objects.forEach((obj) => {
        const buf = Buffer.isBuffer(obj) ? obj : Buffer.from(obj, 'latin1');
        offsets.push(currentOffset);
        parts.push(buf);
        currentOffset += buf.length;
    });

    const xrefOffset = currentOffset;
    const totalObjs = offsets.length;
    let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
    for (let i = 1; i < totalObjs; i++) {
        xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    const trailer = `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    parts.push(Buffer.from(xref + trailer, 'latin1'));

    const buffer = Buffer.concat(parts);

    return {
        buffer,
        fileName,
        contentType: 'application/pdf',
    };
}