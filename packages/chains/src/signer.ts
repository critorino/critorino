export interface ApprovedAuthorization {
  name: string;
  version: string;
  to: string;
  value: string;
  validBefore: string;
  nonce: string;
}

export interface ApprovedSpend {
  inputs: { txid: string; vout: number; value: string; address: string }[];
  sendSats: string;
  changeSats: string;
  changeAddress: string | null;
  /** Several people paid at once. Then sendSats is their total. */
  payouts?: { to: string; amount: string }[];
}

export interface ApprovedSigner {
  evm(address: string, unsigned: string): Promise<string>;
  authorization(address: string, message: ApprovedAuthorization): Promise<string>;
  tron(address: string, raw: string): Promise<string>;
  solana(address: string, message: Uint8Array): Promise<Uint8Array>;
  bitcoin(spend: ApprovedSpend): Promise<{ hex: string; txid: string; vsize: number }>;
}
