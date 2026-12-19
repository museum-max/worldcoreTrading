import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { TradeOrder, UserNft } from '../types/index.ts';
import { ClaimedRewardRecord, PortfolioExportAccountMeta } from './csvExport.ts';

export interface PdfExportResult {
  filename: string;
  rowCount: number;
  pageCount: number;
}

function formatShortHash(val?: string | null): string {
  if (!val) return '—';
  if (val.length <= 14) return val;
  return `${val.slice(0, 8)}...${val.slice(-6)}`;
}

/**
 * Generates and downloads a branded institutional PDF statement of the user's
 * filtered paper trading executions and optional CT rewards / NFT acquisitions.
 */
export function exportTransactionHistoryPdf(options: {
  orders: TradeOrder[];
  rewards?: ClaimedRewardRecord[];
  nfts?: UserNft[];
  ctPriceUsd?: number;
  account?: PortfolioExportAccountMeta;
  filterSummary?: string;
}): PdfExportResult {
  const { orders, rewards = [], nfts = [], ctPriceUsd = 1.84, account, filterSummary } = options;

  const now = new Date();
  const nowIso = now.toISOString();
  const dateStamp = nowIso.slice(0, 10);

  // Landscape A4 gives crisp horizontal room for full trading table columns
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;

  // Header Banner
  doc.setFillColor(7, 9, 14);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(2);
  doc.line(0, 74, pageWidth, 74);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('WORLCORE TRADE', marginX, 31);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('ETHERPULSE INSTITUTIONAL PAPER TRADING & TRANSACTION STATEMENT', marginX, 49);

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`STATEMENT DATE: ${dateStamp}`, pageWidth - marginX, 31, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(`UTC GENERATED: ${nowIso.replace('T', ' ').slice(0, 19)} UTC`, pageWidth - marginX, 49, {
    align: 'right',
  });

  // Account & Filter Metadata Card
  let cursorY = 92;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.8);
  doc.roundedRect(marginX, cursorY, pageWidth - marginX * 2, 56, 6, 6, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('ACCOUNT HOLDER', marginX + 12, cursorY + 16);
  doc.text('LINKED WALLETS', marginX + 260, cursorY + 16);
  doc.text('FILTER SCOPE', marginX + 540, cursorY + 16);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  const accountText = `${account?.accountName || 'Institutional Trader'}${account?.email ? ` (${account.email})` : ''}`;
  doc.text(accountText.slice(0, 44), marginX + 12, cursorY + 31);
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`UID: ${account?.uid || 'Guest Session'}`, marginX + 12, cursorY + 44);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.2);
  doc.text(`EVM: ${formatShortHash(account?.walletAddress)}`, marginX + 260, cursorY + 31);
  doc.text(`TRON: ${formatShortHash(account?.tronAddress)}`, marginX + 260, cursorY + 44);

  const scopeText = (filterSummary || 'All Paper Trading Executions').slice(0, 52);
  doc.text(scopeText, marginX + 540, cursorY + 31);
  doc.setFontSize(7.5);
  doc.setTextColor(180, 83, 9);
  doc.text('Simulated Paper Ledger · Zero Real-Money Risk', marginX + 540, cursorY + 44);

  // Summary KPI Strip
  cursorY += 70;
  let buyVolume = 0;
  let sellVolume = 0;
  let realizedPnl = 0;
  let filledCount = 0;

  for (const ord of orders) {
    const gross = parseFloat(ord.total) || (parseFloat(ord.price) || 0) * (parseFloat(ord.amount) || 0);
    const pnl = parseFloat(ord.pnl || '0') || 0;
    if (ord.side === 'buy') buyVolume += gross;
    else sellVolume += gross;
    realizedPnl += pnl;
    if (ord.status === 'filled') filledCount++;
  }

  const totalTurnover = buyVolume + sellVolume;
  const kpiCards = [
    { label: 'PAPER TRADES', value: `${orders.length} (${filledCount} filled)` },
    { label: 'FILTERED TURNOVER', value: `$${totalTurnover.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
    { label: 'BUY COST BASIS', value: `$${buyVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
    { label: 'SELL PROCEEDS', value: `$${sellVolume.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
    {
      label: 'REPORTED REALIZED PNL',
      value: `${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    },
  ];

  const gap = 10;
  const cardWidth = (pageWidth - marginX * 2 - gap * (kpiCards.length - 1)) / kpiCards.length;
  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + gap);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cursorY, cardWidth, 42, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 10, cursorY + 15);

    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(card.value, x + 10, cursorY + 32);
  });

  cursorY += 58;

  // Section 1: Paper Trading Executions Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Paper Trading & Order Execution Ledger', marginX, cursorY);
  cursorY += 8;

  if (orders.length > 0) {
    const tradeRows = orders.map((ord) => {
      const dt = new Date(ord.createdAt);
      const ts = Number.isNaN(dt.getTime())
        ? String(ord.createdAt || '')
        : dt.toISOString().replace('T', ' ').slice(0, 19);
      const priceNum = parseFloat(ord.price) || 0;
      const totalNum = parseFloat(ord.total) || 0;
      const pnlNum = parseFloat(ord.pnl || '0') || 0;

      return [
        ts,
        ord.symbol,
        ord.side.toUpperCase(),
        ord.type.toUpperCase(),
        `$${priceNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`,
        ord.amount,
        `$${totalNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `${pnlNum >= 0 ? '+' : '-'}$${Math.abs(pnlNum).toFixed(2)}`,
        ord.status.toUpperCase(),
        formatShortHash(ord.ctContractAddress),
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 38 },
      head: [[
        'Timestamp (UTC)',
        'Pair / Symbol',
        'Side',
        'Type',
        'Price (USD)',
        'Amount',
        'Total (USD)',
        'PnL (USD)',
        'Status',
        'CT Contract',
      ]],
      body: tradeRows,
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 5,
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.4,
      },
      headStyles: {
        fillColor: [13, 18, 29],
        textColor: [212, 175, 55],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 96 },
        2: { halign: 'center', fontStyle: 'bold' },
        3: { halign: 'center' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'center', fontStyle: 'bold' },
        9: { cellWidth: 86 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 2) {
          const val = String(data.cell.raw || '').toUpperCase();
          data.cell.styles.textColor = val === 'BUY' ? [5, 150, 105] : [225, 29, 72];
        }
        if (data.section === 'body' && data.column.index === 8) {
          const val = String(data.cell.raw || '').toUpperCase();
          if (val === 'FILLED') data.cell.styles.textColor = [5, 150, 105];
          else if (val === 'CANCELLED') data.cell.styles.textColor = [225, 29, 72];
          else data.cell.styles.textColor = [217, 119, 6];
        }
      },
    });
    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY) + 20;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No simulated trade executions match the active filter criteria.', marginX, cursorY + 14);
    cursorY += 34;
  }

  // Section 2: Rewards & NFT Acquisitions (if included)
  const extraRows: Array<Array<string>> = [];
  for (const rw of rewards) {
    const dt = rw.claimedAt ? new Date(rw.claimedAt) : now;
    const ts = Number.isNaN(dt.getTime()) ? nowIso.slice(0, 19) : dt.toISOString().replace('T', ' ').slice(0, 19);
    const ctNum = parseFloat(String(rw.ctReward).replace(/[^\d.-]/g, '')) || 0;
    const usdEst = (ctNum * ctPriceUsd).toFixed(2);
    extraRows.push([
      ts,
      'CT REWARD',
      rw.campaignKey,
      `${rw.ctReward} (+${rw.points} pts)`,
      `$${usdEst}`,
      'CREDITED',
    ]);
  }
  for (const nft of nfts) {
    const dt = nft.acquiredAt ? new Date(nft.acquiredAt) : now;
    const ts = Number.isNaN(dt.getTime()) ? nowIso.slice(0, 19) : dt.toISOString().replace('T', ' ').slice(0, 19);
    extraRows.push([
      ts,
      'NFT RELIC',
      `${nft.name} (#${nft.tokenId})`,
      `${nft.pricePaid} (${nft.currency})`,
      nft.rarity,
      'CONFIRMED',
    ]);
  }

  if (extraRows.length > 0) {
    if (cursorY > pageHeight - 110) {
      doc.addPage();
      cursorY = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. CoreToken (CT) Rewards & Sovereign NFT Acquisitions', marginX, cursorY);

    autoTable(doc, {
      startY: cursorY + 8,
      margin: { left: marginX, right: marginX, bottom: 38 },
      head: [['Timestamp (UTC)', 'Category', 'Asset / Campaign', 'Quantity / Paid', 'Est. Value / Rarity', 'Status']],
      body: extraRows,
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 5,
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.4,
      },
      headStyles: {
        fillColor: [13, 18, 29],
        textColor: [212, 175, 55],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });
  }

  // Page numbers & audit footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 28, pageWidth - marginX, pageHeight - 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'WORLCORE TRADE · Paper trading & ecosystem utility statement (simulated balances, not financial or tax advice).',
      marginX,
      pageHeight - 14
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 14, { align: 'right' });
  }

  const filename = `worlcore_trading_history_${dateStamp}.pdf`;
  doc.save(filename);

  return {
    filename,
    rowCount: orders.length + extraRows.length,
    pageCount: totalPages,
  };
}
