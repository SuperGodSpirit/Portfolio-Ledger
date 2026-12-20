import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import type { MarketIpo } from "../../types/market-ipo";
import { getPortfolios } from "../../services/portfolioService";
import type { Portfolio } from "../../types/portfolio";
import { Loader2, UserCheck, Users } from "lucide-react";
import IpoOutlookSection from "./IpoOutlookSection";
import ApplyPersonalIpoModal from "./ApplyPersonalIpoModal";
import { getTrueIpoStatus } from "../../utils/ipoUtils";
import { parseGmp } from "../../utils/marketGmp";
import { useAuth } from "../../context/AuthContext";
import { getPersonalIposForUser } from "../../services/personalIpoService";
import type { PersonalIpoRecord } from "../../types/personal-ipo";

type MarketIpoDetailModalProps = {
  ipo: MarketIpo | null;
  isOpen: boolean;
  onClose: () => void;
  canApply: boolean;
  basePath: string;
};

const MarketIpoDetailModal = ({ ipo, isOpen, onClose, canApply, basePath }: MarketIpoDetailModalProps) => {
  const navigate = useNavigate();
  const { ledgerUser } = useAuth();
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string>("");
  const [isPersonalApplyOpen, setIsPersonalApplyOpen] = useState(false);
  const [personalIpos, setPersonalIpos] = useState<PersonalIpoRecord[]>([]);
  const [isCheckingPersonal, setIsCheckingPersonal] = useState(false);
  const [trackingError, setTrackingError] = useState(false);
  const [personalRefresh, setPersonalRefresh] = useState(0);
  const userId = ledgerUser?.uid;

  useEffect(() => {
    if (!isOpen || !userId) return;
    let cancelled = false;
    setIsCheckingPersonal(true);
    setTrackingError(false);
    getPersonalIposForUser(userId)
      .then((records) => { if (!cancelled) setPersonalIpos(records); })
      .catch(() => { if (!cancelled) setTrackingError(true); })
      .finally(() => { if (!cancelled) setIsCheckingPersonal(false); });
    return () => { cancelled = true; };
  }, [isOpen, userId, personalRefresh]);

  useEffect(() => {
    if (isOpen && canApply) {
      setLoading(true);
      getPortfolios()
        .then((data) => {
          setPortfolios(data);
          if (data.length > 0) {
            setSelectedPortfolioId(data[0].id);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen, canApply]);

  if (!ipo) return null;

  const handleApply = () => {
    if (!selectedPortfolioId) return;
    const portfolio = portfolios.find(p => p.id === selectedPortfolioId);
    if (!portfolio) return;

    navigate(`${basePath}/ipos/add`, {
      state: {
        prefillIpoName: ipo.name,
        prefillLotValue: priceVal && lotSize ? Math.round(priceVal * lotSize * 100) / 100 : null,
        prefillPortfolioId: portfolio.id,
        prefillPortfolioName: portfolio.name,
      }
    });
    onClose();
  };

  const parsePrice = (str: string | null | undefined) => {
    if (!str || str === 'N/A' || str === '-') return null;
    const match = str.replace(/,/g, "").match(/(\d+(\.\d+)?)/g);
    if (match && match.length > 0) {
      return parseFloat(match[match.length - 1]); // take upper band
    }
    return null;
  };

  const priceVal = parsePrice(ipo.priceBand);
  const gmpVal = parseGmp(ipo.gmp);
  const lotSize = Number(ipo.lotSize?.replace(/,/g, "").match(/^\s*\d+/)?.[0]) || undefined;
  const trackedIpo = personalIpos.find((record) => record.marketIpoId === ipo.id);
  
  let estListing = 'N/A';
  let percentage = '';
  if (priceVal !== null && gmpVal !== null && priceVal > 0) {
    const total = priceVal + gmpVal;
    const pct = ((gmpVal / priceVal) * 100).toFixed(2);
    estListing = `₹${total}`;
    percentage = ` (${gmpVal >= 0 ? '+' : ''}${pct}%)`;
  }

  const trueStatus = getTrueIpoStatus(ipo);
  const isEstimated = trueStatus === 'active' || trueStatus === 'upcoming';
  const canLogPersonal = trueStatus === 'active' || trueStatus === 'closed' || trueStatus === 'listed';
  const profitLabel = isEstimated ? "Est. Profit / Share" : "Profit / Share";
  const listingLabel = isEstimated ? "Est. Listing Price" : "Listing Price";

  return (
    <Modal title="IPO Details" isOpen={isOpen} onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-4 text-sm text-ledger-text">
        <div className="flex items-center justify-between border-b border-ledger-line pb-4">
          <div>
            <h3 className="text-xl font-bold text-white tracking-wide">{ipo.name}</h3>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                {ipo.status === 'active' && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ledger-primary opacity-75"></span>}
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${ipo.status === 'active' ? 'bg-ledger-primary' : ipo.status === 'upcoming' ? 'bg-yellow-400' : 'bg-ledger-muted'}`}></span>
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-ledger-muted">
                {ipo.status}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
          <div className="bg-ledger-bg/50 p-3 rounded-lg border border-ledger-line/50 transition-colors hover:border-ledger-line hover:bg-ledger-bg group">
            <span className="block text-[10px] uppercase tracking-wider text-ledger-muted mb-1 group-hover:text-ledger-primary/80 transition-colors">Issue Price</span>
            <span className="font-mono text-sm font-semibold text-white">{ipo.priceBand !== 'N/A' && ipo.priceBand !== '-' ? `₹${ipo.priceBand.replace(/[^0-9.-]/g, '')}` : 'N/A'}</span>
          </div>
          
          <div className="bg-ledger-bg/50 p-3 rounded-lg border border-ledger-line/50 transition-colors hover:border-ledger-line hover:bg-ledger-bg group">
            <span className="block text-[10px] uppercase tracking-wider text-ledger-muted mb-1 group-hover:text-ledger-primary/80 transition-colors" title="Grey Market Premium">{profitLabel}</span>
            <span className={`font-mono text-sm font-semibold ${gmpVal !== null && gmpVal > 0 ? 'text-ledger-green' : gmpVal !== null && gmpVal < 0 ? 'text-red-400' : 'text-white'}`}>
              {ipo.gmp && ipo.gmp !== 'N/A' && ipo.gmp !== '-' ? `₹${ipo.gmp.replace(/[^0-9.-]/g, '')}` : 'N/A'}
            </span>
          </div>

          <div className="bg-ledger-bg/50 p-3 rounded-lg border border-ledger-line/50 transition-colors hover:border-ledger-line hover:bg-ledger-bg group">
            <span className="block text-[10px] uppercase tracking-wider text-ledger-muted mb-1 group-hover:text-ledger-primary/80 transition-colors">{listingLabel}</span>
            <span className="font-mono text-sm font-semibold text-white flex items-baseline gap-1.5">
              {estListing}
              {percentage && (
                <span className={`text-[11px] font-medium ${gmpVal !== null && gmpVal > 0 ? 'bg-ledger-green/10 text-ledger-green px-1.5 py-0.5 rounded' : gmpVal !== null && gmpVal < 0 ? 'bg-red-400/10 text-red-400 px-1.5 py-0.5 rounded' : 'text-ledger-muted'}`}>
                  {percentage.replace('(', '').replace(')', '')}
                </span>
              )}
            </span>
          </div>

          <div className="bg-ledger-bg/50 p-3 rounded-lg border border-ledger-line/50 transition-colors hover:border-ledger-line hover:bg-ledger-bg group">
            <span className="block text-[10px] uppercase tracking-wider text-ledger-muted mb-1 group-hover:text-ledger-primary/80 transition-colors">Lot / Min Inv.</span>
            <span className="font-mono text-sm font-semibold text-white flex flex-col sm:flex-row sm:items-baseline gap-1">
              <span>{ipo.lotSize ? `${ipo.lotSize}` : 'N/A'}</span> 
              {ipo.minInvestment && <span className="text-[11px] text-ledger-muted font-normal">{ipo.minInvestment.startsWith('₹') ? ipo.minInvestment : `₹${ipo.minInvestment}`}</span>}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pb-2">
          <div className="bg-gradient-to-br from-ledger-panel to-ledger-bg p-2.5 rounded-lg border border-ledger-line/40 text-center">
            <span className="block text-[9px] uppercase tracking-widest text-ledger-muted/70 mb-0.5">Open</span>
            <span className="font-medium text-xs text-white/90">{ipo.openDate || '-'}</span>
          </div>
          <div className="bg-gradient-to-br from-ledger-panel to-ledger-bg p-2.5 rounded-lg border border-ledger-line/40 text-center">
            <span className="block text-[9px] uppercase tracking-widest text-ledger-muted/70 mb-0.5">Close</span>
            <span className="font-medium text-xs text-white/90">{ipo.closeDate || '-'}</span>
          </div>
          <div className="bg-gradient-to-br from-ledger-panel to-ledger-bg p-2.5 rounded-lg border border-ledger-line/40 text-center">
            <span className="block text-[9px] uppercase tracking-widest text-ledger-muted/70 mb-0.5">Listing</span>
            <span className="font-medium text-xs text-white/90">{ipo.listingDate || '-'}</span>
          </div>
        </div>

        {ipo.sourceLink && (
          <div className="text-xs">
            <a 
              href={ipo.sourceLink.startsWith('http') ? ipo.sourceLink : `https://www.chittorgarh.com${ipo.sourceLink}`} 
              target="_blank" 

              rel="noopener noreferrer"
              className="text-ledger-primary hover:underline"
            >
              View detailed report on IPOWatch
            </a>
          </div>
        )}

        {canLogPersonal && (
          <div className="mt-6 space-y-4 rounded-xl bg-ledger-bg p-4 border border-ledger-line">
            <div>
              <h4 className="font-medium text-white flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-ledger-primary" />
                Record Participation
              </h4>
              <p className="mt-1 text-xs text-ledger-muted leading-relaxed">
                Record your independent application. Track your Demat accounts, allotment results, and personal listing profits.
              </p>
            </div>

            {trackedIpo && !isCheckingPersonal && !trackingError && <p className="text-xs text-ledger-green">Already tracked in your personal ledger</p>}
            {trackingError && <p role="alert" className="text-xs text-ledger-amber">Could not check your ledger. Close and reopen this IPO to retry.</p>}
            <Button
              type="button"
              onClick={() => setIsPersonalApplyOpen(true)}
              disabled={isCheckingPersonal || trackingError || !userId}
              className="w-full bg-ledger-primary hover:bg-ledger-primary/90 text-white font-medium"
            >
              <UserCheck className="h-4 w-4 mr-2" />
              {isCheckingPersonal ? "Checking your ledger…" : trackedIpo ? "Edit Personal Application" : trueStatus === 'active' ? "I Applied (Personal Demat)" : "Log Personal Application"}
            </Button>

            {canApply && trueStatus === 'active' && (
              <div className="border-t border-white/5 pt-3 mt-3 space-y-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-ledger-gray flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-ledger-blue" />
                  Or Add to Shared Group Portfolio
                </span>
                {loading ? (
                  <div className="flex min-h-[44px] items-center justify-center p-2">
                    <Loader2 className="h-5 w-5 animate-spin text-ledger-primary" />
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      className="flex-1 rounded border border-ledger-line bg-ledger-panel px-3 py-2 text-xs text-white focus:border-ledger-primary focus:outline-none"
                      value={selectedPortfolioId}
                      onChange={(e) => setSelectedPortfolioId(e.target.value)}
                    >
                      <option value="" disabled>Select group portfolio...</option>
                      {portfolios.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <Button
                      onClick={handleApply}
                      disabled={!selectedPortfolioId}
                      variant="secondary"
                      className="text-xs !py-2"
                    >
                      Add to Group
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <IpoOutlookSection ipo={ipo} />

        <ApplyPersonalIpoModal
          isOpen={isPersonalApplyOpen}
          onClose={() => setIsPersonalApplyOpen(false)}
          onSuccess={() => setPersonalRefresh((count) => count + 1)}
          existingIpo={trackedIpo}
          prefill={{
            ipoName: ipo.name,
            pricePerShare: priceVal || 0,
            lotSize,
            listingDate: ipo.listingDate && /\d/.test(ipo.listingDate) ? ipo.listingDate : undefined,
            marketIpoId: ipo.id,
          }}
        />
      </div>
    </Modal>
  );
};

export default MarketIpoDetailModal;
