/* Dilia Scan: writes the PDF. One picture per page: colour and grey pages as JPEG, black and white pages in four grey steps, packed (small and still smooth). */
window.ScanPDF = (() => {
  const A4 = [595.276, 841.89], LETTER = [612, 792];
  const enc = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const utf = s => '<FEFF' + [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()).join('') + '>';
  const canPack = () => typeof CompressionStream === 'function';
  async function grey2(img) {                           // {data RGBA, width, height} -> packed 2-bit rows, compressed
    const { data, width: w, height: h } = img, row = Math.ceil(w / 4), out = new Uint8Array(row * h);
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 4) out[y * row + (x >> 2)] |= Math.min(3, (data[p] * 3 + 127) / 255 | 0) << (6 - (x & 3) * 2);
    return new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  }
  function size(p, mode) {                              // page and picture place, in points
    const land = p.w > p.h, t = a => land ? [a[1], a[0]] : a; let box;
    if (mode === 'a4') box = t(A4); else if (mode === 'letter') box = t(LETTER); else if (p.paper === 'A4') return { page: t(A4), at: [0, 0, ...t(A4)] }; else if (p.paper === 'Letter') return { page: t(LETTER), at: [0, 0, ...t(LETTER)] };
    else { const k = 841.89 / Math.max(p.w, p.h), s = [p.w * k, p.h * k]; return { page: s, at: [0, 0, ...s] }; }
    const near = Math.abs(p.w / p.h / (box[0] / box[1]) - 1) < .02, k = Math.min(box[0] / p.w, box[1] / p.h), s = near ? box : [p.w * k, p.h * k];
    return { page: box, at: [(box[0] - s[0]) / 2, (box[1] - s[1]) / 2, ...s] };
  }
  /* pages: [{bytes, kind: 'jpeg' | 'grey2', w, h, paper}] */
  function write(pages, title, mode) {
    const parts = [], at = []; let n = 0; const put = u => { if (typeof u === 'string') u = enc(u); parts.push(u); n += u.length; }, obj = (i, head, body) => { at[i] = n; put(`${i} 0 obj\n${head}`); if (body) { put('\nstream\n'); put(body); put('\nendstream'); } put('\nendobj\n'); }, f = v => +v.toFixed(3);
    put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((p, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
    const d = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14); obj(3, `<< /Title ${utf(title)} /Producer (Dilia) /Creator (Dilia Scan) /CreationDate (D:${d}Z) >>`);
    pages.forEach((p, i) => {
      const k = 4 + i * 3, s = size(p, mode), c = enc(`q ${f(s.at[2])} 0 0 ${f(s.at[3])} ${f(s.at[0])} ${f(s.at[1])} cm /P Do Q`);
      obj(k, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(s.page[0])} ${f(s.page[1])}] /Contents ${k + 1} 0 R /Resources << /XObject << /P ${k + 2} 0 R >> >> >>`);
      obj(k + 1, `<< /Length ${c.length} >>`, c);
      obj(k + 2, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} ${p.kind === 'grey2' ? '/ColorSpace /DeviceGray /BitsPerComponent 2 /Filter /FlateDecode' : '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode'} /Length ${p.bytes.length} >>`, p.bytes);
    });
    const x = n, c = at.length; put(`xref\n0 ${c}\n0000000000 65535 f \n${at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${c} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  return { write, grey2, canPack, size };
})();
