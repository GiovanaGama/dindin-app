import { NavLink, useLocation } from 'react-router';
import { Icon, type IconName } from './icons';

/** match: outras telas que acendem a mesma aba. */
const tabs: { to: string; label: string; icon: IconName; end?: boolean; match?: RegExp }[] = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/cartao', label: 'Cartão', icon: 'card', match: /^\/(cartao|transacoes|parcelamentos)/ },
  { to: '/renda', label: 'Renda', icon: 'income', match: /^\/(renda(\/|$)|conta\/)/ },
  { to: '/caixinhas', label: 'Caixinhas', icon: 'piggy' },
  { to: '/mais', label: 'Mais', icon: 'grid', match: /^\/(mais|conta$|reservas|categorias|atualizar-dados|renda-extra)/ },
];

export function TabBar() {
  const { pathname } = useLocation();
  return (
    <nav className="tabbar" aria-label="Navegação principal">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => `tab${isActive || t.match?.test(pathname) ? ' active' : ''}`}
        >
          <Icon name={t.icon} />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
