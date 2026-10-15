const MIME_TYPES = {
  PDF: 'application/pdf',
  SPREADSHEET: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  TEXT: 'text/plain; charset=utf-8',
  ARCHIVE: 'application/zip',
}

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function plainText(preview) {
  const lines = []
  if (preview.title) lines.push(preview.title, '')
  if (preview.metadata) {
    for (const [key, value] of Object.entries(preview.metadata)) {
      lines.push(key + ': ' + value)
    }
    lines.push('')
  }
  for (const paragraph of preview.paragraphs || []) lines.push(paragraph, '')
  for (const section of preview.sections || []) {
    lines.push(section.heading || '', '')
    if (section.text) lines.push(section.text, '')
    for (const paragraph of section.paragraphs || []) lines.push(paragraph, '')
  }
  if (preview.columns?.length) {
    lines.push(preview.columns.join(' | '))
    lines.push(preview.columns.map(() => '----------------').join(' | '))
    for (const row of preview.rows || []) lines.push(row.join(' | '))
    lines.push('')
  }
  return lines.join('\n').trim() + '\n'
}

function escapePdf(value) {
  return String(value ?? '')
    .replace(/[₹]/g, 'INR ')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[•·]/g, '-')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function wrapText(value, maxChars = 94) {
  const words = String(value ?? '').split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines = []
  let line = ''
  for (const word of words) {
    if (!line) {
      line = word
    } else if ((line + ' ' + word).length <= maxChars) {
      line += ' ' + word
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

function pdfLines(asset, preview) {
  const lines = []
  const title = preview.title || String(asset.name || 'Business Report').replace(/\.[^.]+$/, '')
  lines.push({ type: 'subtitle', text: (asset.name || '').toUpperCase() })
  lines.push({ type: 'title', text: title })
  if (preview.metadata) {
    for (const [key, value] of Object.entries(preview.metadata)) {
      lines.push({ type: 'meta', text: key + ': ' + value })
    }
    lines.push({ type: 'gap', text: '' })
  }
  for (const paragraph of preview.paragraphs || []) {
    for (const line of wrapText(paragraph, 92)) lines.push({ type: 'body', text: line })
    lines.push({ type: 'gap', text: '' })
  }
  for (const section of preview.sections || []) {
    if (section.heading) lines.push({ type: 'heading', text: section.heading })
    if (section.text) {
      for (const line of wrapText(section.text, 92)) lines.push({ type: 'body', text: line })
    }
    for (const paragraph of section.paragraphs || []) {
      for (const line of wrapText(paragraph, 92)) lines.push({ type: 'body', text: line })
    }
    lines.push({ type: 'gap', text: '' })
  }
  if (preview.columns?.length) {
    lines.push({ type: 'heading', text: preview.tableTitle || 'Summary details' })
    lines.push({ type: 'tableHead', text: preview.columns.join('  |  ') })
    for (const row of preview.rows || []) {
      for (const line of wrapText(row.join('  |  '), 92)) lines.push({ type: 'tableRow', text: line })
    }
    lines.push({ type: 'gap', text: '' })
  }
  if (preview.footer) {
    lines.push({ type: 'gap', text: '' })
    for (const line of wrapText(preview.footer, 92)) lines.push({ type: 'meta', text: line })
  }
  return lines
}

function buildPdf(asset, preview) {
  const lines = pdfLines(asset, preview)
  const linesPerPage = 38
  const pages = []
  for (let i = 0; i < lines.length; i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage))
  if (!pages.length) pages.push([])
  const pageObjectIds = pages.map((_, index) => 5 + index * 2)
  const contentObjectIds = pages.map((_, index) => 6 + index * 2)
  const objectCount = 4 + pages.length * 2
  const objects = new Array(objectCount + 1)
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = '<< /Type /Pages /Kids [' + pageObjectIds.map((id) => id + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>'
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'

  pages.forEach((pageLines, index) => {
    const pageId = pageObjectIds[index]
    const streamId = contentObjectIds[index]
    objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + streamId + ' 0 R >>'
    const commands = [
      'q 0.055 0.12 0.20 rg 0 727 612 65 re f Q',
      'BT /F2 8 Tf 48 771 Td (OPERATIONS  /  INTERNAL REPORT) Tj ET',
      'BT /F2 17 Tf 48 746 Td (' + escapePdf(String(preview.title || asset.name).slice(0, 58)) + ') Tj ET',
      'BT /F1 8 Tf 48 710 Td (' + escapePdf((asset.name || '').toUpperCase()) + ') Tj ET',
      '0.86 0.89 0.92 RG 48 699 m 564 699 l S',
    ]
    let y = 677
    for (const line of pageLines) {
      if (line.type === 'gap') {
        y -= 8
        continue
      }
      const font = line.type === 'heading' || line.type === 'tableHead' ? 'F2' : 'F1'
      const size = line.type === 'heading' ? 11 : line.type === 'tableHead' ? 8.5 : line.type === 'tableRow' ? 8.5 : line.type === 'meta' ? 8.5 : 9.5
      const color = line.type === 'meta' ? '0.30 0.36 0.42' : '0.13 0.17 0.21'
      commands.push(color + ' rg BT /' + font + ' ' + size + ' Tf 48 ' + y + ' Td (' + escapePdf(line.text) + ') Tj ET')
      y -= line.type === 'heading' ? 20 : 15
    }
    commands.push(
      '0.78 0.82 0.86 RG 48 43 m 564 43 l S',
      '0.35 0.40 0.46 rg BT /F1 8 Tf 48 27 Td (Prepared for internal review  |  Fictional demonstration records) Tj ET',
      '0.35 0.40 0.46 rg BT /F1 8 Tf 510 27 Td (Page ' + (index + 1) + ' of ' + pages.length + ') Tj ET'
    )
    const stream = commands.join('\n') + '\n'
    objects[streamId] = '<< /Length ' + Buffer.byteLength(stream, 'ascii') + ' >>\nstream\n' + stream + 'endstream'
  })

  let pdf = '%PDF-1.4\n% DecoyDesk document renderer\n'
  const offsets = [0]
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(pdf, 'ascii')
    pdf += id + ' 0 obj\n' + objects[id] + '\nendobj\n'
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii')
  pdf += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n'
  for (let id = 1; id < objects.length; id += 1) {
    pdf += String(offsets[id]).padStart(10, '0') + ' 00000 n \n'
  }
  pdf += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n'
  return Buffer.from(pdf, 'ascii')
}

function columnName(index) {
  let number = index + 1
  let name = ''
  while (number > 0) {
    const remainder = (number - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    number = Math.floor((number - 1) / 26)
  }
  return name
}

function worksheetCell(reference, value, style = 0, formula = null) {
  const safeStyle = style ? ' s="' + style + '"' : ''
  if (formula) {
    return '<c r="' + reference + '" t="n"' + (style ? safeStyle : ' s="4"') + '><f>' +
      xmlEscape(formula.expression) + '</f><v>' + Number(formula.value || 0) + '</v></c>'
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return '<c r="' + reference + '" t="n"' + safeStyle + '><v>' + value + '</v></c>'
  }
  return '<c r="' + reference + '" t="inlineStr"' + safeStyle + '><is><t xml:space="preserve">' + xmlEscape(value) + '</t></is></c>'
}

function parseExcelNumber(value) {
  const text = String(value ?? '').trim()
  if (!text || /crore|lakh/i.test(text)) return null
  if (!/[₹%\d]/.test(text)) return null
  if (/^-?\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const cleaned = text.replace(/₹/g, '').replace(/,/g, '').replace(/%/g, '').replace(/[^\d.\-]/g, '')
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null
  const number = Number(cleaned)
  return Number.isFinite(number) ? number : null
}

function numericCell(value, header) {
  const text = String(value ?? '').trim()
  const normalizedHeader = String(header ?? '').toLowerCase()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text) && /(date|updated|audit|warranty|renewal|due|snapshot|last reviewed)/i.test(normalizedHeader)) {
    const [year, month, day] = text.split('-').map(Number)
    const serial = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000)
    return { value: serial, style: 6 }
  }
  if (/^-?\d+(\.\d+)?%$/.test(text)) {
    return { value: Number(text.slice(0, -1)) / 100, style: 5 }
  }
  const parsed = parseExcelNumber(text)
  if (parsed !== null && /₹/.test(text)) return { value: parsed, style: 4 }
  if (parsed !== null && /(sampled|count|records|quantity|headcount|days|minutes|timeout|retry)/i.test(normalizedHeader)) {
    return { value: parsed, style: 0 }
  }
  return { value, style: 0 }
}

function buildXlsx(asset, preview) {
  const columns = preview.columns || ['Item', 'Owner', 'Status']
  const rows = preview.rows || []
  const totalColumns = columns.length
  const lastColumn = columnName(totalColumns - 1)
  const sheetName = (String(asset.name || 'Data').replace(/\.[^.]+$/, '').replace(/[\\/?*\[\]:]/g, ' ').slice(0, 25) || 'Data')
  const allRows = [
    [preview.title || sheetName.replace(/_/g, ' ')],
    [preview.subtitle || 'Operations register  |  Updated ' + new Date().toISOString().slice(0, 10)],
    [preview.metadata ? Object.entries(preview.metadata).map(([key, value]) => key + ': ' + value).join('   |   ') : 'Internal working copy'],
    [],
    columns,
    ...rows,
  ]
  const headerIndexes = Object.fromEntries(columns.map((header, index) => [String(header).toLowerCase().trim(), index]))
  const xmlRows = allRows.map((row, index) => {
    const rowNum = index + 1
    const rowStyle = rowNum === 1 ? 1 : rowNum === 2 || rowNum === 3 ? 2 : rowNum === 5 ? 3 : 0
    const dataIndex = rowNum - 6
    const sourceRow = dataIndex >= 0 ? rows[dataIndex] : null
    const cells = row.map((value, column) => {
      if (rowStyle !== 0) return worksheetCell(columnName(column) + rowNum, value, rowStyle)
      const header = columns[column]
      const normalizedHeader = String(header).toLowerCase().trim()
      let formula = null
      if (sourceRow && normalizedHeader === 'net pay' && headerIndexes['gross pay'] !== undefined && headerIndexes.deductions !== undefined) {
        const grossIndex = headerIndexes['gross pay']
        const deductionsIndex = headerIndexes.deductions
        const gross = parseExcelNumber(sourceRow[grossIndex]) ?? 0
        const deductions = parseExcelNumber(sourceRow[deductionsIndex]) ?? 0
        formula = { expression: columnName(grossIndex) + rowNum + '-' + columnName(deductionsIndex) + rowNum, value: gross - deductions }
      } else if (sourceRow && normalizedHeader === 'variance' && headerIndexes['actual spend'] !== undefined && headerIndexes['planned budget'] !== undefined) {
        const actualIndex = headerIndexes['actual spend']
        const plannedIndex = headerIndexes['planned budget']
        const actual = parseExcelNumber(sourceRow[actualIndex]) ?? 0
        const planned = parseExcelNumber(sourceRow[plannedIndex]) ?? 0
        formula = { expression: columnName(actualIndex) + rowNum + '-' + columnName(plannedIndex) + rowNum, value: actual - planned }
      }
      if (formula) return worksheetCell(columnName(column) + rowNum, formula.value, 4, formula)
      const cell = numericCell(value, header)
      return worksheetCell(columnName(column) + rowNum, cell.value, cell.style)
    }).join('')
    return '<row r="' + rowNum + '">' + cells + '</row>'
  }).join('')
  const columnDefs = columns.map((column, index) => {
    const maxLength = Math.max(String(column).length, ...rows.map((row) => String(row[index] ?? '').length))
    const width = Math.min(Math.max(maxLength + 3, 12), 32)
    return '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>'
  }).join('')
  const mergeCells = '<mergeCells count="3"><mergeCell ref="A1:' + lastColumn + '1"/><mergeCell ref="A2:' + lastColumn + '2"/><mergeCell ref="A3:' + lastColumn + '3"/></mergeCells>'
  const worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<dimension ref="A1:' + lastColumn + allRows.length + '"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="19"/><cols>' + columnDefs + '</cols><sheetData>' + xmlRows + '</sheetData>' + mergeCells +
    '<autoFilter ref="A5:' + lastColumn + Math.max(5, allRows.length) + '"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9"/>' +
    '</worksheet>'
  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEscape(sheetName) + '" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029"/></workbook>'
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0;[Red]-&quot;₹&quot;#,##0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd"/></numFmts>' +
    '<fonts count="3"><font><sz val="10"/><name val="Aptos"/></font><font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Aptos Display"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Aptos"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12304A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EEF5"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD6DEE8"/></left><right style="thin"><color rgb="FFD6DEE8"/></right><top style="thin"><color rgb="FFD6DEE8"/></top><bottom style="thin"><color rgb="FFD6DEE8"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="center"/></xf><xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="center"/></xf></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
  return makeZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: worksheet },
    { name: 'xl/styles.xml', data: styles },
    { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + xmlEscape(preview.title || sheetName) + '</dc:title><dc:creator>Operations</dc:creator></cp:coreProperties>' },
  ])
}

