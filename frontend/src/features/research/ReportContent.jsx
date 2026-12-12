export function ReportContent({ report, sources = [] }) {
  const inline = (text) => String(text).split(/(\[\d+\])/g).map((part, index) => {
    const source = sources.find((item) => `[${item.id}]` === part);
    return source ? <a key={index} href={source.url} target="_blank" rel="noopener noreferrer">{part}</a> : part;
  });
  const lines = String(report || '').split(/\r?\n/); const content = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(); if (!line) continue;
    if (line.includes('|') && /^\|?\s*:?-{3,}/.test(lines[i + 1]?.trim() || '')) {
      const cells = (row) => row.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
      const head = cells(line); const rows = []; i++;
      while (lines[i + 1]?.includes('|')) rows.push(cells(lines[++i].trim()));
      content.push(<div className="report-table-scroll" key={i}><table><thead><tr>{head.map((cell, j) => <th key={j}>{inline(cell)}</th>)}</tr></thead><tbody>{rows.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{inline(cell)}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    if (line.startsWith('# ')) content.push(<h2 key={i}>{inline(line.slice(2))}</h2>);
    else if (line.startsWith('## ')) content.push(<h3 key={i}>{inline(line.slice(3))}</h3>);
    else if (line.startsWith('### ')) content.push(<h4 key={i}>{inline(line.slice(4))}</h4>);
    else if (/^https?:\/\/\S+$/.test(line)) content.push(<p key={i}><a href={line} target="_blank" rel="noopener noreferrer">{line}</a></p>);
    else content.push(<p key={i} className={line.startsWith('- ') ? 'report-finding' : ''}>{inline(line.replace(/^- /, '• '))}</p>);
  }
  return <div className="report-reading" data-skip-i18n="1">{content}</div>;
}
