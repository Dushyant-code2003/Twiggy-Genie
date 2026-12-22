import React, { useState } from 'react';
import { Check, Copy, Play, PlugZap, ShieldCheck, Terminal } from 'lucide-react';
import { api, getStoredToken } from '../lib/api';

export const McpPage: React.FC = () => {
  const [token, setToken] = useState<string>(() => getStoredToken() || '');
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<string>('');
  const [probing, setProbing] = useState(false);

  const mcpUrl = `${window.location.origin}/mcp`;

  const generate = async () => {
    setLoading(true);
    try {
      const res = await api.generateMcpToken();
      setToken(res.token);
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const runLiveProbe = async () => {
    setProbing(true);
    setProbeResult('');
    try {
      const bearer = token || getStoredToken() || '';
      const res = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
        }),
      });
      const data = await res.json();
      setProbeResult(JSON.stringify(data, null, 2));
    } catch (err) {
      setProbeResult(err instanceof Error ? err.message : 'Probe failed');
    } finally {
      setProbing(false);
    }
  };

  const configSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token || '<YOUR_BEARER_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2,
  );

  const evalCurl = `curl -X POST ${window.location.origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`;

  return (
    <section className="glass-panel flex h-full min-h-0 flex-col rounded-[28px] p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
            <PlugZap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-base font-extrabold tracking-tight text-slate-900">
              MCP Developer Hub
            </h1>
            <p className="text-xs text-slate-500">
              Connect Claude Desktop, Cursor, MCP Inspector, or automated evaluators
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10.5px] font-bold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" />
          Streamable HTTP · Bearer Auth
        </span>
      </div>

      <div className="spatial-scroll grid flex-1 grid-cols-1 gap-4 overflow-y-auto pr-1 lg:grid-cols-2">
        <div className="space-y-4">
          {/* Endpoint */}
          <div className="glass-soft rounded-3xl p-4">
            <div className="text-xs font-extrabold text-slate-800">Remote MCP Endpoint</div>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-white/90 bg-white/85 px-3 py-2.5">
              <code className="flex-1 truncate font-mono text-xs text-slate-900">{mcpUrl}</code>
              <button
                type="button"
                aria-label="Copy MCP endpoint"
                onClick={() => copy(mcpUrl, 'url')}
                className="text-slate-500 hover:text-slate-900"
              >
                {copiedKey === 'url' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800">Personal Bearer Token</div>
              <button
                type="button"
                onClick={generate}
                disabled={loading}
                className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
              >
                {loading ? 'Generating…' : 'Rotate Token'}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-3 py-2.5">
              <code className="flex-1 truncate font-mono text-xs text-emerald-950">
                {token || 'Click Rotate Token'}
              </code>
              {token && (
                <button
                  type="button"
                  aria-label="Copy bearer token"
                  onClick={() => copy(token, 'tok')}
                  className="text-emerald-700 hover:text-emerald-950"
                >
                  {copiedKey === 'tok' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              )}
            </div>
          </div>

          {/* Client JSON */}
          <div className="glass-soft rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                Cursor / Claude Desktop Config
              </span>
              <button
                type="button"
                onClick={() => copy(configSnippet, 'json')}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
              >
                {copiedKey === 'json' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                Copy JSON
              </button>
            </div>
            <pre className="spatial-scroll mt-2 max-h-56 overflow-auto rounded-2xl bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
              {configSnippet}
            </pre>
          </div>
        </div>

        <div className="space-y-4">
          {/* Eval Contract */}
          <div className="glass-soft rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Terminal className="h-3.5 w-3.5 text-orange-600" />
                Automated Test Token API
              </span>
              <button
                type="button"
                onClick={() => copy(evalCurl, 'curl')}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
              >
                {copiedKey === 'curl' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                Copy cURL
              </button>
            </div>
            <pre className="spatial-scroll mt-2 overflow-auto rounded-2xl bg-slate-900 p-4 font-mono text-[10.5px] leading-relaxed text-amber-200">
              {evalCurl}
            </pre>
          </div>

          {/* Interactive Live Probe */}
          <div className="glass-soft rounded-3xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-slate-800">
                  Live Endpoint Probe
                </div>
                <div className="text-[11px] text-slate-500">
                  Calls <code className="font-mono">POST /mcp</code> (<code className="font-mono">tools/list</code>) with your Bearer token
                </div>
              </div>
              <button
                type="button"
                onClick={runLiveProbe}
                disabled={probing}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {probing ? 'Probing…' : 'Test /mcp Live'}
              </button>
            </div>
            {probeResult && (
              <pre className="spatial-scroll mt-3 max-h-64 overflow-auto rounded-2xl bg-slate-900 p-4 font-mono text-[10.5px] leading-relaxed text-sky-200">
                {probeResult}
              </pre>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
