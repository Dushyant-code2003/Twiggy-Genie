import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ToolTraceEntry } from '../../../shared/types';

interface ToolTraceRailProps {
  traces: ToolTraceEntry[];
  onClear?: () => void;
}

export const ToolTraceRail: React.FC<ToolTraceRailProps> = ({ traces, onClear }) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <aside className="glass-panel flex h-full flex-col rounded-[26px] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-700">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="font-display text-xs font-bold tracking-tight text-slate-900">
              MCP Tool Trace
            </h2>
            <p className="text-[10px] text-slate-500">Live Streamable HTTP parity</p>
          </div>
        </div>
        {traces.length > 0 && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="text-[10px] font-semibold text-slate-400 hover:text-slate-700"
          >
            Clear
          </button>
        )}
      </div>

      <div className="spatial-scroll flex-1 space-y-2 overflow-y-auto pr-1">
        {traces.length === 0 ? (
          <div className="glass-soft flex h-full flex-col items-center justify-center rounded-2xl p-5 text-center">
            <ShieldCheck className="mb-2 h-7 w-7 text-emerald-500/70" />
            <p className="text-xs font-semibold text-slate-700">Zero hidden magic</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Every MCP tool call, guardrail block, confirmation ID, and neutralized prompt injection appears here live.
            </p>
          </div>
        ) : (
          traces.map((trace) => {
            const isOpen = Boolean(expanded[trace.id]);
            const statusConfig =
              trace.status === 'running'
                ? { icon: <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />, pill: 'bg-amber-100 text-amber-800' }
                : trace.status === 'blocked'
                  ? { icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />, pill: 'bg-rose-100 text-rose-800' }
                  : trace.status === 'error'
                    ? { icon: <XCircle className="h-3.5 w-3.5 text-rose-600" />, pill: 'bg-rose-100 text-rose-800' }
                    : { icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />, pill: 'bg-emerald-100 text-emerald-800' };

            return (
              <div
                key={trace.id}
                className="glass-soft rounded-2xl border border-white/80 transition hover:bg-white/65"
              >
                <button
                  type="button"
                  onClick={() => toggle(trace.id)}
                  className="flex w-full items-start gap-2 p-2.5 text-left"
                >
                  <div className="mt-0.5 shrink-0">{statusConfig.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <code className="truncate font-mono text-[11px] font-bold text-slate-900">
                        {trace.tool}
                      </code>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusConfig.pill}`}>
                        {trace.status}
                      </span>
                    </div>
                    {trace.summary && (
                      <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-slate-600">
                        {trace.summary}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {trace.duration_ms !== undefined && (
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] text-slate-400">
                          <Clock className="h-2.5 w-2.5" />
                          {trace.duration_ms}ms
                        </span>
                      )}
                      {trace.injection_blocked && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                          <ShieldCheck className="h-2.5 w-2.5" />
                          Injection Blocked
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-0.5 text-slate-400">
                    {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200/60 px-2.5 pb-2.5 pt-2">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                      Input Args
                    </div>
                    <pre className="spatial-scroll mt-1 max-h-24 overflow-auto rounded-lg bg-slate-900/90 p-2 font-mono text-[10px] text-emerald-200">
                      {JSON.stringify(trace.args, null, 2)}
                    </pre>
                    {trace.result_preview !== undefined && (
                      <>
                        <div className="mt-2 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          Result Payload
                        </div>
                        <pre className="spatial-scroll mt-1 max-h-36 overflow-auto rounded-lg bg-slate-900/90 p-2 font-mono text-[10px] text-sky-200">
                          {JSON.stringify(trace.result_preview, null, 2)}
                        </pre>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
