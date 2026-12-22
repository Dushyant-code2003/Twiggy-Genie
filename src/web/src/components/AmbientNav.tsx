import React from 'react';
import {
  Compass,
  LogOut,
  PackageCheck,
  PlugZap,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { UserProfile } from '../../../shared/types';
import type { AppRoute } from '../lib/router';

interface AmbientNavProps {
  user: UserProfile;
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  cartCount: number;
  hasActiveOrder: boolean;
  voiceOutEnabled: boolean;
  onToggleVoiceOut: () => void;
  onLogout: () => void;
  llmConfigured: boolean;
}

const DIET_BADGE: Record<string, string> = {
  veg: 'bg-emerald-100/90 text-emerald-800 border-emerald-200',
  jain: 'bg-teal-100/90 text-teal-800 border-teal-200',
  eggetarian: 'bg-amber-100/90 text-amber-800 border-amber-200',
  nonveg: 'bg-orange-100/90 text-orange-800 border-orange-200',
};

const DESKTOP_LINKS: Array<{
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: '/', label: 'Genie', icon: Sparkles },
  { route: '/explore', label: 'Explore', icon: Compass },
  { route: '/orders', label: 'Orders', icon: PackageCheck },
  { route: '/mcp-hub', label: 'MCP Hub', icon: PlugZap },
];

export const AmbientNav: React.FC<AmbientNavProps> = ({
  user,
  route,
  onNavigate,
  cartCount,
  hasActiveOrder,
  voiceOutEnabled,
  onToggleVoiceOut,
  onLogout,
  llmConfigured,
}) => {
  return (
    <header className="relative z-30 mx-auto flex w-full max-w-[1520px] shrink-0 items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 md:px-6 md:pt-3.5 md:pb-2">
      {/* Brand */}
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="glass-pill flex items-center gap-2 rounded-full px-3 py-1.5 text-left transition hover:bg-white/90 md:gap-3 md:px-4 md:py-2"
      >
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 via-amber-500 to-rose-500 text-white shadow-md md:h-9 md:w-9">
          <Sparkles className="h-3.5 w-3.5 md:h-4.5 md:w-4.5" />
        </div>
        <div className="leading-tight">
          <div className="font-display flex items-center gap-1.5 text-xs font-extrabold tracking-tight text-slate-900 md:text-sm">
            Twiggy Genie
            <span
              className={`h-2 w-2 rounded-full ${llmConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`}
              title={llmConfigured ? 'LLM Connected + MCP Ready' : 'MCP Ready (add LLM key for chat)'}
            />
          </div>
          <div className="hidden text-[10.5px] font-medium text-slate-500 sm:block">
            Spatial AI · /mcp
          </div>
        </div>
      </button>

      {/* Desktop Multi-Page Navigation Pill */}
      <nav aria-label="Primary navigation" className="glass-pill hidden items-center gap-1 rounded-full p-1 lg:flex">
        {DESKTOP_LINKS.map(({ route: r, label, icon: Icon }) => {
          const active = route === r;
          return (
            <button
              key={r}
              type="button"
              onClick={() => onNavigate(r)}
              className={`relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              {r === '/orders' && hasActiveOrder && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Right Action Pills */}
      <div className="flex items-center gap-1.5 md:gap-2">
        <button
          type="button"
          onClick={() => onNavigate('/profile')}
          className="glass-pill flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-white/90 md:gap-2 md:px-3.5 md:py-2 md:text-xs"
          title="Edit profile, city, diet, allergens & budget"
        >
          <span
            className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase md:px-2 md:text-[10px] ${
              DIET_BADGE[user.diet] || DIET_BADGE.veg
            }`}
          >
            {user.diet === 'eggetarian' ? 'egg' : user.diet}
          </span>
          <span className="max-w-[78px] truncate font-semibold text-slate-900 sm:max-w-none">
            {user.city}
          </span>
          {user.allergens.length > 0 && (
            <span className="hidden items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 xl:inline-flex">
              <ShieldCheck className="h-3 w-3" />
              No {user.allergens.join(', ')}
            </span>
          )}
          <span className="hidden text-slate-500 sm:inline">₹{user.budget}</span>
        </button>

        {/* Desktop quick Cart link when not on Genie page */}
        {route !== '/' && route !== '/cart' && (
          <button
            type="button"
            onClick={() => onNavigate('/cart')}
            className="glass-pill relative hidden h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-slate-800 transition hover:bg-white/90 lg:flex"
            title="Open cart & checkout"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-orange-600" />
            <span>{cartCount}</span>
          </button>
        )}

        <button
          type="button"
          aria-label={voiceOutEnabled ? 'Mute voice replies' : 'Enable voice replies'}
          onClick={onToggleVoiceOut}
          className={`glass-pill flex h-8 w-8 items-center justify-center rounded-full transition md:h-9 md:w-9 ${
            voiceOutEnabled
              ? 'border-orange-300 bg-orange-500/90 text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
          title={voiceOutEnabled ? 'Voice replies ON (click to mute)' : 'Enable spoken voice replies'}
        >
          {voiceOutEnabled ? <Volume2 className="h-3.5 w-3.5 md:h-4 md:w-4" /> : <VolumeX className="h-3.5 w-3.5 md:h-4 md:w-4" />}
        </button>

        <button
          type="button"
          aria-label="Open MCP Developer Hub"
          onClick={() => onNavigate('/mcp-hub')}
          className="glass-pill flex h-8 w-8 items-center justify-center rounded-full text-emerald-600 transition hover:bg-white/90 lg:hidden"
          title="MCP Developer Hub"
        >
          <PlugZap className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label="Log out"
          onClick={onLogout}
          className="glass-pill hidden h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:text-rose-600 lg:flex"
          title="Log out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
