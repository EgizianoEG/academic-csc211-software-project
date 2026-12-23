/** Builds downloadable PDF financial reports from report summaries. */

import PDFDocument from 'pdfkit';
import { Money } from '../../domain/Money.js';

function toMajor(amount, currency = '') {
  if (amount === undefined || amount === null) {
    return currency ? `0.00 ${currency}` : '0.00';
  }
  const money =
    amount instanceof Money ? amount : Money.fromMinorUnitsString(String(amount));
  const formatted = money.toDecimalString();
  return currency ? `${formatted} ${currency}` : formatted;
}

function toMinorBigInt(amount) {
  if (amount instanceof Money) {
    return amount.minorUnits;
  }
  return BigInt(String(amount || '0'));
}

function formatPeriodLabel(reportData) {
  if (reportData.periodLabel) {
    return String(reportData.periodLabel);
  }
  if (reportData.month !== undefined && reportData.month !== null && reportData.year) {
    const mm = String(reportData.month).padStart(2, '0');
    return `Monthly Report (${reportData.year}-${mm})`;
  }
  if (reportData.year) {
    return `Yearly Report (${reportData.year})`;
  }
  return 'Financial Summary Report';
}

export class PdfExporter {
  /**
   * Generate a multi-section PDF financial report using pdfkit.
   * @param {object} reportData
   * @returns {Promise<Buffer>}
   */
  async toPdfBuffer(reportData = {}) {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const currency = reportData.currency || '';
      const periodTitle = formatPeriodLabel(reportData);

      // Header
      doc
        .fillColor('#0F5132')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('Netleft Financial Report', { align: 'left' });

      doc
        .moveDown(0.25)
        .fillColor('#475569')
        .fontSize(11)
        .font('Helvetica')
        .text(`${periodTitle}${currency ? ` | Currency: ${currency}` : ''}`);

      doc
        .moveDown(0.75)
        .strokeColor('#CBD5E1')
        .lineWidth(1)
        .moveTo(48, doc.y)
        .lineTo(547, doc.y)
        .stroke();

      // Summary Totals Section
      doc.moveDown(0.75);
      doc
        .fillColor('#0F172A')
        .fontSize(13)
        .font('Helvetica-Bold')
        .text('Summary Totals');

      doc.moveDown(0.4);
      const summaryStartY = doc.y;
      const boxWidth = 158;
      const boxGap = 12;

      const summaryCards = [
        { label: 'Total Income', value: toMajor(reportData.totalIncome, currency), color: '#0F5132' },
        { label: 'Total Expenses', value: toMajor(reportData.totalExpenses, currency), color: '#991B1B' },
        { label: 'Net Cashflow', value: toMajor(reportData.netAmount, currency), color: '#1E293B' }
      ];

      summaryCards.forEach((card, index) => {
        const x = 48 + index * (boxWidth + boxGap);
        doc
          .save()
          .roundedRect(x, summaryStartY, boxWidth, 54, 4)
          .fillAndStroke('#F8FAFC', '#CBD5E1')
          .restore();

        doc
          .fillColor('#475569')
          .fontSize(9)
          .font('Helvetica')
          .text(card.label, x + 10, summaryStartY + 10, { width: boxWidth - 20 });

        doc
          .fillColor(card.color)
          .fontSize(12)
          .font('Helvetica-Bold')
          .text(card.value, x + 10, summaryStartY + 26, { width: boxWidth - 20 });
      });

      doc.y = summaryStartY + 72;

      // Category Breakdown Table
      const categories = Array.isArray(reportData.expensesByCategory)
        ? reportData.expensesByCategory
        : [];

      doc
        .fillColor('#0F172A')
        .fontSize(13)
        .font('Helvetica-Bold')
        .text('Expenses by Category', 48);

      doc.moveDown(0.4);

      if (categories.length === 0 || reportData.hasData === false) {
        doc
          .fillColor('#475569')
          .fontSize(10)
          .font('Helvetica')
          .text('No actual expenses recorded for the selected period and accounts.', 48);
      } else {
        // Table Header
        const tableTop = doc.y;
        doc
          .save()
          .rect(48, tableTop, 499, 22)
          .fill('#1E293B')
          .restore();

        doc
          .fillColor('#FFFFFF')
          .fontSize(9)
          .font('Helvetica-Bold')
          .text('Category', 56, tableTop + 6, { width: 220 })
          .text('Amount', 280, tableTop + 6, { width: 150, align: 'right' })
          .text('% of Total', 440, tableTop + 6, { width: 95, align: 'right' });

        let rowY = tableTop + 22;
        categories.forEach((cat, idx) => {
          if (rowY > 740) {
            doc.addPage();
            rowY = 48;
          }

          if (idx % 2 === 1) {
            doc.save().rect(48, rowY, 499, 20).fill('#F8FAFC').restore();
          }

          const pct =
            cat.percentOfTotal !== undefined ? `${Number(cat.percentOfTotal).toFixed(1)}%` : '0.0%';

          doc
            .fillColor('#0F172A')
            .fontSize(9)
            .font('Helvetica')
            .text(String(cat.categoryName || 'Uncategorized'), 56, rowY + 5, { width: 220 })
            .text(toMajor(cat.totalAmount, currency), 280, rowY + 5, { width: 150, align: 'right' })
            .text(pct, 440, rowY + 5, { width: 95, align: 'right' });

          rowY += 20;
        });

        doc.y = rowY + 18;

        // Horizontal Bar Chart Visualization
        if (doc.y > 620) {
          doc.addPage();
        }

        doc
          .fillColor('#0F172A')
          .fontSize(13)
          .font('Helvetica-Bold')
          .text('Category Spending Breakdown (Visual)', 48);

        doc.moveDown(0.5);

        const topCats = categories.slice(0, 8);
        let maxMinor = 1n;
        for (const cat of topCats) {
          const val = toMinorBigInt(cat.totalAmount);
          if (val > maxMinor) {
            maxMinor = val;
          }
        }

        const labelX = 48;
        const barX = 185;
        const maxBarWidth = 250;
        let chartY = doc.y;

        for (const cat of topCats) {
          if (chartY > 750) {
            doc.addPage();
            chartY = 48;
          }
          const val = toMinorBigInt(cat.totalAmount);
          const ratio = maxMinor > 0n ? Number((val * 1000n) / maxMinor) / 1000 : 0;
          const barWidth = Math.max(2, Math.round(ratio * maxBarWidth));

          doc
            .fillColor('#0F172A')
            .fontSize(9)
            .font('Helvetica')
            .text(String(cat.categoryName || 'Other'), labelX, chartY + 3, {
              width: 130,
              ellipsis: true
            });

          doc
            .save()
            .rect(barX, chartY + 2, maxBarWidth, 12)
            .fill('#E2E8F0')
            .restore();

          doc
            .save()
            .rect(barX, chartY + 2, barWidth, 12)
            .fill('#0F5132')
            .restore();

          doc
            .fillColor('#475569')
            .fontSize(9)
            .font('Helvetica')
            .text(toMajor(cat.totalAmount, currency), barX + maxBarWidth + 8, chartY + 3, {
              width: 100,
              align: 'right'
            });

          chartY += 22;
        }
      }

      doc.end();
    });
  }
}

export default PdfExporter;
