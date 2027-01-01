/**
 * js/reports/pdfExport.js
 * Client-side PDF & CSV exporter.
 * Supports true SEPARATE PDF FILE downloads per employee via jsPDF + autoTable,
 * plus clean print-window fallback for combined review/printing.
 */
window.PdfExport = {
  safeName(str) {
    return String(str || 'Report').replace(/[^a-zA-Z0-9_\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80);
  },

  /**
   * Generates and immediately downloads a standalone PDF file using jsPDF + autoTable.
   * Each call produces its OWN separate .pdf file.
   */
  downloadEmployeePDF({ filename, title, subtitle, tables, summaryLines, landscape = false }) {
    const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDFCtor) {
      window.Fmt.toast('PDF library not loaded yet — check internet or use Print Preview.', true);
      return false;
    }

    const doc = new jsPDFCtor({
      orientation: landscape ? 'landscape' : 'portrait',
      unit: 'pt',
      format: 'a4'
    });

    const pageW = doc.internal.pageSize.getWidth();
    doc.setFontSize(14);
    doc.setTextColor(46, 139, 87);
    doc.text(String(title || 'Report'), 32, 36);

    doc.setFontSize(9);
    doc.setTextColor(93, 112, 107);
    if (subtitle) doc.text(String(subtitle), 32, 52);

    let y = subtitle ? 68 : 54;

    (tables || []).forEach(tbl => {
      if (tbl.heading) {
        doc.setFontSize(10.5);
        doc.setTextColor(30, 123, 184);
        doc.text(String(tbl.heading), 32, y);
        y += 8;
      }
      doc.autoTable({
        startY: y,
        head: tbl.head ? [tbl.head] : undefined,
        body: tbl.body || [],
        foot: tbl.foot ? [tbl.foot] : undefined,
        theme: 'grid',
        margin: { left: 32, right: 32 },
        styles: { fontSize: 8.2, cellPadding: 4, lineColor: [203, 215, 211], lineWidth: 0.5 },
        headStyles: { fillColor: [230, 244, 234], textColor: [31, 45, 42], fontStyle: 'bold' },
        footStyles: { fillColor: [241, 245, 249], textColor: [31, 45, 42], fontStyle: 'bold' },
        didDrawCell: function (data) {
          if (data.section !== 'body' || !tbl.cellLinks) return;
          const rowLinks = tbl.cellLinks[data.row.index];
          const links = rowLinks && rowLinks[data.column.index];
          if (!links || !links.length) return;
          if (links.length === 1 && links[0].url) {
            // Single doc: whole remarks cell is clickable (like Ctrl+K on the remark)
            doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url: links[0].url });
          } else {
            // Multiple docs: split clickable areas vertically per line in cell
            const lines = Array.isArray(data.cell.text) ? data.cell.text : [String(data.cell.text || '')];
            const usable = links.filter(l => l && l.url);
            const bandH = data.cell.height / Math.max(usable.length, 1);
            usable.forEach((lk, li) => {
              doc.link(data.cell.x, data.cell.y + li * bandH, data.cell.width, bandH, { url: lk.url });
            });
            void lines;
          }
        }
      });
      y = doc.lastAutoTable.finalY + 14;
    });

    if (summaryLines && summaryLines.length) {
      if (y + summaryLines.length * 14 + 40 > doc.internal.pageSize.getHeight()) {
        doc.addPage();
        y = 36;
      }
      doc.setFillColor(230, 243, 251);
      doc.setDrawColor(180, 216, 239);
      const boxH = summaryLines.length * 14 + 26;
      doc.roundedRect(32, y, Math.min(340, pageW - 64), boxH, 4, 4, 'FD');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 123, 184);
      doc.text('Total Hours Calculation Summary', 42, y + 16);
      doc.setFontSize(8.5);
      doc.setTextColor(31, 45, 42);
      summaryLines.forEach((line, idx) => {
        const ly = y + 32 + idx * 14;
        doc.text(String(line.label), 42, ly);
        doc.text(String(line.value), Math.min(362, pageW - 42), ly, { align: 'right' });
      });
      y += boxH + 18;
    }

    // PaperlessGo signature footer
    const footY = Math.max(y + 18, doc.internal.pageSize.getHeight() - 56);
    doc.setFontSize(9);
    doc.setTextColor(22, 163, 74);
    doc.text('PaperlessGo', 32, footY - 12);
    doc.setDrawColor(156, 163, 175);
    const sigW = (pageW - 96) / 3;
    ['Prepared by', 'Checked by', 'Approved by'].forEach((label, i) => {
      const sx = 32 + i * (sigW + 16);
      doc.line(sx, footY + 6, sx + sigW, footY + 6);
      doc.setFontSize(8);
      doc.setTextColor(93, 112, 107);
      doc.text(label, sx + sigW / 2, footY + 18, { align: 'center' });
    });

    const outName = (filename || 'Report').endsWith('.pdf') ? filename : `${filename}.pdf`;
    doc.save(outName);
    return true;
  },

  openPrintDocument(title, htmlContent, landscape = false) {
    const win = window.open('', '_blank', 'width=1024,height=760');
    if (!win) {
      window.Fmt.toast('Popup blocked — allow popups to print/save PDF.', true);
      return;
    }
    win.document.write(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${window.Fmt.esc(title)}</title>
<style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1f2d2a; font-size: 11px; }
  h1 { margin: 0 0 2px; font-size: 16px; color: #2e8b57; }
  h2 { margin: 12px 0 6px; font-size: 13px; color: #1e7bb8; }
  .meta { color: #5d706b; margin-bottom: 10px; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #dce5e2; padding: 4px 6px; text-align: left; }
  th, th.num { background: #e6f4ea; font-weight: 700; text-align: center; }
  .num { text-align: right; }
  .calc-box { margin-top: 12px; border: 1px solid #b4d8ef; background: #e6f3fb; padding: 10px 12px; width: 360px; border-radius: 6px; }
  .calc-row { display: flex; justify-content: space-between; padding: 2px 0; }
  .calc-total { border-top: 1px solid #8fc3e6; margin-top: 4px; padding-top: 4px; font-weight: 700; }
  @media print { .no-print { display: none; } }
</style></head><body>
  <div class="no-print" style="margin-bottom:10px;text-align:right;">
    <button onclick="window.print()" style="padding:6px 14px;background:#2e8b57;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Print / Save as PDF</button>
  </div>
  ${htmlContent}
</body></html>`);
    win.document.close();
  },

  downloadCSV(filename, headers, rows) {
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
};