function docxParagraph(text, styleId = 'Normal', bold = false) {
  const runProperties = bold ? '<w:rPr><w:b/></w:rPr>' : ''
  return '<w:p><w:pPr><w:pStyle w:val="' + styleId + '"/></w:pPr><w:r>' + runProperties + '<w:t xml:space="preserve">' + xmlEscape(text) + '</w:t></w:r></w:p>'
}

function docxTable(columns, rows) {
  const cell = (value, heading = false) =>
    '<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/>' +
    (heading ? '<w:shd w:fill="DCE6F1"/>' : '') +
    '</w:tcPr><w:p><w:r>' + (heading ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t xml:space="preserve">' + xmlEscape(value) + '</w:t></w:r></w:p></w:tc>'
  const rowXml = (cells, heading = false) => '<w:tr>' + cells.map((value) => cell(value, heading)).join('') + '</w:tr>'
  return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders></w:tblPr>' +
    rowXml(columns, true) + rows.map((row) => rowXml(row)).join('') + '</w:tbl>'
}

function buildDocx(asset, preview) {
  const title = preview.title || String(asset.name).replace(/\.[^.]+$/, '').replace(/_/g, ' ')
  const body = [docxParagraph(title, 'Title')]
  if (preview.metadata) {
    for (const [key, value] of Object.entries(preview.metadata)) {
      body.push(docxParagraph(key + ': ' + value, 'Subtitle'))
    }
  }
  body.push(docxParagraph(''))
  for (const section of preview.sections || []) {
    if (section.heading) body.push(docxParagraph(section.heading, 'Heading1'))
    if (section.text) body.push(docxParagraph(section.text))
    for (const paragraph of section.paragraphs || []) body.push(docxParagraph(paragraph))
  }
  for (const paragraph of preview.paragraphs || []) body.push(docxParagraph(paragraph))
  if (preview.columns?.length) {
    body.push(docxParagraph(preview.tableTitle || 'Schedule', 'Heading1'))
    body.push(docxTable(preview.columns, preview.rows || []))
  }
  if (preview.footer) body.push(docxParagraph(preview.footer, 'Subtitle'))
  body.push('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/></w:sectPr>')
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body.join('') + '</w:body></w:document>'
  const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="17365D"/><w:sz w:val="34"/></w:rPr><w:pPr><w:spacing w:after="240"/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="260" w:after="100"/></w:pPr><w:rPr><w:b/><w:color w:val="0F4C81"/><w:sz w:val="26"/></w:rPr></w:style>' +
    '</w:styles>'
  return makeZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + xmlEscape(title) + '</dc:title><dc:creator>Operations</dc:creator></cp:coreProperties>' },
  ])
}

