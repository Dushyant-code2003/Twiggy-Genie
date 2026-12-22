import React, { useState } from 'react';
import { Check, Copy, PlugZap, X } from 'lucide-react';
import { api } from '../lib/api';

interface McpConnectModalProps {
  onClose: () => void;
}

export const McpConnectModal: React.FC<McpConnectModalProps> = ({ onClose }) => {
  const [token, setToken] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-md">
      <div className="glass-panel-strong relative w-full max-w-lg rounded-[30px] p-6 shadow-2xl">
        <button
          type="button"
          aria-label="Close MCP modal"
          onClick={onClose}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-slate-500 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
            <PlugZap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Connect Any MCP Client
            </h2>
            <p className="text-xs text-slate-500">
              Streamable HTTP endpoint for Claude Desktop, Cursor &amp; MCP Inspector
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-bold text-slate-600">Remote MCP Endpoint</label>
            <div className="mt-1 flex items-center gap-2 rounded-2xl border border-white/90 bg-white/80 px-3 py-2">
              <code className="flex-1 truncate font-mono text-xs text-slate-800">{mcpUrl}</code>
              <button
                type="button"
                onClick={() => copy(mcpUrl, 'url')}
                className="text-slate-500 hover:text-slate-900"
              >
                {copiedKey === 'url' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600">Personal Bearer Token</label>
              <button
                type="button"
                onClick={generate}
                disabled={loading}
                className="rounded-full bg-emerald-600 px-3 py-1 text-[10.5px] font-bold text-white hover:bg-emerald-700"
              >
                {loading ? 'Generating…' : token ? 'Rotate Token' : 'Generate Token'}
              </button>
            </div>
            {token && (
              <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3 py-2">
                <code className="flex-1 truncate font-mono text-xs text-emerald-900">{token}</code>
                <button
                  type="button"
                  onClick={() => copy(token, 'tok')}
                  className="text-emerald-700 hover:text-emerald-900"
                >
                  {copiedKey === 'tok' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600">
                Cursor / MCP Client JSON Config
              </label>
              <button
                type="button"
                onClick={() => copy(configSnippet, 'json')}
                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-600 hover:text-slate-900"
              >
                {copiedKey === 'json' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                Copy JSON
              </button>
            </div>
            <pre className="spatial-scroll mt-1.5 max-h-52 overflow-auto rounded-2xl bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
              {configSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
