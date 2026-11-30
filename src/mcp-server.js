/**
 * mcp-server.js — ReCeefax MCP server (stdio transport).
 *
 * Exposes four tools:
 *   ingest_weather  — runs src/ingest-weather.js
 *   ingest_news     — runs src/ingest-news.js
 *   edit_news       — runs src/editor.js
 *   audit_pages     — runs src/audit-pages.js (read-only)
 *
 * Uses only Node.js built-ins (no external dependencies).
 * Implements the MCP JSON-RPC 2.0 protocol over stdio.
 *
 * Usage: node src/mcp-server.js
 */

import { spawn } from 'child_process';
import { createInterface } from 'readline';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// ── Tool definitions ──────────────────────────────────────────

const TOOLS = [
  {
    name: 'ingest_weather',
    description: 'Fetch the latest weather data from Open-Meteo and write pages 302, 303 and 310.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    script: 'src/ingest-weather.js',
  },
  {
    name: 'ingest_news',
    description: 'Fetch the latest BBC News and Sport RSS feeds and write pages 200–206, 300–308.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    script: 'src/ingest-news.js',
  },
  {
    name: 'edit_news',
    description: 'Run the Groq AI editor to rewrite news pages 201–206 into plain language. Requires GROQ_API_KEY in .env.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    script: 'src/editor.js',
  },
  {
    name: 'audit_pages',
    description: 'Audit all page JSON files for rule violations: line length, missing refs, size budget, cut-off words, invalid colours. Read-only — never modifies files.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
    script: 'src/audit-pages.js',
  },
];

const TOOL_MAP = new Map(TOOLS.map(t => [t.name, t]));

// ── Script runner ─────────────────────────────────────────────

/**
 * Run a Node.js script as a child process, capture stdout+stderr,
 * and resolve with { exitCode, output }.
 *
 * @param {string} scriptPath  — relative to repo root
 * @returns {Promise<{ exitCode: number, output: string }>}
 */
function runScript(scriptPath) {
  return new Promise(resolve => {
    const abs = join(ROOT, scriptPath);
    const child = spawn(process.execPath, [abs], {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout.on('data', chunk => { output += chunk.toString(); });
    child.stderr.on('data', chunk => { output += chunk.toString(); });

    child.on('close', exitCode => {
      resolve({ exitCode: exitCode ?? 1, output: output.trim() });
    });

    child.on('error', err => {
      resolve({ exitCode: 1, output: `Failed to start script: ${err.message}` });
    });
  });
}

// ── MCP protocol helpers ──────────────────────────────────────

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function errorResponse(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function result(id, value) {
  send({ jsonrpc: '2.0', id, result: value });
}

// ── Request handlers ──────────────────────────────────────────

async function handleRequest(req) {
  const { id, method, params } = req;

  switch (method) {
    // ── Lifecycle ───────────────────────────────────────────
    case 'initialize': {
      result(id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'receefax-mcp', version: '1.0.0' },
      });
      break;
    }

    case 'notifications/initialized':
    case 'initialized':
      // No response needed for notifications
      break;

    // ── Tool discovery ──────────────────────────────────────
    case 'tools/list': {
      result(id, {
        tools: TOOLS.map(t => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        })),
      });
      break;
    }

    // ── Tool invocation ─────────────────────────────────────
    case 'tools/call': {
      const toolName = params?.name;
      const tool = TOOL_MAP.get(toolName);

      if (!tool) {
        errorResponse(id, -32602, `Unknown tool: ${toolName}`);
        break;
      }

      const { exitCode, output } = await runScript(tool.script);
      const success = exitCode === 0;

      result(id, {
        content: [
          {
            type: 'text',
            text: output || (success ? '(no output)' : '(script exited with no output)'),
          },
        ],
        isError: !success,
      });
      break;
    }

    // ── Ping ────────────────────────────────────────────────
    case 'ping': {
      result(id, {});
      break;
    }

    default: {
      if (id !== undefined && id !== null) {
        errorResponse(id, -32601, `Method not found: ${method}`);
      }
      break;
    }
  }
}

// ── Stdio transport ───────────────────────────────────────────

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async line => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }

  try {
    await handleRequest(req);
  } catch (err) {
    const id = req?.id ?? null;
    errorResponse(id, -32603, `Internal error: ${err.message}`);
  }
});

rl.on('close', () => {
  process.exit(0);
});

// Suppress unhandled rejections from crashing the server
process.on('unhandledRejection', err => {
  process.stderr.write(`Unhandled rejection: ${err}\n`);
});
