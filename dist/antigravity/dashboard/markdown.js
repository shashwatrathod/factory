/* Markdown: everything is escaped first, and only the tags below are ever produced. */
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => escape(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

export function markdown(text) {
  const out = [];
  const lines = text.split('\n');
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
  let list = null;
  let block = null; // the paragraph or list item still collecting wrapped lines
  const flush = () => {
    if (block) out.push(`<${block.tag}>${inline(block.lines.join(' '))}</${block.tag}>`);
    block = null;
  };
  const close = () => {
    flush();
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      close();
      const code = [];
      while (++i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i]);
      out.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`);
    } else if (line.trim().startsWith('|') && /^[\s|:-]+$/.test(lines[i + 1] || '')) {
      close();
      out.push(`<div class="scroll"><table><thead><tr>${cells(line).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>`);
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) out.push(`<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`);
      i--;
      out.push('</tbody></table></div>');
    } else if (/^#{1,6}\s/.test(line)) {
      close();
      const level = Math.min(6, line.match(/^#+/)[0].length + 2);
      out.push(`<h${level}>${inline(line.replace(/^#+\s*/, ''))}</h${level}>`);
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      close();
      out.push('<hr>');
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      flush();
      const kind = /^\s*\d/.test(line) ? 'ol' : 'ul';
      if (list !== kind) {
        close();
        list = kind;
        out.push(`<${kind}>`);
      }
      block = { tag: 'li', lines: [line.replace(/^\s*([-*]|\d+\.)\s+/, '')] };
    } else if (line.trim()) {
      if (!block) {
        close();
        block = { tag: 'p', lines: [] };
      }
      block.lines.push(line.trim());
    } else close();
  }
  close();
  return out.join('\n');
}
