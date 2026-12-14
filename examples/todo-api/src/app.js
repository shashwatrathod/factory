import http from 'node:http';

export function createApp() {
  const todos = new Map();
  let nextId = 1;
  const send = (res, code, body) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  return http.createServer((req, res) => {
    if (req.url === '/todos' && req.method === 'GET') return send(res, 200, [...todos.values()]);
    if (req.url === '/todos' && req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        let title;
        try {
          ({ title } = JSON.parse(raw));
        } catch {
          return send(res, 400, { error: 'invalid_json' });
        }
        if (typeof title !== 'string' || !title.trim()) return send(res, 400, { error: 'title_required' });
        const todo = { id: nextId++, title: title.trim(), done: false };
        todos.set(todo.id, todo);
        send(res, 201, todo);
      });
      return;
    }
    send(res, 404, { error: 'not_found' });
  });
}
