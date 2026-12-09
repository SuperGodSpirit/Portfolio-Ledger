export type PanDetails = {
  alias: string;
  pan: string;
  email: string;
  phone: string;
  broker: string;
};

export type PanSummary = Pick<PanDetails, "alias" | "broker"> & {
  id: string;
  maskedPan: string;
};
