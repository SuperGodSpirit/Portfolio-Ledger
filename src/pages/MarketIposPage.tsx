import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getMarketIpos, getMarketIpoMetadata } from "../services/marketIpoService";
import type { MarketIpo, MarketIpoFetchMetadata } from "../types/market-ipo";
import Spinner from "../components/ui/Spinner";
import Button from "../components/ui/Button";
import { getTrueIpoStatus, filterTrueActiveIpos, filterTrueUpcomingIpos } from "../utils/ipoUtils";
import MarketIpoDetailModal from "../components/ipo/MarketIpoDetailModal";
import ApplyPersonalIpoModal from "../components/ipo/ApplyPersonalIpoModal";
import DashboardLayout from "../layouts/DashboardLayout";
import { Plus, UserCheck } from "lucide-react";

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

  const IpoCard = ({ ipo }: { ipo: MarketIpo }) => {
    let gmpVal: number | null = null;
    if (ipo.gmp && ipo.gmp !== 'N/A' && ipo.gmp !== '-') {
      const match = ipo.gmp.match(/(-?\d+(\.\d+)?)/);
      if (match) {
        gmpVal = parseFloat(match[0]);
      }
    }

    return (
      <div 
        className="cursor-pointer rounded border border-ledger-line bg-ledger-panel p-4 transition-all hover:border-ledger-primary hover:shadow-lg"
        onClick={() => setSelectedIpo(ipo)}
      >
        <div className="flex items-start justify-between">
          <h3 className="font-semibold text-white pr-2">{ipo.name}</h3>
          <div className="text-right">
            <span className="block text-sm font-medium text-white">{ipo.priceBand !== 'N/A' && ipo.priceBand !== '-' ? `₹${ipo.priceBand.replace(/[^0-9.-]/g, '')}` : 'N/A'}</span>
            <span className="block text-xs text-ledger-muted mt-0.5">
              Min: <span className="text-white">{ipo.minInvestment ? (ipo.minInvestment.startsWith('₹') ? ipo.minInvestment : `₹${ipo.minInvestment}`) : 'N/A'}</span>
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-ledger-muted">
          <div>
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
          </div>
          <div className="text-right">
            <span className="inline-block rounded bg-[#0a0d11] px-2 py-1 uppercase text-[10px] tracking-wider border border-ledger-line text-[#8793a3]">
              {ipo.status}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <DashboardLayout 
      title={titleByBasePath[basePath] || "Dashboard"} 
      subtitle="Market IPOs"
      headerRight={
        <div className="flex items-center gap-3">
          <Button
            type="button"
            onClick={() => setIsManualApplyOpen(true)}
            className="!py-1.5 !px-3 !text-xs bg-ledger-primary hover:bg-ledger-primary/90 text-white font-medium"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Record Application
          </Button>
          {metadata && (
            <p className="hidden sm:block text-xs text-ledger-muted text-right">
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
      <div className="space-y-8">
        <div>
          <h2 className="mb-4 text-2xl font-bold text-white border-b border-ledger-line pb-2 text-center">Active IPOs</h2>
          {activeIpos.length === 0 ? (
            <p className="text-sm text-ledger-muted text-center">No active IPOs found.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeIpos.map(ipo => <IpoCard key={ipo.id} ipo={ipo} />)}
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-4 text-2xl font-bold text-white border-b border-ledger-line pb-2 text-center">Upcoming IPOs</h2>
          {upcomingIpos.length === 0 ? (
            <p className="text-sm text-ledger-muted text-center">No upcoming IPOs found.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingIpos.map(ipo => <IpoCard key={ipo.id} ipo={ipo} />)}
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-4 text-2xl font-bold text-white border-b border-ledger-line pb-2 text-center">Recently Closed (Last 5)</h2>
          {recentIpos.length === 0 ? (
            <p className="text-sm text-ledger-muted text-center">No recent IPOs found.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentIpos.map(ipo => <IpoCard key={ipo.id} ipo={ipo} />)}
            </div>
          )}
        </div>
      </div>

      <MarketIpoDetailModal 
        isOpen={!!selectedIpo}
        onClose={() => setSelectedIpo(null)}
        ipo={selectedIpo}
        canApply={canApply}
        basePath={basePath}
      />

      <ApplyPersonalIpoModal
        isOpen={isManualApplyOpen}
        onClose={() => setIsManualApplyOpen(false)}
      />
    </DashboardLayout>
  );
};

export default MarketIposPage;
