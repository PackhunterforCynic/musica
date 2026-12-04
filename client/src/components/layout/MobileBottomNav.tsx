import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, LayoutDashboard, PlusCircle, LogIn } from 'lucide-react';
import { useIsMobileUI } from '../../store/uiStore';

export const MobileBottomNav: React.FC = () => {
  const isMobileUI = useIsMobileUI();
  const navigate = useNavigate();
  const location = useLocation();

  if (!isMobileUI) return null;
  if (location.pathname.startsWith('/room/')) return null;

  const items = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Studio', path: '/dashboard', icon: LayoutDashboard },
    { label: 'Create', path: '/create', icon: PlusCircle },
    { label: 'Join', path: '/join', icon: LogIn },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="shrink-0 z-30 bg-[#0A0F1D]/95 backdrop-blur-xl border-t border-white/10 pb-safe px-2 py-1.5 flex items-center justify-around shadow-2xl"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          item.path === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(item.path);
        return (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-2xl min-w-[60px] transition-all ${
              active
                ? 'text-violet-300 bg-violet-600/20 border border-violet-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className={`w-5 h-5 mb-0.5 ${active ? 'text-violet-400' : ''}`} />
            <span className="text-[11px] font-bold">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
