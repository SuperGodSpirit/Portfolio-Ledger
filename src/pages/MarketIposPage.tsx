import { lazy, Suspense, useState, useEffect } from "react";
import { getMarketIpos, getMarketIpoMetadata } from "../services/marketIpoService";
import type { MarketIpo, MarketIpoFetchMetadata } from "../types/market-ipo";
import Spinner from "../components/ui/Spinner";
import Button from "../components/ui/Button";
import { getTrueIpoStatus, filterTrueActiveIpos, filterTrueUpcomingIpos } from "../utils/ipoUtils";
import DashboardLayout from "../layouts/DashboardLayout";
import { Plus } from "lucide-react";
import { usePhoneLayout } from "../hooks/usePhoneLayout";

const MarketIpoDetailModal = lazy(() => import("../components/ipo/MarketIpoDetailModal"));
const ApplyPersonalIpoModal = lazy(() => import("../components/ipo/ApplyPersonalIpoModal"));

const titleByBasePath = {
  "/owner": "Owner Dashboard",
  "/manager": "Manager Dashboard",
  "/viewer": "Viewer Dashboard",
} as Record<string, string>;

const MarketIposPage = ({ basePath, canApply = true }: { basePath: string, canApply?: boolean }) => {
  const [ipos, setIpos] = useState<MarketIpo[]>([]);
  const [metadata, setMetadata] = useState<MarketIpoFetchMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIpo, setSelectedIpo] = useState<MarketIpo | null>(null);
  const [isManualApplyOpen, setIsManualApplyOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<"active" | "upcoming" | "closed">("active");
  const isPhone = usePhoneLayout();
  
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [fetchedIpos, fetchedMeta] = await Promise.all([
          getMarketIpos(),
          getMarketIpoMetadata()
        ]);
        setIpos(fetchedIpos);
        setMetadata(fetchedMeta);
      } catch (err) {
        console.error("Failed to fetch market IPOs", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const activeIpos = filterTrueActiveIpos(ipos);
  const upcomingIpos = filterTrueUpcomingIpos(ipos);
  const recentIpos = ipos.filter(i => getTrueIpoStatus(i) === 'closed' || getTrueIpoStatus(i) === 'listed')
                          .sort((a, b) => new Date(b.closeDate || 0).getTime() - new Date(a.closeDate || 0).getTime())
                          .slice(0, 5);
  const sections = [
    { id: "active", tab: "Active", title: "Active IPOs", rows: activeIpos, empty: "No active IPOs found." },
    { id: "upcoming", tab: "Upcoming", title: "Upcoming IPOs", rows: upcomingIpos, empty: "No upcoming IPOs found." },
    { id: "closed", tab: "Recent", title: "Recently Closed (Last 5)", rows: recentIpos, empty: "No recent IPOs found." },
  ] as const;

  if (loading) {
    return (
      <DashboardLayout title={titleByBasePath[basePath] || "Dashboard"} subtitle="Market IPOs">
        <div className="flex h-full items-center justify-center pt-20">
          <Spinner />
        </div>
      </DashboardLayout>
    );
  }

  const formatLastFetched = (iso: string) => {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  };

  const renderIpo = (ipo: MarketIpo) => {
    let gmpVal: number | null = null;
    if (ipo.gmp && ipo.gmp !== 'N/A' && ipo.gmp !== '-') {
      const match = ipo.gmp.match(/(-?\d+(\.\d+)?)/);
      if (match) {
        gmpVal = parseFloat(match[0]);
      }
    }

    return (
      <button
        key={ipo.id}
        type="button"
        className="phone-market-card block w-full cursor-pointer rounded border border-ledger-line bg-ledger-panel p-4 text-left transition-all hover:border-ledger-primary hover:shadow-lg"
        onClick={() => setSelectedIpo(ipo)}
      >
        <span className="flex items-start justify-between max-xl:flex-wrap max-xl:gap-y-1">
          <span className="font-semibold text-white pr-2 max-xl:min-w-0">{ipo.name}</span>
          <span className="text-right max-xl:ml-auto max-xl:whitespace-nowrap">
            <span className="block text-sm font-medium text-white">{ipo.priceBand !== 'N/A' && ipo.priceBand !== '-' ? `₹${ipo.priceBand.replace(/[^0-9.-]/g, '')}` : 'N/A'}</span>
            <span className="block text-xs text-ledger-muted mt-0.5">
              Min: <span className="text-white">{ipo.minInvestment ? (ipo.minInvestment.startsWith('₹') ? ipo.minInvestment : `₹${ipo.minInvestment}`) : 'N/A'}</span>
            </span>
          </span>
        </span>
        <span className="mt-3 flex items-center justify-between text-xs text-ledger-muted max-xl:flex-wrap max-xl:gap-2">
          <span>
            <span className="block">Close: {ipo.closeDate || 'N/A'}</span>
            <span className="block mt-0.5">
              GMP:{' '}
              <span 
                className={`font-semibold ${
                  gmpVal !== null && gmpVal > 0 
                    ? 'text-ledger-green' 
                    : gmpVal !== null && gmpVal < 0 
                      ? 'text-red-400' 
                      : 'text-white'
                }`}
              >
                {ipo.gmp || 'N/A'}
              </span>
            </span>
          </span>
          <span className="text-right">
            <span className="inline-block whitespace-nowrap rounded bg-[#0a0d11] px-2 py-1 uppercase text-[10px] tracking-wider border border-ledger-line text-[#8793a3]">
              {ipo.status}
            </span>
          </span>
        </span>
      </button>
    );
  };

  return (
    <DashboardLayout 
      title={titleByBasePath[basePath] || "Dashboard"} 
      subtitle="Market IPOs"
      headerRight={
        <div className="flex items-center gap-3 max-sm:flex-wrap max-sm:gap-y-2">
          <Button
            type="button"
            onClick={() => setIsManualApplyOpen(true)}
            className="!py-1.5 !px-3 !text-xs bg-ledger-primary hover:bg-ledger-primary/90 text-white font-medium"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Record Application
          </Button>
          {metadata && (
            <p className="text-xs text-ledger-muted sm:text-right">
              Last updated: {formatLastFetched(metadata.lastFetchedAt)}
            </p>
          )}
        </div>
      }
    >
      <div className="mb-6 rounded border border-ledger-amber/20 bg-ledger-amber/5 p-4">
        <p className="text-xs leading-relaxed text-ledger-amber/90">
          <strong>Important:</strong> Market information is provided for informational and research purposes only. Portfolio Ledger does not recommend, endorse, solicit, or advise participation in any IPO or security.
        </p>
      </div>
      {isPhone && (
        <div className="phone-market-tabs" role="group" aria-label="IPO status">
          {sections.map(({ id, tab }) => (
            <button type="button" key={id} aria-pressed={id === activeSection}
              onClick={() => setActiveSection(id)}>{tab}</button>
          ))}
        </div>
      )}
      <div className="space-y-8">
        {sections.filter(({ id }) => !isPhone || id === activeSection).map(({ id, title, rows, empty }) => (
          <section key={id} aria-label={title}>
            {!isPhone && <h2 className="mb-4 border-b border-ledger-line pb-2 text-center text-2xl font-bold text-white">{title}</h2>}
            {rows.length === 0 ? (
              <p className="text-center text-sm text-ledger-muted max-sm:text-[#adb8ac]">{empty}</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map(renderIpo)}</div>
            )}
          </section>
        ))}
      </div>

      <Suspense fallback={<p className="mt-3 text-sm text-ledger-gray" role="status">Opening…</p>}>
        {selectedIpo && (
          <MarketIpoDetailModal isOpen onClose={() => setSelectedIpo(null)}
            ipo={selectedIpo} canApply={canApply} basePath={basePath} />
        )}
        {isManualApplyOpen && (
          <ApplyPersonalIpoModal isOpen onClose={() => setIsManualApplyOpen(false)} />
        )}
      </Suspense>
    </DashboardLayout>
  );
};

export default MarketIposPage;
