/* Dilia Invoice generator: country presets and the maths, kept apart from the page so they can be tested on their own.
   No network, no storage. Every preset carries the official source it was checked against and the date it was checked. */
(function (root) {
  'use strict';
  const CHECKED = '2026-12-03';
  const r = (v, label) => ({ v, label: label || (v + '%') });
  /* req: fields that must be filled for a tax invoice in that country. Keys: sName sAddr sTax bName bAddr num date supply place items.
     notes: what else the rules ask for that the tool cannot check. warn: things a printed or PDF invoice cannot do. */
  const PRESETS = {
    AE: { name: 'United Arab Emirates', cur: 'AED', tax: 'VAT', title: 'Tax Invoice', sTax: 'Tax registration number (TRN)', bTax: 'Buyer TRN (if registered)',
      rates: [r(5), r(0)], req: ['sName', 'sAddr', 'sTax', 'num', 'date', 'items'],
      notes: ['Full tax invoice: add the buyer name, address and TRN when the buyer is VAT-registered.', 'Add the date of supply if it differs from the invoice date.', 'Show the amount payable in AED.'],
      warn: 'Mandatory e-invoicing starts 1 January 2027 for businesses with revenue of AED 50 million or more, and 1 July 2027 for the rest. A printed or PDF invoice will not meet it from those dates.',
      src: [['Cabinet Decision 52 of 2017, Article 59 (Ministry of Finance)', 'https://mof.gov.ae/wp-content/uploads/2025/10/Cabinet-Decision-No.-52-of-2017-of-the-Executive-Regulation-of-the-Federal-Decree-Law-No.-8-of-2017-on-Value-Added-Tax-and-its-amendments.pdf'], ['E-invoicing timeline (Ministry of Finance)', 'https://mof.gov.ae/en/news/ministry-of-finance-announces-the-issuance-of-two-ministerial-decisions-on-the-scope-of-obligations-and-the-timelines-for-implementing-the-electronic-invoicing-system-2/']] },
    SA: { name: 'Saudi Arabia', cur: 'SAR', tax: 'VAT', title: 'Tax Invoice', sTax: 'VAT registration number', bTax: 'Buyer VAT number (if registered)',
      rates: [r(15), r(0)], req: ['sName', 'sAddr', 'sTax', 'num', 'date', 'items'],
      notes: ['A tax invoice must meet every item of Article 53 of the VAT Implementing Regulations.', 'Show the buyer name, address and VAT number on invoices to VAT-registered businesses.'],
      warn: 'Saudi Arabia requires electronic invoices (FATOORA) with a QR code for VAT-registered businesses. This tool cannot create those. A printed or PDF invoice does not meet that rule.',
      src: [['Tax invoicing guideline (ZATCA)', 'https://zatca.gov.sa/en/HelpCenter/guidelines/Documents/Guideline-for-Tax-Invoicing-and-Records-under-VAT-Provisions.pdf']] },
    GB: { name: 'United Kingdom', cur: 'GBP', tax: 'VAT', title: 'VAT Invoice', sTax: 'VAT registration number', bTax: 'Buyer VAT number',
      rates: [r(20, '20% standard'), r(5, '5% reduced'), r(0, '0% zero rate')], req: ['sName', 'sAddr', 'sTax', 'num', 'date', 'items'],
      notes: ['Add the date of supply (tax point) if it differs from the invoice date.', 'VAT must be shown separately. Zero-rated lines still go on the invoice at 0%.', 'See VAT Notice 700, section 16, for the full list.'],
      warn: '',
      src: [['What an invoice must include (GOV.UK)', 'https://www.gov.uk/invoicing-and-taking-payment-from-customers/invoices-what-they-must-include'], ['VAT rates (GOV.UK)', 'https://www.gov.uk/vat-businesses/prices']] },
    DE: { name: 'Germany', cur: 'EUR', tax: 'USt (VAT)', title: 'Rechnung / Invoice', sTax: 'Steuernummer or USt-IdNr.', bTax: 'Buyer USt-IdNr.',
      rates: [r(19, '19% standard'), r(7, '7% reduced'), r(0)], req: ['sName', 'sAddr', 'sTax', 'bName', 'bAddr', 'num', 'date', 'supply', 'items'],
      notes: ['Show the date or period of the delivery or service (Leistungsdatum).', 'If no tax is charged, state the reason, for example the exemption or the reverse charge.'],
      warn: 'For domestic business-to-business sales, e-invoices are mandatory to issue from 1 January 2027 if your 2026 turnover is over EUR 800,000, and for everyone from 1 January 2028. A printed or PDF invoice is a "sonstige Rechnung" and is allowed only until then.',
      src: [['Section 14 UStG (Federal Ministry of Justice)', 'https://www.gesetze-im-internet.de/ustg_1980/__14.html'], ['Section 12 UStG: rates', 'https://www.gesetze-im-internet.de/ustg_1980/__12.html'], ['E-invoice FAQ (Federal Ministry of Finance)', 'https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html']] },
    FR: { name: 'France', cur: 'EUR', tax: 'TVA (VAT)', title: 'Facture / Invoice', sTax: 'VAT number (TVA intracommunautaire)', bTax: 'Buyer VAT number', sExtra: 'Company ID (SIREN)', bExtra: 'Buyer company ID (SIREN)',
      rates: [r(20, '20% normal'), r(10, '10% intermediate'), r(5.5, '5.5% reduced'), r(2.1, '2.1% special'), r(0)], req: ['sName', 'sAddr', 'sTax', 'bName', 'bAddr', 'num', 'date', 'items'],
      notes: ['Add the payment due date, the late-payment penalty rate and the EUR 40 recovery fee notice for business customers.', 'Add the buyer purchase order number if the buyer issued one.', 'From 1 September 2026 new mentions apply, such as the buyer SIREN and the delivery address if different. See the service-public.fr list.'],
      warn: 'Electronic invoicing through an approved platform is mandatory for large and mid-size companies since 1 September 2026, and for small businesses from 1 September 2027. Every business must be able to receive e-invoices now. A printed or PDF invoice will not meet it for domestic business sales.',
      src: [['Mandatory mentions on an invoice (service-public.fr)', 'https://entreprendre.service-public.gouv.fr/vosdroits/F31808'], ['E-invoicing calendar (service-public.fr)', 'https://entreprendre.service-public.gouv.fr/actualites/A18953'], ['VAT rates (economie.gouv.fr)', 'https://www.economie.gouv.fr/entreprises/tout-savoir-tva']] },
    IN: { name: 'India', cur: 'INR', tax: 'GST', title: 'Tax Invoice', sTax: 'GSTIN', bTax: 'Buyer GSTIN', place: 'Place of supply (state)', hsn: true, gst: true,
      rates: [r(5), r(18), r(40), r(0)], req: ['sName', 'sAddr', 'sTax', 'bName', 'num', 'date', 'place', 'items'],
      notes: ['Add the HSN code for goods or the SAC code for services on each line.', 'Pick intra-state (CGST + SGST) or inter-state (IGST) so the tax is split correctly.', 'Add the delivery address if it differs from the buyer address, and say if tax is payable on reverse charge.'],
      warn: 'Businesses above the government turnover limit must generate an Invoice Reference Number and QR code through the e-invoice portal. This tool cannot do that.',
      src: [['CGST Rules, rule 46: tax invoice (CBIC)', 'https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html'], ['GST rates from 22 September 2025 (Press Information Bureau)', 'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/sep/doc202594628401.pdf']] },
    LK: { name: 'Sri Lanka', cur: 'LKR', tax: 'VAT', title: 'Tax Invoice', sTax: 'Supplier TIN', bTax: 'Purchaser TIN (if VAT-registered)', place: 'Place of supply', words: true, pay: true,
      rates: [r(18), r(0)], req: ['sName', 'sAddr', 'sTax', 'bName', 'num', 'date', 'supply', 'place', 'items'],
      notes: ['The revised format also asks for the delivery date, the total in words and the mode of payment. These are on the page.', 'The Commissioner General sets the serial number format. Check the gazette for how to write it.'],
      warn: 'The Inland Revenue Department is moving to a national e-invoicing system. Check the department notices before you rely on printed invoices.',
      src: [['Tax invoice format, Gazette 2463/05 (Inland Revenue)', 'https://documents.gov.lk/view/extra-gazettes/2025/11/2463-05_E.pdf'], ['Effective date moved to 1 October 2026, Gazette 2500/106 (KPMG notice)', 'https://kpmg.com/us/en/taxnewsflash/news/2026/08/tnf-sri-lanka-postponement-of-revised-vat-invoice-format.html']] },
    AU: { name: 'Australia', cur: 'AUD', tax: 'GST', title: 'Tax Invoice', sTax: 'ABN', bTax: 'Buyer ABN',
      rates: [r(10), r(0, '0% GST-free')], req: ['sName', 'sTax', 'date', 'items'],
      notes: ['Show the GST amount, or the words "Total price includes GST".', 'Show the quantity and price of each item.'],
      warn: '',
      src: [['GST: how it works (Australian Taxation Office)', 'https://www.ato.gov.au/business/gst/how-gst-works/'], ['GST tax invoices (Australian Taxation Office)', 'https://www.ato.gov.au/business/gst/']] },
    SG: { name: 'Singapore', cur: 'SGD', tax: 'GST', title: 'Tax Invoice', sTax: 'GST registration number', bTax: 'Buyer GST number',
      rates: [r(9), r(0, '0% zero-rated')], req: ['sName', 'sAddr', 'sTax', 'bName', 'bAddr', 'num', 'date', 'items'],
      notes: ['Show the total before GST, the GST amount and the total payable.'],
      warn: '',
      src: [['Invoicing customers (IRAS)', 'https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/charging-gst-(output-tax)/invoicing-customers'], ['GST rate 9% (IRAS)', 'https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/gst-rate-change/gst-rate-change-for-business/preparing-for-gst-rate-change']] },
    CA: { name: 'Canada', cur: 'CAD', tax: 'GST/HST', title: 'Invoice', sTax: 'GST/HST registration number', bTax: 'Buyer GST/HST number',
      rates: [r(5, '5% GST'), r(13, '13% HST Ontario'), r(14, '14% HST Nova Scotia'), r(15, '15% HST NB, NL, PE'), r(0, '0% zero-rated')], req: ['sName', 'sTax', 'date', 'items'],
      notes: ['Pick the rate for the province where the sale is made. This tool does not work out provincial sales tax (PST) or Quebec sales tax (QST).', 'Show the terms of payment and a description of each item.', 'Add the buyer name on invoices of CAD 150 or more.'],
      warn: '',
      src: [['GST/HST rates by province (Canada Revenue Agency)', 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate/calculator.html'], ['Information a supplier invoice must show (Input Tax Credit Information Regulations)', 'https://laws-lois.justice.gc.ca/eng/regulations/SOR-91-45/section-3.html']] },
    XX: { name: 'Other country', cur: 'USD', tax: 'Tax', title: 'Invoice', sTax: 'Tax or company number', bTax: 'Buyer tax number',
      rates: [r(0)], custom: true, req: ['sName', 'num', 'date', 'items'],
      notes: ['Type your own tax name and rate. Check your tax authority for what an invoice must show where you are.'], warn: '', src: [] }
  };
  const LABELS = { sName: 'Your business name', sAddr: 'Your address', sTax: 'Your tax number', bName: 'Customer name', bAddr: 'Customer address', num: 'Invoice number', date: 'Invoice date', supply: 'Date of supply', place: 'Place of supply', items: 'At least one line with a description, quantity and price' };

  function parse(s) {                                   // "1,250.50" -> 1250.5; anything else -> NaN
    if (typeof s === 'number') return isFinite(s) ? s : NaN;
    const t = String(s == null ? '' : s).trim().replace(/[,\s ']/g, '');
    if (t === '') return NaN;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
    const n = parseFloat(t); return isFinite(n) && Math.abs(n) <= 1e12 ? n : NaN;
  }
  function decimals(cur) { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch (e) { return 2; } }
  const rnd = x => Math.round(x + (x >= 0 ? 1e-9 : -1e-9));          // half away from zero, with a guard against 1.005-style float error

  /* items: [{qty, price, disc, rate}] as numbers. Money is worked in whole minor units (cents), so the totals always add up. */
  function compute(items, inclusive, d, split) {
    const k = Math.pow(10, d), groups = new Map(); let lines = [];
    items.forEach(it => {
      const q = isNaN(it.qty) ? 0 : it.qty, p = isNaN(it.price) ? 0 : it.price, ds = isNaN(it.disc) ? 0 : Math.min(Math.max(it.disc, 0), 100), rt = isNaN(it.rate) ? 0 : it.rate;
      const amt = rnd(q * p * k * (1 - ds / 100)); lines.push(amt / k);
      groups.set(rt, (groups.get(rt) || 0) + amt);
    });
    const out = []; let net = 0, tax = 0;
    [...groups.keys()].sort((a, b) => b - a).forEach(rt => {
      const base = groups.get(rt); let t, n;
      if (inclusive) { t = rnd(base * rt / (100 + rt)); n = base - t; } else { n = base; t = rnd(base * rt / 100); }
      const g = { rate: rt, net: n / k, tax: t / k };
      if (split === 'intra') { const c = rnd(t / 2); g.cgst = c / k; g.sgst = (t - c) / k; }
      out.push(g); net += n; tax += t;
    });
    return { lines, groups: out, net: net / k, tax: tax / k, total: (net + tax) / k };
  }

  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function below1000(n) { let s = ''; if (n >= 100) { s += ONES[Math.floor(n / 100)] + ' hundred'; n %= 100; if (n) s += ' and '; } if (n >= 20) { s += TENS[Math.floor(n / 10)]; if (n % 10) s += '-' + ONES[n % 10]; } else if (n) s += ONES[n]; return s; }
  function words(n) {                                   // whole number, up to the trillions
    n = Math.floor(n); if (n === 0) return 'zero';
    const scales = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]; let s = '';
    scales.forEach(([v, name]) => { if (n >= v) { s += (s ? ' ' : '') + below1000(Math.floor(n / v)) + ' ' + name; n %= v; } });
    if (n) s += (s ? (n < 100 ? ' and ' : ' ') : '') + below1000(n);
    return s;
  }
  function totalWords(total, major, minor, d) {
    const k = Math.pow(10, d), t = rnd(total * k), w = Math.floor(t / k), c = t % k;
    let s = words(w) + ' ' + major; if (c) s += ' and ' + words(c) + ' ' + minor;
    return s.charAt(0).toUpperCase() + s.slice(1) + ' only';
  }

  /* s: the form values as plain strings. Returns the labels of the fields a tax invoice in that country needs and the form lacks. */
  function missing(s, preset) {
    const p = PRESETS[preset] || PRESETS.XX; if (s.type !== 'invoice' && s.type !== 'credit') return [];
    const has = k => k === 'sName' ? !!s.sName.trim() : k === 'sAddr' ? !!s.sAddr.trim() : k === 'sTax' ? !!s.sTax.trim() : k === 'bName' ? !!s.bName.trim() : k === 'bAddr' ? !!s.bAddr.trim()
      : k === 'num' ? !!s.num.trim() : k === 'date' ? !!s.date : k === 'supply' ? !!s.supply : k === 'place' ? !!s.place.trim()
      : k === 'items' ? s.items.some(i => i.desc.trim() && !isNaN(parse(i.qty)) && parse(i.qty) > 0 && !isNaN(parse(i.price))) : true;
    const lack = p.req.filter(k => !has(k)).map(k => k === 'sTax' ? 'Your ' + p.sTax.charAt(0).toLowerCase() + p.sTax.slice(1) : k === 'place' ? (p.place || 'Place of supply') : LABELS[k]);
    if (s.type === 'credit' && !String(s.po || '').trim()) lack.push('Original invoice number'); return lack;
  }

  const api = { PRESETS, CHECKED, parse, decimals, compute, words, totalWords, missing, rnd };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.InvoiceMath = api;
})(typeof self !== 'undefined' ? self : this);
