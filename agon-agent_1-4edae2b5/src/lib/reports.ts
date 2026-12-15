import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadBlob, fmtDateTime } from './utils';
import type { ReportResponse } from './types';

export function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: (string | number)[][]): string {
  return [columns.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\r\n');
}

export function downloadCsv(report: ReportResponse, filename: string): void {
  const bom = '\uFEFF';
  downloadBlob(bom + toCsv(report.columns, report.rows), filename, 'text/csv;charset=utf-8');
}

export function downloadPdf(report: ReportResponse, filename: string): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(14, 28, 54);
  doc.rect(0, 0, 595, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('EVENTORA', 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(190, 200, 225);
  doc.text('Verified report · generated from live database records', 40, 64);
  doc.setTextColor(35, 45, 65);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(String(report.meta.type || 'Report').toUpperCase() + ' REPORT', 40, 124);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 110, 130);
  doc.text(`Rows: ${report.rows.length}    Generated: ${fmtDateTime(String(report.meta.generatedAt || new Date().toISOString()))}`, 40, 142);
  doc.text(`Filter: ${String(report.meta.eventFilter || 'all')}    From: ${String(report.meta.from || 'any')}    To: ${String(report.meta.to || 'any')}`, 40, 156);
  autoTable(doc, {
    startY: 174,
    head: [report.columns],
    body: report.rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)))),
    styles: { fontSize: 7.5, cellPadding: 5, overflow: 'linebreak' },
    headStyles: { fillColor: [84, 84, 212], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 251] },
    margin: { left: 40, right: 40 },
  });
  doc.save(filename);
}
