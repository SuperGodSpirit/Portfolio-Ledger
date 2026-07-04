import type { ReactNode } from "react";
import { ListChecks, LineChart, Handshake } from "lucide-react";

const PremiumAuthLayout = ({ children }: { children: ReactNode }) => (
  <main className="min-h-screen bg-ledger-ink text-ledger-steel">
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
      {/* Left Pane: Form */}
      <section className="flex items-center justify-center px-6 py-10 sm:px-10 lg:px-14 relative z-20">
        <div className="w-full max-w-[420px]">{children}</div>
      </section>

      {/* Right Pane: Feature Showcase */}
      <aside className="relative hidden overflow-hidden border-l border-ledger-line bg-ledger-panel p-10 lg:flex lg:flex-col lg:justify-between">
        {/* Abstract Glowing Orbs */}
        <div className="absolute -top-40 -right-40 h-[500px] w-[500px] rounded-full bg-ledger-green/10 blur-[150px] animate-fade-up" style={{ animationDelay: '200ms' }} />
        <div className="absolute top-1/2 -left-32 h-[400px] w-[400px] -translate-y-1/2 rounded-full bg-ledger-blue/10 blur-[140px] animate-fade-up" style={{ animationDelay: '400ms' }} />
        <div className="absolute -bottom-40 -right-40 h-[600px] w-[600px] rounded-full bg-purple-500/10 blur-[160px] animate-fade-up" style={{ animationDelay: '600ms' }} />
        
        <div className="relative z-10 pt-12 animate-fade-up opacity-0" style={{ animationDelay: '100ms' }}>
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.28em] text-ledger-green">
            Welcome to
          </p>
          <h1 className="max-w-xl text-4xl font-semibold leading-tight text-white lg:text-5xl tracking-tight">
            Portfolio Ledger
          </h1>
          <p className="mt-5 text-[15px] text-ledger-muted max-w-sm leading-relaxed">
            The intelligent operating system for managing complex private investments and family portfolios.
          </p>
        </div>
        
        <div className="relative z-10 grid gap-5 pb-12">
          {/* Feature 1 */}
          <div 
            className="flex items-center gap-5 rounded-xl border border-white/[0.04] bg-white/[0.02] backdrop-blur-xl p-5 shadow-2xl transition-all duration-300 hover:bg-white/[0.04] hover:border-white/[0.08] animate-fade-up opacity-0"
            style={{ animationDelay: '300ms' }}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ledger-green/10 shadow-inner">
              <ListChecks className="h-6 w-6 text-ledger-green" />
            </div>
            <div>
              <p className="text-[15px] font-medium text-white mb-1">Track Every Allotment</p>
              <p className="text-[13px] text-ledger-gray leading-relaxed">Monitor your IPO applications across all family accounts in one unified dashboard.</p>
            </div>
          </div>
          
          {/* Feature 2 */}
          <div 
            className="flex items-center gap-5 rounded-xl border border-white/[0.04] bg-white/[0.02] backdrop-blur-xl p-5 shadow-2xl transition-all duration-300 hover:bg-white/[0.04] hover:border-white/[0.08] animate-fade-up opacity-0"
            style={{ animationDelay: '450ms' }}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-ledger-blue/10 shadow-inner">
              <LineChart className="h-6 w-6 text-ledger-blue" />
            </div>
            <div>
              <p className="text-[15px] font-medium text-white mb-1">Automated Analytics</p>
              <p className="text-[13px] text-ledger-gray leading-relaxed">Instantly visualize your total investments, portfolio performance, and live market data.</p>
            </div>
          </div>

          {/* Feature 3 */}
          <div 
            className="flex items-center gap-5 rounded-xl border border-white/[0.04] bg-white/[0.02] backdrop-blur-xl p-5 shadow-2xl transition-all duration-300 hover:bg-white/[0.04] hover:border-white/[0.08] animate-fade-up opacity-0"
            style={{ animationDelay: '600ms' }}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 shadow-inner">
              <Handshake className="h-6 w-6 text-purple-400" />
            </div>
            <div>
              <p className="text-[15px] font-medium text-white mb-1">Effortless Settlements</p>
              <p className="text-[13px] text-ledger-gray leading-relaxed">The system automatically calculates exactly who owes who money for multi-account allotments.</p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </main>
);

export default PremiumAuthLayout;
