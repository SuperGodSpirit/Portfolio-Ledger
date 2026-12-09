import { LogOut, WalletCards, LayoutDashboard, BarChart3, History, ArrowRightLeft, Shield, Menu, PieChart, Download, Settings, Eye, EyeOff, Users, BookOpen } from "lucide-react";
import { useState, useRef, useEffect, useLayoutEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useStealth } from "../context/StealthContext";
import Button from "../components/ui/Button";
import AppVersion from "../components/ui/AppVersion";
import RoleBadge from "../components/dashboard/RoleBadge";
import { useSessionTimeout } from "../hooks/useSessionTimeout";
import SessionTimeoutModal from "../components/ui/SessionTimeoutModal";
import NotificationBell from "../components/dashboard/NotificationBell";
import { usePhoneLayout } from "../hooks/usePhoneLayout";
import PhoneNavigation, { PhoneHeader } from "../components/phone/PhoneNavigation";
import { listInvestorLedgers } from "../services/investorService";

type DashboardLayoutProps = {
  title: string;
  subtitle: string;
  readOnly?: boolean;
  basePath?: string;
  headerRight?: ReactNode;
  phoneTitle?: string;
  phoneHome?: boolean;
  children: ReactNode;
};

const DashboardLayout = ({
  title,
  subtitle,
  readOnly = false,
  headerRight,
  phoneTitle,
  phoneHome = false,
  children,
}: DashboardLayoutProps) => {
  const { ledgerUser, logout } = useAuth();
  const { isStealthMode, toggleStealthMode } = useStealth();
  const { showWarning, resetTimer, forceLogout } = useSessionTimeout();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const isPhone = usePhoneLayout();
  const viewerUid = ledgerUser?.role === "viewer" ? ledgerUser.uid : undefined;
  const [investorAccessUid, setInvestorAccessUid] = useState<string>();

  useEffect(() => {
    if (!viewerUid) return;
    let current = true;
    void listInvestorLedgers().then(
      investors => { if (current) setInvestorAccessUid(investors.length ? viewerUid : undefined); },
      () => { if (current) setInvestorAccessUid(undefined); },
    );
    return () => { current = false; };
  }, [viewerUid]);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  useLayoutEffect(() => {
    if (isPhone) window.scrollTo(0, 0);
  }, [isPhone, location.pathname]);

  useEffect(() => {
    if (isPhone) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isPhone]);

  const basePath = ledgerUser ? `/${ledgerUser.role}` : "";
  const navLinks = [
    { name: "Dashboard", to: basePath, icon: LayoutDashboard, exact: true },
    { name: "Market IPOs", to: `${basePath}/market`, icon: BarChart3 },
    { name: "Personal Ledger", to: `${basePath}/personal`, icon: WalletCards },
    { name: "Analytics", to: `${basePath}/analytics`, icon: BarChart3 },
    { name: "History", to: `${basePath}/ipos`, icon: History },
    { name: "Settlements", to: `${basePath}/settlements`, icon: ArrowRightLeft },
    { name: "Settings", to: `${basePath}/settings`, icon: Settings },
  ];

  if (ledgerUser && (ledgerUser.role !== "viewer" || ledgerUser.portfolios.length > 0)) {
    navLinks.splice(1, 0, { name: "Group portfolios", to: `${basePath}/groups`, icon: Users });
  }

  if (ledgerUser?.role === "owner" || ledgerUser?.role === "manager") {
    navLinks.splice(3, 0, { name: "Investor", to: `${basePath}/investors`, icon: BookOpen });
    navLinks.push({ name: "Audit", to: `${basePath}/audit`, icon: Shield });
    navLinks.push({ name: "Admin Center", to: `${basePath}/admin`, icon: PieChart });
    navLinks.push({ name: "Reports & Export", to: `${basePath}/reports`, icon: Download });
  } else if (viewerUid && investorAccessUid === viewerUid) {
    navLinks.splice(2, 0, { name: "My Investments", to: `${basePath}/investors`, icon: BookOpen });
  }

  return (
    <main className={isPhone ? "phone-shell" : "min-h-screen bg-ledger-ink text-ledger-steel"}>
      {isPhone ? <PhoneHeader basePath={basePath} /> : (
      <header className="sticky top-0 z-40 border-b border-white/5 bg-ledger-ink/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 max-sm:gap-2 px-4 py-4 sm:gap-6 sm:px-6">
          <div className="flex items-center gap-6 max-xl:min-w-0">
            <Link
              to={ledgerUser ? `/${ledgerUser.role}` : "/"}
              className="flex items-center gap-4 transition hover:opacity-80"
            >
              <div className="flex h-11 w-11 max-xl:shrink-0 items-center justify-center rounded border border-ledger-line bg-[#0a0d11]">
                <WalletCards className="h-5 w-5 text-ledger-green" aria-hidden="true" />
              </div>
              <div className="hidden sm:block">
                <p className="text-[10px] font-bold tracking-[0.25em] text-[#8793a3]">
                  PaisaFolio
                </p>
                <h1 className="text-xl font-semibold text-white tracking-tight">{title}</h1>
              </div>
            </Link>
          </div>
          <div className="flex items-center gap-3 max-sm:gap-2 max-xl:shrink-0">
            {ledgerUser && <NotificationBell basePath={basePath} />}
            {ledgerUser && (
              <div className="sm:relative sm:z-50" ref={menuRef}>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label="Navigation menu"
                  aria-expanded={isMenuOpen}
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                  <Menu className="h-4 w-4" />
                  <span className="hidden sm:inline">Menu</span>
                </Button>
                
                {isMenuOpen && (
                  <div className="absolute right-4 top-full mt-3 max-h-[calc(100dvh-6rem)] w-56 overflow-y-auto max-sm:z-50 max-sm:max-w-[calc(100%-2rem)] rounded border border-ledger-line bg-[#0a0d11] p-2 shadow-xl shadow-black/50 sm:right-0">
                    <nav className="space-y-1">
                      {navLinks.map((link) => (
                        <NavLink
                          key={link.name}
                          to={link.to}
                          end={link.exact}
                          className={({ isActive }) =>
                            `flex items-center gap-3 rounded px-4 py-2.5 text-sm font-medium transition-colors ${
                              isActive
                                ? "bg-ledger-green/10 text-ledger-green"
                                : "text-[#8793a3] hover:bg-[#151a20] hover:text-white"
                            }`
                          }
                        >
                          <link.icon className="h-4 w-4" />
                          {link.name}
                        </NavLink>
                      ))}
                    </nav>
                    <button type="button" aria-pressed={isStealthMode} onClick={toggleStealthMode}
                      className="flex w-full items-center gap-3 rounded px-4 py-2.5 text-sm font-medium text-[#8793a3] hover:bg-[#151a20] hover:text-white">
                      {isStealthMode ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      Privacy mode
                    </button>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-ledger-line px-3 pb-1 pt-3">
                      <span className="text-xs text-ledger-gray">PaisaFolio</span>
                      <AppVersion />
                    </div>
                  </div>
                )}
              </div>
            )}
            {ledgerUser && !readOnly && ledgerUser.role !== 'owner' && ledgerUser.role !== 'manager' ? <RoleBadge role={ledgerUser.role} /> : null}
            <Button type="button" variant="secondary" onClick={logout} aria-label="Sign out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      )}

      <div className={isPhone ? "phone-content" : "mx-auto flex max-w-[1400px] max-xl:[overflow-wrap:anywhere]"}>
        <div className={isPhone ? undefined : "flex-1 p-4 max-xl:min-w-0 sm:p-6 md:p-8"}>
          {isPhone ? (!phoneHome && (
            <section className="phone-page-heading">
              <h1>{phoneTitle ?? subtitle}</h1>
              {phoneTitle && subtitle !== phoneTitle && <p>{subtitle}</p>}
              {headerRight}
            </section>
          )) : (
          <section className="mb-6 flex flex-col justify-between gap-4 border-b border-ledger-line pb-6 md:mb-8 md:flex-row md:items-end">
            <div className="max-xl:min-w-0">
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#8793a3]">{ledgerUser?.name}</p>
              <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{subtitle}</h2>
            </div>
            {headerRight && (
              <div className="max-xl:min-w-0">
                {headerRight}
              </div>
            )}
          </section>
          )}
          {children}
        </div>
      </div>

      <SessionTimeoutModal
        isOpen={showWarning}
        onStayLoggedIn={resetTimer}
        onLogoutNow={forceLogout}
      />

      <footer className={isPhone ? "phone-footer" : "mt-auto py-6 border-t border-ledger-line text-center px-4"}>
        <p className="text-[10px] uppercase tracking-widest text-[#596574] leading-relaxed max-w-4xl mx-auto">
          Information provided by PaisaFolio is for tracking, reporting, and analytical purposes only and does not constitute financial, legal, accounting, tax, or investment advice.
        </p>
      </footer>
      {isPhone && ledgerUser && (
        <PhoneNavigation
          basePath={basePath}
          links={navLinks}
          onLogout={logout}
        />
      )}
    </main>
  );
};

export default DashboardLayout;