function slideShape(id, name, x, y, cx, cy, paragraphs, options = {}) {
  const shapeFill = options.background
    ? '<a:solidFill><a:srgbClr val="' + options.background + '"/></a:solidFill>'
    : '<a:noFill/>'
  const textXml = paragraphs.map((paragraph) => {
    const text = typeof paragraph === 'string' ? paragraph : paragraph.text
    const isTitle = Boolean(options.title)
    const size = isTitle ? 2800 : 1700
    const color = options.color || '223247'
    return '<a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-US" sz="' + size + '"' + (isTitle ? ' b="1"' : '') + '><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill><a:latin typeface="Aptos"/></a:rPr><a:t xml:space="preserve">' + xmlEscape(text) + '</a:t></a:r><a:endParaRPr lang="en-US" sz="' + size + '"/></a:p>'
  }).join('')
  return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + xmlEscape(name) + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + shapeFill + '<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="100000" tIns="80000" rIns="100000" bIns="80000"/><a:lstStyle/>' + textXml + '</p:txBody></p:sp>'
}

function buildPptx(asset, preview) {
  const slides = preview.slides?.length ? preview.slides : [
    { title: preview.title || asset.name, bullets: preview.paragraphs || ['Overview', 'Current position', 'Next steps'] },
  ]
  const slideParts = []
  slides.forEach((slide, index) => {
    const title = slide.title || 'Overview'
    const bullets = slide.bullets || slide.points || (slide.body ? [slide.body] : [])
    const shapes = [
      slideShape(2, 'Title', 640000, 360000, 11000000, 1300000, [title], { title: true, color: index === 0 ? 'FFFFFF' : '12304A' }),
      slideShape(3, 'Content', 740000, 1850000, 10500000, 4600000, bullets.map((line) => ({ text: '• ' + line })), { color: '223247' }),
      slideShape(4, 'Footer', 650000, 6280000, 10000000, 320000, ['OPERATIONS  |  ' + String(asset.name || '').toUpperCase() + '  |  ' + (index + 1)], { color: '64748B' }),
    ].join('')
    const slideXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + (index === 0 ? '12304A' : 'F6F8FB') + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + shapes + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    slideParts.push({ name: 'ppt/slides/slide' + (index + 1) + '.xml', data: slideXml })
    slideParts.push({ name: 'ppt/slides/_rels/slide' + (index + 1) + '.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>' })
  })
  const slideIds = slides.map((_, index) => '<p:sldId id="' + (256 + index) + '" r:id="rId' + (index + 2) + '"/>').join('')
  const presentation = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + slideIds + '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="wide"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'
  const presentationRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
    slides.map((_, index) => '<Relationship Id="rId' + (index + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (index + 1) + '.xml"/>').join('') +
    '</Relationships>'
  const master = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="4F81BD" accent2="C0504D" accent3="9BBB59" accent4="8064A2" accent5="4BACC6" accent6="F79646" bg1="FFFFFF" bg2="E7E6E6" tx1="000000" tx2="44546A" hlink="0563C1" folHlink="954F72"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>'
  const masterRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>'
  const layout = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
  const theme = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="DecoyDesk"><a:themeElements><a:clrScheme name="DecoyDesk"><a:dk1><a:srgbClr val="12304A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="223247"/></a:dk2><a:lt2><a:srgbClr val="F6F8FB"/></a:lt2><a:accent1><a:srgbClr val="1D6F91"/></a:accent1><a:accent2><a:srgbClr val="E07A36"/></a:accent2><a:accent3><a:srgbClr val="3A8B72"/></a:accent3><a:accent4><a:srgbClr val="7E66A6"/></a:accent4><a:accent5><a:srgbClr val="D6A43B"/></a:accent5><a:accent6><a:srgbClr val="5987C4"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Aptos"><a:majorFont><a:latin typeface="Aptos Display"/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme><a:fmtScheme name="DecoyDesk"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>'
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
    slides.map((_, index) => '<Override PartName="/ppt/slides/slide' + (index + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>').join('') + '</Types>'
  return makeZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>' },
    { name: 'ppt/presentation.xml', data: presentation },
    { name: 'ppt/_rels/presentation.xml.rels', data: presentationRels },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: master },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: masterRels },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: layout },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>' },
    { name: 'ppt/theme/theme1.xml', data: theme },
    ...slideParts,
  ])
}

