import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { initDb } from './db.js';
import { requireAuth } from './auth.js';
import { apiRouter } from './routes.js';
import { handleMcpHttpRequest } from './mcp.js';

initDb();

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Commerce API & Eval token endpoint
app.use('/api', apiRouter);

// Remote Streamable HTTP MCP server endpoint (authenticated per user via Bearer token)
app.all('/mcp', requireAuth, handleMcpHttpRequest);

// Serve built React Genie UI in production
const clientDist = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // Express 5 catch-all route syntax for SPA fallback
  app.get(/^(?!\/api|\/mcp).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(config.port, () => {
  console.log(`Twiggy Genie server running on http://localhost:${config.port}`);
  console.log(`  REST API : http://localhost:${config.port}/api/health`);
  console.log(`  Eval tok : POST http://localhost:${config.port}/api/eval/token`);
  console.log(`  MCP HTTP : http://localhost:${config.port}/mcp (Bearer token required)`);
  console.log(`  Gemini   : ${config.geminiApiKey ? `configured (${config.geminiModel})` : 'NOT configured (set GEMINI_API_KEY)'}`);
});
