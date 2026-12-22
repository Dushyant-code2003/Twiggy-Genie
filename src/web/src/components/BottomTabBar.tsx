import React from 'react';
import {
  Compass,
  PackageCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { AppRoute } from '../lib/router';

interface BottomTabBarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  cartCount: number;
  hasActiveOrder: boolean;
}

const TABS: Array<{ route: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { route: '/', label: 'Genie', icon: Sparkles },
  { route: '/explore', label: 'Explore', icon: Compass },
  { route: '/cart', label: 'Cart', icon: ShoppingBag },
  { route: '/orders', label: 'Orders', icon: PackageCheck },
  { route: '/profile', label: 'Profile', icon: UserRound },
];

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  route,
  onNavigate,
  cartCount,
  hasActiveOrder,
}) => {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-3 bottom-2 z-40 lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="glass-panel-strong flex items-center justify-around rounded-[24px] px-1.5 py-1.5 shadow-2xl">
        {TABS.map(({ route: r, label, icon: Icon }) => {
          const active = route === r;
          return (
            <button
              key={r}
              type="button"
              onClick={() => onNavigate(r)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 transition-all ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 active:scale-95 hover:text-slate-900'
              }`}
            >
              <div className="relative">
                <Icon className="h-4.5 w-4.5" />
                {r === '/cart' && cartCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[9.5px] font-extrabold text-white shadow">
                    {cartCount}
                  </span>
                )}
                {r === '/orders' && hasActiveOrder && (
                  <span className="absolute -right-1 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-emerald-500 ring-2 ring-white" />
                )}
              </div>
              <span className="text-[10px] font-bold tracking-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
