import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  PricingCalculationRecord,
  TransitItemRecord,
  HistoryStatus,
  TransitType,
  formatKz,
  formatPercent,
  formatRecordDate,
  sanitizeExternalUrl,
} from "./pricingCalculatorEngine";

function safeFilename(name: string): string {
  return (name || "calculo")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "calculo";
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes(";")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    "\uFEFF" +
    [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 1. Ficha Técnica Individual (PDF Retrato com 3 tabelas organizadas e link clicável)
 */
export function exportTechnicalSheetPDF(
  item: {
    productName: string;
    productUrl: string;
    quantity: number;
    weightKg: number;
    purchaseMode: string;
    unitPrice: number;
    totalPurchasePrice: number;
    shipping: number;
    taxes: number;
    marketingValue: number;
    marketingMode: string;
    marketingPerUnit: number;
    marketingTotal: number;
    deliveryFee: number;
    pricingMode: string;
    effectiveMarkup: number;
    totalPurchaseOnly: number;
    totalPurchase: number;
    unitCostBase: number;
    unitCostWithMarketing: number;
    unitCostTotal: number;
    salePrice: number;
    totalSales: number;
    netProfit: number;
    netProfitPerUnit: number;
    totalExpenses: number;
    roiPercentage: number;
    realMarginPercentage: number;
    statusLabel?: string;
    expectedArrivalDate?: string;
    arrivedAt?: string;
  }
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const safeUrl = sanitizeExternalUrl(item.productUrl);

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, "F");
  doc.setFillColor(124, 58, 237);
  doc.rect(0, 32, pageWidth, 2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("FICHA TÉCNICA DE PRECIFICAÇÃO", 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Artigo: ${item.productName || "Sem Nome"}   |   Emitido em: ${new Date().toLocaleDateString("pt-AO")}`,
    14,
    23
  );
  if (item.statusLabel) {
    doc.text(`Estado: ${item.statusLabel}`, 14, 28.5);
  }

  let currentY = 42;

  // Clickable Product Link Box (if URL exists)
  if (safeUrl) {
    doc.setFillColor(245, 243, 255);
    doc.setDrawColor(196, 181, 253);
    doc.roundedRect(14, currentY - 3, pageWidth - 28, 12, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(91, 33, 182);
    doc.text("LINK DO FORNECEDOR / PRODUTO (CLICÁVEL):", 17, currentY + 2);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(37, 99, 235);
    const displayUrl = safeUrl.length > 85 ? `${safeUrl.slice(0, 82)}...` : safeUrl;
    doc.textWithLink(displayUrl, 17, currentY + 6.8, { url: safeUrl });
    currentY += 15;
  }

  const effectiveUnitSupplier =
    item.purchaseMode === "total"
      ? item.quantity > 0
        ? item.totalPurchasePrice / item.quantity
        : 0
      : item.unitPrice;

  // Tabela 1: Custos de Aquisição e Importação
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("1. Custos de Aquisição e Importação", 14, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    head: [["Componente", "Detalhe / Modo", "Valor (Kz)"]],
    body: [
      ["Quantidade do Lote", "Unidades consideradas", `${item.quantity} un`],
      ["Peso Total", "Peso registado", item.weightKg > 0 ? `${item.weightKg} kg` : "Não informado"],
      [
        "Compra Fornecedor",
        item.purchaseMode === "total" ? "Modo Total da Compra" : "Modo Por Unidade",
        `${formatKz(item.totalPurchaseOnly)} (${formatKz(effectiveUnitSupplier)}/un)`,
      ],
      ["Frete / Envio Total", "Transporte internacional/nacional", formatKz(item.shipping)],
      ["Taxas / Desembaraço", "Alfândega e encargos", formatKz(item.taxes)],
      ["Total de Compra", "Fornecedor + Frete + Taxas", formatKz(item.totalPurchase)],
      ["Custo Base por Unidade", "Total de Compra / Quantidade", formatKz(item.unitCostBase)],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: { 2: { halign: "right", fontStyle: "bold" } },
    margin: { left: 14, right: 14 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 9;

  // Tabela 2: Despesas Operacionais e Marketing
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Despesas Operacionais e Marketing", 14, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    head: [["Despesa", "Critério", "Total / Unitário"]],
    body: [
      [
        "Marketing / Tráfego",
        item.marketingMode === "unit" ? "Por Unidade" : "Por Campanha",
        `${formatKz(item.marketingTotal)} (${formatKz(item.marketingPerUnit)}/un)`,
      ],
      [
        "Custo c/ Marketing (Un.)",
        "Base + Marketing por Unidade",
        formatKz(item.unitCostWithMarketing),
      ],
      [
        "Taxa de Entrega / Estafeta",
        "Soma-se ao preço sem markup",
        `${formatKz(item.deliveryFee * item.quantity)} (${formatKz(item.deliveryFee)}/un)`,
      ],
      ["Custo Total por Unidade", "Base + Mkt + Entrega", formatKz(item.unitCostTotal)],
      ["Investimento Total (Despesas)", "Compra + Mkt + Entregas", formatKz(item.totalExpenses)],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: { 2: { halign: "right", fontStyle: "bold" } },
    margin: { left: 14, right: 14 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 9;

  // Tabela 3: Precificação e Rentabilidade Real
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("3. Precificação e Rentabilidade Real", 14, currentY);

  autoTable(doc, {
    startY: currentY + 2.5,
    head: [["Indicador", "Estratégia / Regra", "Resultado"]],
    body: [
      [
        "Modo de Precificação",
        item.pricingMode === "fixed" ? "Preço Fixo Definido" : "Por Markup (%)",
        `Markup Efetivo: ${formatPercent(item.effectiveMarkup)}`,
      ],
      ["Preço de Venda Recomendado", "Por unidade ao cliente final", formatKz(item.salePrice)],
      ["Faturamento Bruto Previsto", `${item.quantity} un × Preço de Venda`, formatKz(item.totalSales)],
      ["Lucro Líquido por Unidade", "Líquido após todos os custos", formatKz(item.netProfitPerUnit)],
      ["Lucro Líquido Real Total", "Faturamento - Compra - Mkt - Entregas", formatKz(item.netProfit)],
      ["Margem Líquida Real", "Lucro Líquido / Faturamento", formatPercent(item.realMarginPercentage)],
      ["Retorno sobre Investimento (ROI)", "Lucro Líquido / Investimento Total", formatPercent(item.roiPercentage)],
    ],
    theme: "grid",
    headStyles: { fillColor: [124, 58, 237], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: { 2: { halign: "right", fontStyle: "bold" } },
    margin: { left: 14, right: 14 },
  });

  if (item.expectedArrivalDate || item.arrivedAt) {
    const finalY = (doc as any).lastAutoTable.finalY + 8;
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const notes: string[] = [];
    if (item.expectedArrivalDate) notes.push(`Previsão de chegada: ${item.expectedArrivalDate}`);
    if (item.arrivedAt) notes.push(`Chegada confirmada em: ${item.arrivedAt}`);
    doc.text(notes.join("   |   "), 14, finalY);
  }

  doc.save(`ficha-tecnica-${safeFilename(item.productName)}.pdf`);
}

/**
 * 2. PDF da Lista do Histórico / Qualificados / Arquivados (Paisagem com link clicável por linha)
 */
export function exportCalculationsListPDF(
  records: PricingCalculationRecord[],
  tabStatus: HistoryStatus
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  const headerMeta =
    tabStatus === "qualified"
      ? { title: "PRODUTOS QUALIFICADOS & APROVADOS", rgb: [22, 163, 74] as [number, number, number] }
      : tabStatus === "archived"
        ? { title: "CÁLCULOS ARQUIVADOS", rgb: [217, 119, 6] as [number, number, number] }
        : { title: "HISTÓRICO DE PRECIFICAÇÃO", rgb: [124, 58, 237] as [number, number, number] };

  // Colored header
  doc.setFillColor(headerMeta.rgb[0], headerMeta.rgb[1], headerMeta.rgb[2]);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(headerMeta.title, 14, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Relatório gerado em ${new Date().toLocaleDateString("pt-AO")} — Moeda padrão: Kwanza Angolano (Kz)`,
    14,
    18
  );

  // Summary metrics
  const totalProducts = records.length;
  const totalUnits = records.reduce((acc, r) => acc + (r.quantity || 0), 0);
  const totalInvestment = records.reduce((acc, r) => acc + (r.totalExpenses || 0), 0);
  const totalRevenue = records.reduce((acc, r) => acc + (r.totalSales || 0), 0);
  const totalNetProfit = records.reduce((acc, r) => acc + (r.netProfit || 0), 0);
  const avgMargin =
    records.length > 0
      ? records.reduce((acc, r) => acc + (r.realMarginPercentage || 0), 0) / records.length
      : 0;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 28, pageWidth - 28, 17, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(
    `Produtos: ${totalProducts} (${totalUnits} un)   |   Investimento Total: ${formatKz(totalInvestment)}   |   Faturamento Est.: ${formatKz(totalRevenue)}   |   Lucro Líquido Est.: ${formatKz(totalNetProfit)}   |   Margem Média: ${formatPercent(avgMargin)}`,
    18,
    38
  );

  const linkColumnIndex = 8;
  const tableRows = records.map((r) => [
    r.productName,
    `${r.quantity} un`,
    formatKz(r.unitCostTotal),
    formatKz(r.salePrice),
    formatKz(r.totalPurchase),
    formatKz(r.netProfit),
    formatPercent(r.realMarginPercentage),
    formatRecordDate(r.createdAt, r.createdAtIso),
    sanitizeExternalUrl(r.productUrl) ? "Abrir Produto" : "—",
  ]);

  autoTable(doc, {
    startY: 50,
    head: [
      [
        "Produto / Artigo",
        "Qtd",
        "Custo Un. Total",
        "Preço Venda",
        "Total Compra",
        "Lucro Real",
        "Margem %",
        "Data",
        "Fornecedor",
      ],
    ],
    body: tableRows,
    theme: "striped",
    headStyles: {
      fillColor: headerMeta.rgb,
      textColor: 255,
      fontSize: 8.5,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59], cellPadding: 2.5 },
    columnStyles: {
      1: { halign: "center" },
      2: { halign: "right" },
      3: { halign: "right", fontStyle: "bold" },
      4: { halign: "right" },
      5: { halign: "right", fontStyle: "bold" },
      6: { halign: "right" },
      7: { halign: "center" },
      8: { halign: "center", textColor: [37, 99, 235], fontStyle: "bold" },
    },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === linkColumnIndex) {
        const rec = records[data.row.index];
        const url = rec ? sanitizeExternalUrl(rec.productUrl) : "";
        if (url) {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url });
        }
      }
    },
    margin: { left: 14, right: 14 },
  });

  doc.save(`precificacao-${tabStatus}-${new Date().toISOString().slice(0, 10)}.pdf`);
}

