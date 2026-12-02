const PDFDocument = require('pdfkit');

const amount = (minor) => `INR ${(minor / 100).toFixed(2)}`;
const date = (value) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value));

function writeInvoice(invoice, output) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Invoice ${invoice.number}` } });
  doc.pipe(output);
  doc.fontSize(20).text('Tax Invoice');
  doc.moveDown(0.35).fontSize(11).text(`${invoice.number}  |  ${date(invoice.paidAt)}`);
  doc.moveDown().fontSize(13).text('Supplier');
  doc.fontSize(11).text(invoice.seller.name).text(invoice.seller.address).text(`GSTIN ${invoice.seller.gstin}`);
  doc.moveDown().fontSize(13).text('Billed to');
  doc.fontSize(11).text(invoice.buyer.name).text(invoice.buyer.address);
  if (invoice.buyer.gstin) doc.text(`GSTIN ${invoice.buyer.gstin}`);
  doc.text(`Place of supply: state code ${invoice.buyer.stateCode}`);
  doc.moveDown().fontSize(13).text(`${invoice.planName} subscription renewal`);
  doc.fontSize(11).text(`SAC ${invoice.seller.sac}  |  ${invoice.interval}`);
  doc.text(`Service period ${date(invoice.serviceStart)} to ${date(invoice.serviceEnd)} (exclusive)`);
  doc.moveDown().text(`Taxable value: ${amount(invoice.subtotalMinor)}`);
  const { rateBps, cgstMinor, sgstMinor, utgstMinor, localTaxName, igstMinor } = invoice.taxes;
  if (invoice.seller.stateCode === invoice.buyer.stateCode) {
    doc.text(`CGST (${rateBps / 200}%): ${amount(cgstMinor)}`);
    doc.text(`${localTaxName} (${rateBps / 200}%): ${amount(sgstMinor + utgstMinor)}`);
  } else {
    doc.text(`IGST (${rateBps / 100}%): ${amount(igstMinor)}`);
  }
  doc.moveDown(0.5).fontSize(13).text(`Total paid: ${amount(invoice.totalMinor)}`);
  doc.fontSize(10).text('Reverse charge: No');
  doc.end();
}

module.exports = { writeInvoice };
