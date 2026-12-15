// src/lib/pdfReport.ts
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { OrderRecord, OrganizationRecord, ReportRecord } from '../types/bongo';

interface PdfReportInput {
  order: OrderRecord;
  report: ReportRecord;
  organization: OrganizationRecord | null;
}

export async function generateClinicalReportPdf({ order, report, organization }: PdfReportInput): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let y = 16;

  // Header band (Bongo IQ Navy + Organization Letterhead)
  doc.setFillColor(6, 30, 48);
  doc.rect(0, 0, pageWidth, 30, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(organization?.letterheadTitle || organization?.name || 'BONGO IQ RADIOLOGY PLATFORM', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(200, 224, 240);
  doc.text(
    organization?.letterheadSubtitle ||
      `Radiology & Neuroimaging Reporting Center · Contact: +91 ${organization?.phone || '9002413094'}`,
    margin,
    19,
  );
  doc.text(`Powered by Bongo IQ · Owner: Srikrishna bar · Ph: 9002413094`, margin, 24.5);

  // Verification badge right side
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 170, 0);
  doc.text(report.status.toUpperCase(), pageWidth - margin, 13, { align: 'right' });
  doc.setTextColor(0, 217, 245);
  doc.setFontSize(8);
  doc.text(`Version v${report.version}`, pageWidth - margin, 18.5, { align: 'right' });
  if (report.verificationHash) {
    doc.setTextColor(220, 235, 245);
    doc.text(`Verify: ${report.verificationHash}`, pageWidth - margin, 24, { align: 'right' });
  }

  y = 37;

  // Patient & Study Metadata Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 26, 2, 2, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);

  const leftColX = margin + 4;
  const rightColX = pageWidth / 2 + 4;

  const drawKv = (x: number, rowY: number, label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}:`, x, rowY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(val || '—', x + 28, rowY);
  };

  drawKv(leftColX, y + 6, 'Patient Name', order.patientName);
  drawKv(leftColX, y + 12, 'Patient ID', order.patientCode);
  drawKv(leftColX, y + 18, 'Age / Sex', `${order.patientAge} Y / ${order.patientSex}`);
  drawKv(leftColX, y + 23.5, 'Ref. Physician', order.referringPhysician || 'Self / Clinical Referral');

  drawKv(rightColX, y + 6, 'Accession No', order.accessionNumber);
  drawKv(rightColX, y + 12, 'Modality', `${order.modality} · ${order.bodyPart}`);
  drawKv(rightColX, y + 18, 'Study Date', new Date(order.studyDate).toLocaleString('en-IN'));
  drawKv(
    rightColX,
    y + 23.5,
    'Reported On',
    report.signedAt ? new Date(report.signedAt).toLocaleString('en-IN') : 'Draft / Unverified',
  );

  y += 34;

  // Study Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(6, 30, 48);
  doc.text(order.studyDescription.toUpperCase(), margin, y);
  doc.setDrawColor(8, 124, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  y += 9;

  // Critical finding banner if flagged
  if (report.criticalFinding) {
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(239, 68, 68);
    doc.roundedRect(margin, y - 3, pageWidth - margin * 2, 13, 1.5, 1.5, 'FD');
    doc.setTextColor(185, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('CRITICAL FINDING ALERT COMMUNICATED', margin + 3, y + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      report.criticalFindingNote || `Acknowledged by ${report.criticalAcknowledgedBy || 'Referring Clinician'}`,
      margin + 3,
      y + 7,
    );
    y += 16;
  }

  const addSection = (title: string, body: string, highlight = false) => {
    if (!body.trim()) return;
    if (y > pageHeight - 48) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(6, 30, 48);
    doc.text(title, margin, y);
    y += 5;

    doc.setFont('helvetica', highlight ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(body.trim(), pageWidth - margin * 2 - (highlight ? 6 : 0));

    if (highlight) {
      const boxH = lines.length * 4.8 + 5;
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(147, 197, 253);
      doc.roundedRect(margin, y - 3.5, pageWidth - margin * 2, boxH, 1.5, 1.5, 'FD');
      doc.text(lines, margin + 3, y + 1);
      y += boxH + 4;
    } else {
      doc.text(lines, margin, y);
      y += lines.length * 4.8 + 5;
    }
  };

  addSection('CLINICAL INFORMATION & INDICATION', [report.clinicalInfo, report.indication].filter(Boolean).join('\n'));
  addSection('TECHNIQUE', report.technique);
  addSection('COMPARISON', report.comparison);
  addSection('FINDINGS', report.findings);
  addSection('IMPRESSION', report.impression, true);
  addSection('RECOMMENDATIONS', report.recommendations);

  // Signature + Verification QR Code block
  if (y > pageHeight - 52) {
    doc.addPage();
    y = 24;
  }

  const sigY = Math.max(y + 6, pageHeight - 50);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, sigY - 3, pageWidth - margin, sigY - 3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(6, 30, 48);
  doc.text(report.signedByName || 'Pending Radiologist Signature', margin, sigY + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(report.signedByCredentials || 'Bongo IQ Reporting Radiologist', margin, sigY + 9);
  doc.text(
    `Electronically signed: ${report.signedAt ? new Date(report.signedAt).toLocaleString('en-IN') : 'Not yet finalized'}`,
    margin,
    sigY + 14,
  );

  // Generate verification QR code
  try {
    const verifyPayload = `BONGO-IQ|ACC:${order.accessionNumber}|VER:v${report.version}|HASH:${report.verificationHash || 'DRAFT'}|STATUS:${report.status}`;
    const qrDataUrl = await QRCode.toDataURL(verifyPayload, { margin: 1, width: 120 });
    doc.addImage(qrDataUrl, 'PNG', pageWidth - margin - 22, sigY, 20, 20);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Verify Report', pageWidth - margin - 12, sigY + 23, { align: 'center' });
  } catch {
    // QR generation optional fallback
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Bongo IQ v1.0.0 · Owner: Srikrishna bar · Ph: 9002413094 · Clinical use prohibited until validation completes.',
      margin,
      pageHeight - 8,
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  doc.save(`BongoIQ_Report_${order.accessionNumber}_v${report.version}.pdf`);
}