function crc32(buffer) {
  let crc = 0xFFFFFFFF
  for (const byte of buffer) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xFF]
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function makeZip(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  const dosDate = ((2026 - 1980) << 9) | (10 << 5) | 14
  for (const entry of entries) {
    const name = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8')
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data ?? ''), 'utf8')
    const checksum = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034B50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, name, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014B50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(dosDate, 14)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += local.length + name.length + data.length
  }
  const centralDirectory = Buffer.concat(centralParts)
  const localDirectory = Buffer.concat(localParts)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054B50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralDirectory.length, 12)
  end.writeUInt32LE(localDirectory.length, 16)
  end.writeUInt16LE(0, 20)
  return Buffer.concat([localDirectory, centralDirectory, end])
}

function archiveEntry(name, index, variant) {
  if (/\.pdf$/i.test(name)) {
    return buildPdf({ name, type: 'PDF' }, {
      title: name.replace(/\.pdf$/i, '').replace(/[-_]/g, ' '),
      metadata: { 'Reference': 'OPS-' + (4820 + index), 'Review date': '14 Oct 2026', 'Status': 'Reviewed' },
      paragraphs: [
        'The operations team completed the scheduled review and recorded the outcome in the monthly register.',
        variant === 'decoy'
          ? 'One follow-up item remains with the service owner; the next checkpoint is scheduled for 21 October.'
          : 'The follow-up item was assigned to the service owner; the next checkpoint is scheduled for 19 October.',
      ],
    })
  }
  if (/\.xlsx$/i.test(name)) {
    return buildXlsx({ name }, {
      title: name.replace(/\.xlsx$/i, '').replace(/[-_]/g, ' '),
      columns: ['Record', 'Owner', 'Updated', 'Status'],
      rows: [
        ['OPS-' + (240 + index), 'Platform', '2026-10-10', 'Complete'],
        ['OPS-' + (280 + index), 'Finance', variant === 'decoy' ? '2026-10-12' : '2026-10-11', 'In review'],
        ['OPS-' + (320 + index), 'Operations', '2026-10-13', 'Scheduled'],
      ],
    })
  }
  if (/\.docx$/i.test(name)) {
    return buildDocx({ name }, {
      title: name.replace(/\.docx$/i, '').replace(/[-_]/g, ' '),
      metadata: { 'Document ref': 'OPS-' + (4820 + index), 'Status': 'Approved for internal circulation' },
      sections: [
        { heading: 'Purpose', text: 'This note records the current position, owner and follow-up action for the operations team.' },
        { heading: 'Next action', text: variant === 'decoy' ? 'The review remains open pending confirmation from the service owner.' : 'The service owner confirmed the action and the register is ready for the next review.' },
      ],
    })
  }
  if (/\.pptx$/i.test(name)) {
    return buildPptx({ name }, {
      slides: [
        { title: 'Weekly operations review', bullets: ['Service status and open actions', 'Owner updates and delivery risks', 'Decisions required this week'] },
        { title: 'Action summary', bullets: ['Review access changes', 'Confirm recovery evidence', 'Publish the updated runbook'] },
      ],
    })
  }
  return Buffer.from(
    'Operations working note\nUpdated: 14 Oct 2026\nOwner: Platform Operations\nStatus: In review\nReference: OPS-' + (4820 + index) + '\n',
    'utf8'
  )
}

