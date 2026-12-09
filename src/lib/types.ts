export type Source = {
  id: string;
  provider: "CoinGecko" | "Solana RPC";
  method: string;
  path: string;
  status: number | null;
  fetchedAt: string;
  ok: boolean;
  error?: string;
};

export type ToolResult<T> = {
  ok: boolean;
  data: T;
  source: Source;
};

export type Cited = {
  value: number | null;
  text: string;
  sourceId: string;
};

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

export type TokenMarket = {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  coinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
};

export type TokenInfo = {
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coinId: string | null;
  description: string | null;
  gtScore: number | null;
  gtVerified: boolean | null;
  categories: string[];
  categoryIds: string[];
  holderCount: number | null;
  distribution: { key: string; label: string; pct: number | null }[];
  holdersUpdatedAt: string | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  honeypot: "true" | "false" | "unknown";
  nsfw: boolean | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  launchpadCompleted: boolean | null;
  launchpadGraduationPct: number | null;
};

export type Holder = {
  rank: number | null;
  address: string;
  label: string | null;
  amount: string | null;
  percentage: number | null;
  valueUsd: number | null;
};

export type HolderPoint = {
  t: string;
  count: number;
};

export type PoolView = {
  address: string;
  name: string;
  dex: string | null;
  network: string | null;
  baseTokenAddress: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  priceChange24h: number | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  /** GeckoTerminal / Pro pool_created_at; null when the call did not return it. */
  poolCreatedAt: string | null;
  buys24h: number | null;
  sells24h: number | null;
};

export type CoinPeer = {
  id: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  change24h: number | null;
};

export type CategoryResult = {
  categoryId: string;
  categoryName: string;
  pools: PoolView[];
};

export type PeerResult = {
  categoryName: string;
  peers: CoinPeer[];
};

export type ExtensionNote = {
  name: string;
  detail: string;
  level: "flag" | "note";
};

export type MintAccount = {
  program: "spl-token" | "token-2022" | "other";
  programId: string;
  decimals: number | null;
  supplyRaw: string | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  extensions: ExtensionNote[];
};

export type LargestAccount = {
  tokenAccount: string;
  amountRaw: string;
  uiAmount: string | null;
  decimals: number | null;
  owner: string | null;
  sharePct: number | null;
};

export type Flag = {
  level: "flag" | "clear" | "note";
  title: string;
  detail: string;
  sourceIds: string[];
};

export type TrendScore = {
  score: number;
  verdict: string;
  reasons: { label: string; delta: number; detail: string }[];
  unknown: string[];
  incomplete: boolean;
  established: boolean;
  trend: "up" | "down" | "flat" | "unknown";
  ema20: number | null;
  ema60: number | null;
  closesUsed: number;
  volumeRatio: number | null;
  volumeConfirmed: boolean | null;
};

export type SecurityRow = {
  check: string;
  coingecko: string;
  solana: string;
  sourceIds: string[];
};

export type Memo = {
  generatedAt: string;
  query: string;
  mint: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coinId: string | null;
  description: string | null;
  descriptionCaveat: string | null;
  summary: string;
  flags: Flag[];
  trend: TrendScore | null;
  trendSourceId: string | null;
  price: Cited;
  change24h: Cited;
  marketCap: Cited;
  fdv: Cited;
  volume24h: Cited;
  tokenReserve: Cited;
  topPoolReserve: Cited;
  topPoolName: string | null;
  gtScore: Cited;
  holderCount: Cited;
  top10Share: Cited;
  developerHolding: Cited;
  historyProse: string;
  candles: Candle[];
  historySourceId: string | null;
  poolsProse: string;
  pools: {
    address: string;
    name: string;
    dex: string;
    reserve: Cited;
    volume: Cited;
    change: Cited;
  }[];
  holdersProse: string;
  distribution: { label: string; cited: Cited }[];
  holders: {
    rank: string;
    address: string;
    label: string;
    amount: string;
    percentage: Cited;
    value: Cited;
  }[];
  holderChart: HolderPoint[];
  holderChartSourceId: string | null;
  largestProse: string;
  largest: {
    tokenAccount: string;
    owner: string;
    amount: string;
    share: Cited;
  }[];
  securityProse: string;
  security: SecurityRow[];
  extensions: ExtensionNote[];
  comparablesProse: string;
  comparables: {
    name: string;
    mint: string;
    price: Cited;
    fdv: Cited;
    reserve: Cited;
    volume: Cited;
    change: Cited;
  }[];
  peersProse: string;
  peerCategory: string | null;
  peers: {
    name: string;
    symbol: string;
    price: Cited;
    marketCap: Cited;
    volume: Cited;
    change: Cited;
  }[];
  rules: string[];
  sources: Source[];
  snapshot: {
    priceUsd: number | null;
    tokenReserveUsd: number | null;
    holderCount: number | null;
    top10Share: number | null;
  };
};

export type Dossier = {
  query: string;
  mint: string;
  generatedAt: string;
  market: ToolResult<TokenMarket | null>;
  info: ToolResult<TokenInfo | null>;
  ohlcv: ToolResult<Candle[]>;
  holders: ToolResult<Holder[]>;
  holdersChart: ToolResult<HolderPoint[]>;
  pools: ToolResult<PoolView[]>;
  category: ToolResult<CategoryResult | null> | null;
  peers: ToolResult<PeerResult | null> | null;
  trend: ToolResult<TrendScore | null>;
  mintAccount: ToolResult<MintAccount | null>;
  largest: ToolResult<LargestAccount[]>;
};

export type AgentStep = {
  id: string;
  title: string;
  status: "running" | "done" | "error" | "skipped";
  detail: string;
  source?: Source;
};

export type AgentEvent =
  | { type: "step"; step: AgentStep }
  | { type: "memo"; memo: Memo }
  | { type: "error"; message: string };

export type Candidate = {
  mint: string;
  name: string;
  symbol: string;
  coinId: string | null;
  marketCapRank: number | null;
};

export type ResolveResult =
  | {
      kind: "mint";
      query: string;
      mint: string;
      name: string | null;
      symbol: string | null;
      note: string | null;
      alternatives: Candidate[];
    }
  | { kind: "choose"; query: string; candidates: Candidate[] }
  | { kind: "error"; message: string };
