/**
 * Egyptian Tax Authority (ETA) e-invoice document, built from a posted sales invoice.
 *
 * This produces the JSON document in the ETA e-Invoice structure (documentType I, version 1.0).
 * It is NOT signed with the taxpayer's e-seal and NOT submitted to the ETA portal: those two steps
 * need the company's registered e-invoice credentials and a live connection to the ETA API.
 */
export function einvoicePayload(invoice: any, company: any) {
  const r2 = (n: any) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const issued = new Date(`${invoice.date}T09:00:00Z`).toISOString().replace('Z', '');

  const lines = (invoice.items || []).map((item: any, index: number) => {
    const gross = r2(Number(item.quantity) * Number(item.unitPrice));
    const discount = r2(Number(item.discountAmount || 0) + Number(item.allocatedDiscount || 0));
    return {
      invoiceLineNumber: String(index + 1),
      description: item.description,
      itemType: 'GS1',
      itemCode: item.productId,
      unitType: 'EA',
      quantity: Number(item.quantity),
      unitValue: {
        currencySold: company?.currency || 'EGP',
        amountEGP: Number(item.unitPrice),
      },
      salesTotal: gross,
      discount: { rate: 0, amount: discount },
      netTotal: r2(gross - discount),
      total: r2(Number(item.lineTotal)),
      taxableItems: [
        {
          taxType: 'T1',
          amount: r2(Number(item.taxAmount)),
          subType: 'V009',
          rate: Number(item.taxRate),
        },
      ],
    };
  });

  return {
    issuer: {
      address: {
        branchID: '0',
        country: 'EG',
        governate: company?.governate || '',
        regionCity: company?.city || '',
        street: company?.address || '',
        buildingNumber: '0',
      },
      type: 'B',
      id: company?.taxNumber || '',
      name: company?.legalName || company?.name || '',
    },
    receiver: {
      address: {
        country: 'EG',
        governate: invoice.customer?.governate || '',
        regionCity: invoice.customer?.city || '',
        street: invoice.customer?.address || '',
        buildingNumber: '0',
      },
      type: 'B',
      id: invoice.customer?.taxNumber || '',
      name: invoice.customer?.name || '',
    },
    documentType: 'I',
    documentTypeVersion: '1.0',
    dateTimeIssued: issued,
    taxpayerActivityCode: company?.activityCode || '46201',
    internalID: invoice.number,
    invoiceLines: lines,
    totalDiscount: {
      amount: r2(Number(invoice.discount || 0)),
    },
    totalSalesAmount: r2(Number(invoice.subtotal || 0)),
    totalTaxAmount: r2(Number(invoice.taxTotal || 0)),
    totalAmount: r2(Number(invoice.total || 0)),
    _meta: {
      signed: false,
      submitted: false,
      note: 'Unsigned draft in the ETA e-Invoice (v1.0) structure. Signing with the taxpayer e-seal and submission to the ETA portal are not performed by this system.',
    },
  };
}
