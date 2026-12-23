#!/usr/bin/env node
/**
 * Servidor estático mínimo (zero dependências) para rodar o app localmente.
 *
 *   npm start              -> http://localhost:4173
 *   npm start -- --port=8080
 *   PORT=8080 npm start
 *
 * Em produção, qualquer hospedagem estática com HTTPS serve (GitHub Pages,
 * Netlify, Cloudflare Pages, Vercel…). O service worker exige HTTPS ou localhost.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_PORT = 4173;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function parsePort() {
  const arg = process.argv.find((value) => value.startsWith('--port='));
  const raw = arg ? arg.slice('--port='.length) : process.env.PORT;
  const port = Number(raw);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function resolveRequestPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;

  const relative = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(ROOT, relative);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) return null;
  return resolved;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Método não permitido', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  } catch {
    send(res, 400, 'Requisição inválida', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  const target = resolveRequestPath(pathname);
  if (!target) {
    send(res, 400, 'Caminho inválido', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  fs.stat(target, (statError, stats) => {
    let filePath = target;
    if (!statError && stats.isDirectory()) filePath = path.join(target, 'index.html');

    fs.readFile(filePath, (readError, data) => {
      if (readError) {
        const notFound = readError.code === 'ENOENT' || readError.code === 'EISDIR' || readError.code === 'ENOTDIR';
        const status = notFound ? 404 : 500;
        send(res, status, notFound ? 'Arquivo não encontrado' : 'Erro ao ler o arquivo', {
          'Content-Type': 'text/plain; charset=utf-8',
        });
        console.log(`${status} ${req.method} ${pathname}`);
        return;
      }
      const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') res.end();
      else res.end(data);
      if (pathname !== '/favicon.ico') console.log(`200 ${req.method} ${pathname}`);
    });
  });
});

function listen(port, attemptsLeft = 10) {
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
      console.log(`Porta ${port} em uso, tentando ${port + 1}…`);
      listen(port + 1, attemptsLeft - 1);
      return;
    }
    console.error(`Não foi possível iniciar o servidor: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, HOST, () => {
    console.log(`Controle de gastos rodando em http://localhost:${port}/`);
    console.log(`Raiz: ${ROOT}`);
    console.log('Pressione Ctrl+C para encerrar.');
  });
}

listen(parsePort());
