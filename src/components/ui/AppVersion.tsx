const AppVersion = () => (
  <span className="inline-flex shrink-0 items-center rounded-md border border-ledger-line bg-ledger-panel px-2 py-0.5 font-mono text-[11px] leading-4 tabular-nums text-ledger-gray">
    <span className="sr-only">Portfolio Ledger version </span>
    <span aria-hidden="true">v</span>{__APP_VERSION__}
  </span>
);

export default AppVersion;
