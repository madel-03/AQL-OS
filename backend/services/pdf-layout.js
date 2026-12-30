import bidiFactory from 'bidi-js';
const bidi = bidiFactory();

// Lay out the whole line before drawing. PDFKit shapes Arabic runs, but its
// continued right-aligned fragments overlap and it does not reorder mixed runs.
export function drawReport(doc, blocks, inline, rtl) {
  const left = 54, width = doc.page.width - 2 * left, bottom = doc.page.height - 54;
  let y = 54;
  const room = height => {
    if (y + height > bottom) { doc.addPage(); y = 54; }
  };
  function wrap(value, available) {
    const lines = [];
    let line = [], used = 0;
    const space = doc.widthOfString(' ');
    function push() {
      if (line.length) lines.push(line);
      line = []; used = 0;
    }
    for (const { text, url } of inline(value)) {
      for (let word of text.match(/\S+|\s+/gu) || []) {
        if (!word.trim()) { if (line.length) { line.push({word:' '}); used += space; } continue; }
        const size = doc.widthOfString(word);
        if (used + size > available) push();
        if (size <= available) { line.push({word, url}); used += size; continue; }
        for (const char of word) {
          const w = doc.widthOfString(char);
          if (used + w > available) push();
          line.push({word:char, url}); used += w;
        }
      }
    }
    push();
    return lines;
  }
  function draw(line, x, top, available) {
    if (!line?.length) return;
    if (line.at(-1).word === ' ') line.pop();
    const text = line.map(part => part.word).join('');
    const info = bidi.getEmbeddingLevels(text, rtl ? 'rtl' : 'ltr');
    // Keep ISO timestamps and quantities such as 450 W intact inside RTL prose.
    if (rtl) for (const match of text.matchAll(/\b(?:\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?|\d+(?:[.,]\d+)?\s+[A-Za-z]+)\b/g)) {
      info.levels.fill(2, match.index, match.index + match[0].length);
    }
    const indices = bidi.getReorderedIndices(text, info);
    const links = line.flatMap(part => Array(part.word.length).fill(part.url));
    const runs = [];
    for (const i of indices) {
      const prev = runs.at(-1);
      const odd = info.levels[i] % 2;
      if (prev && prev.end + (odd ? -1 : 1) === i && prev.url === links[i] && prev.level === info.levels[i]) prev.end = i;
      else runs.push({start:i,end:i,url:links[i],level:info.levels[i]});
    }
    const pieces = runs.flatMap(({start,end,url,level}) => {
      const str = text.slice(Math.min(start,end),Math.max(start,end)+1);
      const parts = str.match(/[\p{L}\p{M}]+|\s+|./gu) || [];
      const words = level % 2 ? parts.reverse().map(s => bidi.getMirroredCharacter(s) || s) : [str];
      return words.map(s => ({s,url,w:doc.widthOfString(s)}));
    });
    if (rtl) x += available - pieces.reduce((total,p) => total+p.w,0);
    for (const {s,url,w} of pieces) {
      if (s.trim()) doc.fillColor(url ? '#215A71' : '#0F1A22').text(s,x,top,{lineBreak:false,link:url || null,underline:!!url});
      x += w;
    }
  }
  doc.fontSize(11).fillColor('#526576').text('Locken.',left,y,{width,align:rtl?'right':'left'});
  y += 32;
  for (const block of blocks) {
    if (block.rows) {
      doc.fontSize(10);
      const columns = Math.max(...block.rows.map(row => row.length));
      const cell = width / columns;
      const rows = block.rows.map(row => row.map(value => wrap(value,cell-12)));
      const total = rows.reduce((h,cells) => h + Math.max(1,...cells.map(lines=>lines.length))*19+10,0);
      if (total <= bottom-54) room(total);
      for (const [index,cells] of rows.entries()) {
        const count = Math.max(1,...cells.map(lines=>lines.length));
        for (let offset=0; offset<count; offset+=30) {
          const height = Math.min(30,count-offset)*19+10;
          room(height);
          for (let i=0;i<columns;i++) {
            const x=left+(rtl?columns-1-i:i)*cell;
            doc.rect(x,y,cell,height).lineWidth(0.5).fillAndStroke(index?'#FFFFFF':'#EDF1F5','#B8C5CF');
            cells[i]?.slice(offset,offset+30).forEach((line,k)=>draw(line,x+6,y+5+k*19,cell-12));
          }
          y += height;
        }
      }
      y += 10;
      continue;
    }
    const size = block.level ? [0,22,16,13][block.level] : 11;
    doc.fontSize(size);
    const lines = wrap((block.type==='bullet'?'• ':'')+block.text,width);
    if (block.level) room(size*1.85*lines.length+30);
    for (const line of lines) {
      room(size*1.85);
      draw(line,left,y,width);
      y += size*1.85;
    }
    y += 8;
  }
}
