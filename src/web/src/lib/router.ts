import { useCallback, useEffect, useState } from 'react';

export type AppRoute = '/' | '/explore' | '/cart' | '/orders' | '/mcp-hub' | '/profile';

const VALID_ROUTES: AppRoute[] = ['/', '/explore', '/cart', '/orders', '/mcp-hub', '/profile'];

function normalizePath(pathname: string): AppRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  if (cleaned === '/genie' || cleaned === '/chat') return '/';
  if (cleaned === '/mcp') return '/mcp-hub';
  return VALID_ROUTES.includes(cleaned as AppRoute) ? (cleaned as AppRoute) : '/';
}

export function useAppRouter(): [AppRoute, (to: AppRoute) => void] {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/',
  );

  useEffect(() => {
    const onPop = () => setRoute(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: AppRoute) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
  }, []);

  return [route, navigate];
}