function buildArchive(asset, preview) {
  const entries = preview.entries || []
  return makeZip(entries.map((name, index) => ({
    name,
    data: archiveEntry(name, index, asset.workspace_type === 'DECOY' ? 'decoy' : 'normal'),
  })))
}

function buildDownloadArtifact(asset, preview) {
  if (!asset || !preview) throw new Error('Asset and preview are required to build a download')
  let buffer
  if (asset.type === 'PDF') buffer = buildPdf(asset, preview)
  else if (asset.type === 'SPREADSHEET') buffer = buildXlsx(asset, preview)
  else if (asset.type === 'DOCX') buffer = buildDocx(asset, preview)
  else if (asset.type === 'PPTX') buffer = buildPptx(asset, preview)
  else if (asset.type === 'TEXT') buffer = Buffer.from(preview.content || '', 'utf8')
  else if (asset.type === 'ARCHIVE') buffer = buildArchive(asset, preview)
  else throw new Error('Unsupported downloadable file type: ' + asset.type)
  return {
    filename: asset.name,
    contentType: MIME_TYPES[asset.type],
    sizeBytes: buffer.length,
    contentBase64: buffer.toString('base64'),
  }
}

function getContentType(type) {
  return MIME_TYPES[type] || 'application/octet-stream'
}

module.exports = {
  buildDownloadArtifact,
  getContentType,
  makeZip,
  buildPdf,
  buildXlsx,
  buildDocx,
  buildPptx,
}
