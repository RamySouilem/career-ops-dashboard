// One question to Claude Code with nothing it could do harm with: no files, no commands, none of
// your other connections. With `browser` it also gets a browser window of its own that it can click
// and type in, and that is all. Everything it needs to know is in the prompt, the answer comes back
// in the shape of `schema`, and the dashboard does the writing.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEMO } from './context.mjs';

const win = process.platform === 'win32';
// Pinned: it fills in application forms, so a new version should be tried out first
const BROWSER = '@playwright/mcp@0.0.88';
const BROWSER_TOOLS = ['navigate', 'navigate_back', 'snapshot', 'find', 'click', 'type', 'fill_form', 'select_option', 'press_key', 'hover', 'file_upload', 'wait_for', 'tabs', 'handle_dialog', 'take_screenshot'];

/** Claude's plan has run out for now. The run stops there and can be continued later. */
export class UsageLimit extends Error {}
const LIMIT = /(?:hit|reached) your .{0,20}limit|usage limit|rate limit|quota/i;

/**
 * @param {{prompt: string, schema: object, signal: AbortSignal, minutes?: number, browser?: {dir: string},
 *   onEvent?: (e: {tool?: string, input?: object, result?: string}) => void}} q
 *   browser.dir: the only folder it can attach files from
 */
export function ask({ prompt, schema, signal, minutes = 6, browser = null, onEvent = () => {} }) {
  if (DEMO) throw new Error('The demo never starts an AI.');
  const tmp = mkdtempSync(join(tmpdir(), 'job-dashboard-ai-'));
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--setting-sources', '',
    '--strict-mcp-config', '--tools', '', '--json-schema', JSON.stringify(schema)];
  if (browser) {
    // Its own window, outside the visible screen, with nothing from your browser in it
    writeFileSync(join(tmp, 'browser.json'), JSON.stringify({ browser: { isolated: true, launchOptions: { headless: false, args: ['--window-position=-3200,-3200', '--window-size=1280,940'] } } }));
    const npx = ['-y', BROWSER, '--config', join(tmp, 'browser.json'), '--output-dir', join(tmp, 'out')];
    writeFileSync(join(tmp, 'mcp.json'), JSON.stringify({ mcpServers: { browser: win ? { command: 'cmd', args: ['/c', 'npx', ...npx] } : { command: 'npx', args: npx } } }));
    args.push('--mcp-config', join(tmp, 'mcp.json'), '--allowedTools', BROWSER_TOOLS.map((t) => `mcp__browser__browser_${t}`).join(','));
  }
  return new Promise((done, fail) => {
    const p = spawn('claude', args, { cwd: browser?.dir || tmp, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    // The whole tree on Windows: ending claude.exe alone would leave its browser open
    const kill = () => { if (win && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => p.kill()); else p.kill(); };
    let late = false;
    const timer = setTimeout(() => { late = true; kill(); }, minutes * 60000);
    signal.addEventListener('abort', kill);
    let buf = '', err = '', end = null;
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (c) => {
      buf += c;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'result') end = ev;
        const parts = Array.isArray(ev.message?.content) ? ev.message.content : [];
        for (const c2 of parts) {
          if (c2.type === 'tool_use') onEvent({ tool: c2.name.replace('mcp__browser__browser_', ''), input: c2.input || {} });
          if (c2.type === 'tool_result') onEvent({ result: typeof c2.content === 'string' ? c2.content : (c2.content || []).map((x) => x.text || '').join('\n') });
        }
      }
    });
    p.stderr.on('data', (c) => { err = (err + c).slice(-4000); });
    p.stdin.on('error', () => {}); // it can end before reading the whole prompt
    p.stdin.end(prompt);
    const tidy = () => { clearTimeout(timer); signal.removeEventListener('abort', kill); try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the browser still holds a file; the system clears its temp folder */ } };
    p.on('error', (e) => { tidy(); fail(e.code === 'ENOENT' ? new Error('Claude Code was not found. Install it, sign in once, then try again.') : e); });
    p.on('close', () => {
      tidy();
      const said = String(end?.result || err || '').trim();
      if (signal.aborted) return fail(new Error('Stopped.'));
      if (late) return fail(new Error(`It took longer than ${minutes} minutes.`));
      if (end && !end.is_error && end.structured_output) return done(end.structured_output);
      if (LIMIT.test(said)) return fail(new UsageLimit('Your Claude plan has reached its limit for now.'));
      fail(new Error(said.split(/\r?\n/).pop().slice(0, 300) || 'The AI ended without an answer.'));
    });
    if (signal.aborted) kill();
  });
}