/**
 * 3. CSV Completo de Histórico / Qualificados / Arquivados
 */
export function exportCalculationsCSV(
  records: PricingCalculationRecord[],
  tabStatus: HistoryStatus
) {
  const headers = [
    "ID",
    "Produto",
    "Estado",
    "Link Fornecedor",
    "Quantidade",
    "Peso (kg)",
    "Modo Compra",
    "Preço Compra Unitário (Kz)",
    "Preço Compra Total Lote (Kz)",
    "Frete (Kz)",
    "Taxas / Desembaraço (Kz)",
    "Total Compra (Kz)",
    "Custo Base Unitário (Kz)",
    "Modo Marketing",
    "Marketing Unitário (Kz)",
    "Marketing Total (Kz)",
    "Taxa Entrega Unitária (Kz)",
    "Custo Total Unitário (Kz)",
    "Modo Precificação",
    "Markup Efetivo (%)",
    "Preço Venda (Kz)",
    "Faturamento Previsto (Kz)",
    "Investimento Total (Kz)",
    "Lucro Líquido Unitário (Kz)",
    "Lucro Líquido Total (Kz)",
    "Margem Líquida (%)",
    "ROI (%)",
    "Data Registo",
  ];

  const rows = records.map((r) => [
    r.id,
    r.productName,
    r.historyStatus === "qualified"
      ? "Qualificado"
      : r.historyStatus === "archived"
        ? "Arquivado"
        : "Ativo",
    r.productUrl || "",
    r.quantity,
    r.weightKg,
    r.purchaseMode === "total" ? "Total da Compra" : "Por Unidade",
    r.effectiveUnitPrice.toFixed(2),
    r.totalPurchaseOnly.toFixed(2),
    r.shipping.toFixed(2),
    r.taxes.toFixed(2),
    r.totalPurchase.toFixed(2),
    r.unitCostBase.toFixed(2),
    r.marketingMode === "campaign" ? "Por Campanha" : "Por Unidade",
    r.marketingPerUnit.toFixed(2),
    r.marketingTotal.toFixed(2),
    r.deliveryFee.toFixed(2),
    r.unitCostTotal.toFixed(2),
    r.pricingMode === "fixed" ? "Preço Fixo" : "Markup (%)",
    r.effectiveMarkup.toFixed(2),
    r.salePrice.toFixed(2),
    r.totalSales.toFixed(2),
    r.totalExpenses.toFixed(2),
    r.netProfitPerUnit.toFixed(2),
    r.netProfit.toFixed(2),
    r.realMarginPercentage.toFixed(2),
    r.roiPercentage.toFixed(2),
    formatRecordDate(r.createdAt, r.createdAtIso),
  ]);

  downloadCsvFile(
    `precificacao-${tabStatus}-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    rows
  );
}

/**
 * 4. PDF e CSV de Trânsito (Lotes ou Dispositivos)
 */
export function exportTransitListPDF(items: TransitItemRecord[], type: TransitType) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const isDevice = type === "dispositivo";
  const title = isDevice ? "CONTROLO DE DISPOSITIVOS EM TRÂNSITO" : "CONTROLO DE LOTES EM TRÂNSITO";

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, 14, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Relatório emitido em ${new Date().toLocaleDateString("pt-AO")} — Valores em Kz`, 14, 18);

  const inTransitCount = items.filter((i) => i.status === "em_transito").length;
  const arrivedCount = items.filter((i) => i.status === "chegado").length;
  const totalInvested = items.reduce((acc, i) => acc + (i.totalPurchase || 0), 0);
  const totalSalesEst = items.reduce((acc, i) => acc + (i.totalSales || 0), 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 28, pageWidth - 28, 17, 2, 2, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(
    `Em Trânsito: ${inTransitCount}   |   Chegados / Stock: ${arrivedCount}   |   Investimento Compra: ${formatKz(totalInvested)}   |   Faturamento Previsto: ${formatKz(totalSalesEst)}`,
    18,
    38
  );

  const linkColumnIndex = 8;
  const rows = items.map((i) => [
    i.productName,
    i.status === "chegado" ? "Chegado / Stock" : "Em Trânsito",
    `${i.quantity} un`,
    formatKz(i.unitCostTotal),
    formatKz(i.totalPurchase),
    formatKz(i.salePrice),
    formatKz(i.totalSales),
    i.status === "chegado" && i.arrivedAt
      ? `Chegou: ${i.arrivedAt}`
      : i.expectedArrivalDate || "Sem previsão",
    sanitizeExternalUrl(i.productUrl) ? "Abrir Link" : "—",
  ]);

  autoTable(doc, {
    startY: 50,
    head: [
      [
        "Produto / Equipamento",
        "Estado",
        "Qtd",
        "Custo Un.",
        "Total Compra",
        "Venda Un.",
        "Faturamento Prev.",
        "Previsão / Chegada",
        "Link",
      ],
    ],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [217, 119, 6], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59], cellPadding: 2.5 },
    columnStyles: {
      2: { halign: "center" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right", fontStyle: "bold" },
      8: { halign: "center", textColor: [37, 99, 235], fontStyle: "bold" },
    },
    didDrawCell: (data) => {
      if (data.section === "body" && data.column.index === linkColumnIndex) {
        const item = items[data.row.index];
        const url = item ? sanitizeExternalUrl(item.productUrl) : "";
        if (url) {
          doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url });
        }
      }
    },
    margin: { left: 14, right: 14 },
  });

  doc.save(`transito-${type}-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportTransitCSV(items: TransitItemRecord[], type: TransitType) {
  const headers = [
    "ID",
    "Tipo",
    "Estado",
    "Produto",
    "Link",
    "Quantidade",
    "Custo Unitário Total (Kz)",
    "Total Compra (Kz)",
    "Preço Venda Unitário (Kz)",
    "Faturamento Previsto (Kz)",
    "Lucro Líquido Previsto (Kz)",
    "Margem (%)",
    "Previsão Chegada",
    "Data Chegada",
    "Data Registo",
  ];

  const rows = items.map((i) => [
    i.id,
    i.transitType === "dispositivo" ? "Dispositivo" : "Lote",
    i.status === "chegado" ? "Chegado / Em Stock" : "Em Trânsito",
    i.productName,
    i.productUrl || "",
    i.quantity,
    i.unitCostTotal.toFixed(2),
    i.totalPurchase.toFixed(2),
    i.salePrice.toFixed(2),
    i.totalSales.toFixed(2),
    i.netProfit.toFixed(2),
    i.realMarginPercentage.toFixed(2),
    i.expectedArrivalDate || "",
    i.arrivedAt || "",
    formatRecordDate(i.createdAt, i.createdAtIso),
  ]);

  downloadCsvFile(
    `transito-${type}-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    rows
  );
}
