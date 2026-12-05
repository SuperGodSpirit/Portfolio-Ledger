import { useState, useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import type { IpoDeepDive } from "../types/ipo-deep-dive";
import { ArrowLeft, Loader2, Download, ShieldAlert, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer } from "recharts";
import { useAuth } from "../context/AuthContext";

const AccordionItem = ({ title, children, defaultOpen = false }: { title: string, children: React.ReactNode, defaultOpen?: boolean }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-ledger-line rounded bg-ledger-panel overflow-hidden mb-4 print:border-none print:bg-transparent print:mb-6">
      <button 
        onClick={() => setIsOpen(!isOpen)} 
        className="w-full flex items-center justify-between p-4 bg-ledger-bg/50 hover:bg-ledger-bg transition-colors print:hidden"
      >
        <h3 className="font-bold text-white text-lg">{title}</h3>
        {isOpen ? <ChevronUp className="h-5 w-5 text-ledger-muted" /> : <ChevronDown className="h-5 w-5 text-ledger-muted" />}
      </button>
      {/* For printing, always show content and hide toggle */}
      <h3 className="hidden print:block font-bold text-black text-xl border-b border-gray-300 pb-2 mb-4">{title}</h3>
      <div className={`${isOpen ? 'block' : 'hidden'} print:block p-4 sm:p-6 text-sm text-ledger-text leading-relaxed whitespace-pre-wrap`}>
        {children}
      </div>
    </div>
  );
};

