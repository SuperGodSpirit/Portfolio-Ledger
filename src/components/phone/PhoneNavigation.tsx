import { Bell, ChevronRight, Ellipsis, Eye, EyeOff, House, LogOut, TrendingUp, Users, WalletCards, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useInAppNotifications } from "../../hooks/useInAppNotifications";
import { useStealth } from "../../context/StealthContext";
import PhoneSheet from "./PhoneSheet";

type PhoneNavigationProps = {
  basePath: string;
  hasGroupAccess: boolean;
  links: { name: string; to: string; icon: LucideIcon }[];
  onLogout: () => void;
};

export const PhoneHeader = ({ basePath }: { basePath: string }) => (
  <header className="phone-topbar">
    <Link className="phone-wordmark" to={basePath || "/"}>
      <span className="phone-brand-icon"><WalletCards size={19} aria-hidden="true" /></span>
      <span>Portfolio <strong>Ledger</strong></span>
    </Link>
  </header>
);

const PhoneNavigation = ({ basePath, hasGroupAccess, links, onLogout }: PhoneNavigationProps) => {
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const { unreadCount } = useInAppNotifications();
  const { isStealthMode, toggleStealthMode } = useStealth();
  const isOpen = menuPath === pathname;
  const tabs = [
    { name: "Home", to: basePath, icon: House, end: true },
    { name: "Personal", to: `${basePath}/personal`, icon: WalletCards },
    { name: "Market", to: `${basePath}/market`, icon: TrendingUp },
    { name: "Inbox", to: `${basePath}/notifications`, icon: Bell, unread: unreadCount },
  ];
  const moreLinks = links.filter((link) => !tabs.some((tab) => tab.to === link.to));
  if (hasGroupAccess) {
    moreLinks.unshift({ name: "Group portfolios", to: `${basePath}/groups`, icon: Users });
  }
  const closeMenu = () => setMenuPath(null);

  return (
    <>
      <nav className="phone-tabs" aria-label="Main navigation">
        {tabs.map(({ name, to, icon: Icon, end, unread }) => (
          <NavLink key={to} to={to} end={end} className="phone-tab"
            aria-label={unread ? `${name}, ${unread} unread` : undefined}>
            <span className="phone-tab-icon">
              <Icon size={21} aria-hidden="true" />
              {Boolean(unread) && <span className="phone-unread-dot" aria-hidden="true" />}
            </span>
            <span>{name}</span>
          </NavLink>
        ))}
        <button type="button" className="phone-tab" aria-haspopup="dialog" aria-expanded={isOpen}
          data-active={moreLinks.some(({ to }) => pathname === to || pathname.startsWith(`${to}/`))}
          onClick={() => setMenuPath(pathname)}>
          <span className="phone-tab-icon"><Ellipsis size={22} aria-hidden="true" /></span>
          <span>More</span>
        </button>
      </nav>
      <PhoneSheet title="More" isOpen={isOpen} onClose={closeMenu}>
        <nav aria-label="More pages" className="phone-menu">
          {moreLinks.map(({ name, to, icon: Icon }) => (
            <NavLink className="phone-menu-link" key={to} to={to} onClick={closeMenu}>
              <Icon size={19} aria-hidden="true" />
              <span>{name}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div className="phone-menu-actions">
          <button type="button" className="phone-menu-link" aria-pressed={isStealthMode} onClick={toggleStealthMode}>
            {isStealthMode ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
            <span>Privacy mode</span>
            <span className="phone-switch" aria-hidden="true" />
          </button>
          <button type="button" className="phone-menu-link" onClick={() => { closeMenu(); onLogout(); }}>
            <LogOut size={19} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </PhoneSheet>
    </>
  );
};

export default PhoneNavigation;
