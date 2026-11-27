// 模拟 OpenAI 兼容的 SSE 流式端点，用于本地验证翻译链路
import http from 'node:http';

const server = http.createServer((req, res) => {
  if (req.url === '/v1/models') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'test-model' }, { id: 'qwen2.5:7b' }] }));
    return;
  }
  if (req.url === '/v1/chat/completions') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    const parts = ['敏捷的', '棕色', '狐狸', '跳过了', '懒狗。'];
    let i = 0;
    const timer = setInterval(() => {
      if (i < parts.length) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] })}\n\n`);
      } else {
        res.write('data: [DONE]\n\n');
        res.end();
        clearInterval(timer);
      }
    }, 120);
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(11434, () => console.log('mock provider on http://127.0.0.1:11434/v1'));