export default function DeepDiveReport() {
  const { id } = useParams<{ id: string }>();
  const { ledgerUser } = useAuth();
  const [reportDoc, setReportDoc] = useState<IpoDeepDive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const marketPath = ledgerUser ? `/${ledgerUser.role}/market` : "/";

  useEffect(() => {
    const fetchReport = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const docRef = doc(db, "ipoDeepDives", id);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          setReportDoc(snap.data() as IpoDeepDive);
        } else {
          setError("Report not found");
        }
      } catch (err: any) {
        setError(err.message || "Failed to load report");
      } finally {
        setLoading(false);
      }
    };
    fetchReport();
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-ledger-bg flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-ledger-primary" />
      </div>
    );
  }

  if (error || !reportDoc?.report?.charts?.riskRadar || !reportDoc.report.swot || !reportDoc.metadata || !reportDoc.sourceSnapshot) {
    return (
      <div className="min-h-screen bg-ledger-bg flex items-center justify-center flex-col gap-4 max-sm:px-4 max-sm:text-center">
        <ShieldAlert className="h-12 w-12 text-red-500" />
        <p className="text-white text-lg">{error || "Report is generating or failed."}</p>
        <Link to={marketPath} className="inline-flex min-h-11 items-center gap-2 text-ledger-green">
          <ArrowLeft size={17} aria-hidden="true" /> Market IPOs
        </Link>
      </div>
    );
  }

  const { report, metadata, sourceSnapshot } = reportDoc;
  const ipoName = sourceSnapshot.marketIpo.name;

  // Prepare Radar Data
  const radarData = [
    { subject: 'Financial', A: report.charts.riskRadar.Financial, fullMark: 100 },
    { subject: 'Operational', A: report.charts.riskRadar.Operational, fullMark: 100 },
    { subject: 'Competition', A: report.charts.riskRadar.Competition, fullMark: 100 },
    { subject: 'Regulatory', A: report.charts.riskRadar.Regulatory, fullMark: 100 },
    { subject: 'Execution', A: report.charts.riskRadar.Execution, fullMark: 100 },
  ];

  return (
    <div className="phone-report min-h-screen bg-ledger-bg pb-20 font-sans text-ledger-text max-xl:[overflow-wrap:anywhere] print:bg-white print:text-black">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-ledger-panel/90 backdrop-blur-md border-b border-ledger-line p-4 print:static print:bg-white print:border-b-2 print:border-gray-800">
        <Link to={marketPath} className="hidden min-h-11 items-center gap-2 text-sm text-ledger-green max-sm:inline-flex print:hidden">
          <ArrowLeft size={17} aria-hidden="true" /> Market IPOs
        </Link>
        <div className="mx-auto flex max-w-5xl items-center justify-between max-xl:items-start max-xl:gap-3">
          <div className="max-xl:min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white print:text-black">
              Deep Dive: {ipoName}
            </h1>
            <div className="mt-1 flex items-center gap-3 max-xl:flex-wrap max-xl:gap-y-1 text-xs text-ledger-muted print:text-gray-600">
              <span className="bg-ledger-primary/10 text-ledger-primary px-2 py-0.5 rounded border border-ledger-primary/20 print:border-none print:p-0">
                Generated {new Date(metadata.generatedAt).toLocaleString()}
              </span>
              <span>{metadata.searchGrounding === false ? "Stored PaisaFolio data · no live search" : "Market snapshot"}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 max-sm:contents print:hidden">
            <Link to={marketPath} className="hidden items-center gap-2 text-sm text-ledger-green sm:inline-flex">
              <ArrowLeft size={17} aria-hidden="true" /> Market IPOs
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              aria-label="Download PDF"
              className="flex items-center gap-2 max-xl:shrink-0 rounded bg-ledger-primary px-4 py-2 font-semibold text-ledger-bg transition-colors hover:bg-ledger-primary/90 print:hidden"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Download PDF</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 mt-6 space-y-6">
        
        {/* Timestamp Disclaimer Banner */}
        <div className="bg-ledger-panel border border-ledger-primary/30 p-3 rounded flex items-start gap-3 text-sm text-ledger-muted mb-6 print:hidden">
          <AlertTriangle className="h-5 w-5 text-yellow-500 shrink-0 mt-0.5" />
          <p>
            <strong className="text-white">Disclaimer:</strong> This report uses the data available when it was generated. Regenerate it to refresh the analysis. Always verify critical facts such as RHP data and grey market premiums before making investment decisions.
          </p>
        </div>

        {/* Top Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <div className="p-4 border border-ledger-line rounded bg-ledger-panel print:border-gray-300">
            <span className="text-xs text-ledger-muted uppercase tracking-wider block mb-1">Final Verdict</span>
            <span className={`text-lg font-bold ${report.finalVerdict === 'Favorable' ? 'text-ledger-green' : report.finalVerdict === 'Cautious' || report.finalVerdict === 'Uncertain' ? 'text-yellow-500' : 'text-ledger-primary'} print:text-black`}>
              {report.finalVerdict}
            </span>
          </div>
          <div className="p-4 border border-ledger-line rounded bg-ledger-panel print:border-gray-300">
            <span className="text-xs text-ledger-muted uppercase tracking-wider block mb-1">Overall Risk</span>
            <span className={`text-lg font-bold ${report.overallRisk === 'Low' ? 'text-ledger-green' : report.overallRisk === 'High' ? 'text-red-500' : 'text-yellow-500'} print:text-black`}>
              {report.overallRisk}
            </span>
          </div>
          <div className="p-4 border border-ledger-line rounded bg-ledger-panel print:border-gray-300">
            <span className="text-xs text-ledger-muted uppercase tracking-wider block mb-1">AI Confidence</span>
            <span className="text-lg font-bold text-white print:text-black">{report.confidenceScore}%</span>
            <p className="text-[10px] text-ledger-muted mt-1 leading-tight print:text-gray-500">
              Confidence reflects the completeness and consistency of available public information. It is not a prediction of investment performance.
            </p>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="bg-yellow-500/10 border border-yellow-500/20 p-4 rounded-lg flex gap-3 text-yellow-500 mb-8 print:border-gray-400 print:text-gray-800 print:bg-gray-100">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong>AI-Generated Research Note</strong>
            <p className="mt-1">
              This report was generated by Artificial Intelligence based on publicly available information. It may contain inaccuracies and is intended for informational purposes only. This does not constitute investment advice, a recommendation to buy or sell, or a guarantee of future performance.
            </p>
          </div>
        </div>

        {/* Accordions */}
        <AccordionItem title="Executive Summary" defaultOpen>
          {report.executiveSummary}
        </AccordionItem>

        <AccordionItem title="Business & Industry Overview">
          <div className="space-y-4">
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Business Overview</h4>
              {report.businessOverview}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Industry Overview</h4>
              {report.industryOverview}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Promoter Background</h4>
              {report.promoterBackground}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Competitive Advantages</h4>
              {report.competitiveAdvantages}
            </div>
          </div>
        </AccordionItem>

        <AccordionItem title="Financial Analysis">
          <div className="space-y-4">
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Revenue Analysis</h4>
              {report.revenueAnalysis}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Profitability</h4>
              {report.profitability}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Debt</h4>
              {report.debt}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Valuation</h4>
              {report.valuation}
            </div>
          </div>
        </AccordionItem>

        <AccordionItem title="SWOT Analysis">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="bg-ledger-green/5 border border-ledger-green/20 p-4 rounded print:border-gray-300">
              <h4 className="font-bold text-ledger-green mb-3 flex items-center gap-2 print:text-black"><CheckCircle2 className="h-4 w-4" /> Strengths</h4>
              <ul className="list-disc pl-4 space-y-1">
                {report.swot.strengths.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="bg-red-500/5 border border-red-500/20 p-4 rounded print:border-gray-300">
              <h4 className="font-bold text-red-500 mb-3 flex items-center gap-2 print:text-black"><ShieldAlert className="h-4 w-4" /> Weaknesses</h4>
              <ul className="list-disc pl-4 space-y-1">
                {report.swot.weaknesses.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
            <div className="bg-ledger-primary/5 border border-ledger-primary/20 p-4 rounded print:border-gray-300">
              <h4 className="font-bold text-ledger-primary mb-3 print:text-black">Opportunities</h4>
              <ul className="list-disc pl-4 space-y-1">
                {report.swot.opportunities.map((o, i) => <li key={i}>{o}</li>)}
              </ul>
            </div>
            <div className="bg-orange-500/5 border border-orange-500/20 p-4 rounded print:border-gray-300">
              <h4 className="font-bold text-orange-500 mb-3 print:text-black">Threats</h4>
              <ul className="list-disc pl-4 space-y-1">
                {report.swot.threats.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          </div>
        </AccordionItem>

        <AccordionItem title="Risk Matrix & Charts" defaultOpen>
          <div className="flex flex-col md:flex-row gap-8 items-center">
            <div className="flex-1">
              {report.riskMatrixText}
            </div>
            <div className="w-full md:w-1/2 h-[300px] print:h-[400px]">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="70%" data={radarData}>
                  <PolarGrid stroke="#333" className="print:stroke-gray-300" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#888', fontSize: 12 }} className="print:fill-black" />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar name="Risk Level" dataKey="A" stroke="#00d8ff" fill="#00d8ff" fillOpacity={0.4} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </AccordionItem>

        <AccordionItem title="Market Sentiment & Investment Thesis">
           <div className="space-y-4">
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Grey Market Discussion</h4>
              {report.greyMarketDiscussion}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Subscription Analysis</h4>
              {report.subscriptionAnalysis}
            </div>
            <div>
              <h4 className="font-bold text-white mb-2 print:text-black">Investment Thesis</h4>
              {report.investmentThesis}
            </div>
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                <div className="p-4 bg-ledger-bg border border-ledger-line rounded print:border-gray-300">
                    <h5 className="font-bold text-white mb-2 print:text-black">Short Term View</h5>
                    {report.shortTermView}
                </div>
                <div className="p-4 bg-ledger-bg border border-ledger-line rounded print:border-gray-300">
                    <h5 className="font-bold text-white mb-2 print:text-black">Long Term View</h5>
                    {report.longTermView}
                </div>
              </div>
           </div>
        </AccordionItem>
      </main>

      {/* Data Sources Section */}
      {report.dataSources && report.dataSources.length > 0 && (
        <div className="max-w-5xl mx-auto p-4 mt-4">
          <h3 className="text-xl font-bold text-white mb-4 print:text-black">Data Sources & References</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {(['Official Documents', 'Stock Exchanges', 'Financial Data', 'News', 'Other'] as const).map(category => {
              const categorySources = report.dataSources?.filter(s => s.category === category);
              if (!categorySources || categorySources.length === 0) return null;
              
              return (
                <div key={category} className="mb-4">
                  <h4 className="text-sm font-semibold text-ledger-primary mb-2 uppercase tracking-wide print:text-gray-800">{category}</h4>
                  <ul className="space-y-2">
                    {categorySources.map((source, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-sm">
                        <span className="text-ledger-muted mt-1 text-[10px]">●</span>
                        <a 
                          href={source.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="text-white hover:text-ledger-primary hover:underline transition-colors print:text-black break-words line-clamp-2"
                          title={source.title}
                        >
                          {source.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Metadata */}
      <footer className="max-w-5xl mx-auto p-4 mt-8 pt-8 border-t border-ledger-line border-dashed text-xs text-ledger-muted print:border-gray-400 print:text-gray-600">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <strong className="block text-white print:text-black mb-1">Analysis Generated</strong>
            {new Date(metadata.generatedAt).toLocaleString()}
          </div>
          <div>
            <strong className="block text-white print:text-black mb-1">Grounding Engine</strong>
            Google Search Enabled
          </div>
          <div>
            <strong className="block text-white print:text-black mb-1">AI Model</strong>
            {metadata.provider} {metadata.model}
          </div>
          <div>
            <strong className="block text-white print:text-black mb-1">System Version</strong>
            Prompt v{metadata.promptVersion} | Gen v{metadata.generatorVersion}
          </div>
        </div>
      </footer>
    </div>
  );
}
