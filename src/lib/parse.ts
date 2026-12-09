import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "./constants";
import { asRecord, asString, parseNum, sharePercent } from "./format";
import type {
  Candle,
  CategoryResult,
  CoinPeer,
  ExtensionNote,
  Holder,
  HolderPoint,
  LargestAccount,
  MintAccount,
  PoolView,
  TokenInfo,
  TokenMarket,
} from "./types";

const DISTRIBUTION_LABELS: Record<string, string> = {
  top_10: "Top 10",
  "11_20": "11–20",
  "11_30": "11–30",
  "21_40": "21–40",
  "31_50": "31–50",
  rest: "Rest",
};

function dataAttributes(body: unknown): Record<string, unknown> | null {
  const data = asRecord(asRecord(body)?.data);
  return asRecord(data?.attributes);
}

export function parseTokenMarket(body: unknown): TokenMarket | null {
  const attributes = dataAttributes(body);
  if (!attributes) return null;
  const volume = asRecord(attributes.volume_usd);
  return {
    address: asString(attributes.address) ?? "",
    name: asString(attributes.name),
    symbol: asString(attributes.symbol),
    decimals: parseNum(attributes.decimals),
    imageUrl: asString(attributes.image_url),
    coinId: asString(attributes.coingecko_coin_id),
    priceUsd: parseNum(attributes.price_usd),
    fdvUsd: parseNum(attributes.fdv_usd),
    marketCapUsd: parseNum(attributes.market_cap_usd),
    totalReserveUsd: parseNum(attributes.total_reserve_in_usd),
    volume24hUsd: parseNum(volume?.h24),
  };
}

function honeypotOf(value: unknown): TokenInfo["honeypot"] {
  if (value === true) return "true";
  if (value === false) return "false";
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "yes") return "true";
    if (normalized === "false" || normalized === "no") return "false";
  }
  return "unknown";
}

export function parseTokenInfo(body: unknown): TokenInfo | null {
  const attributes = dataAttributes(body);
  if (!attributes) return null;
  const holders = asRecord(attributes.holders);
  const distribution = asRecord(holders?.distribution_percentage);
  const launchpad = asRecord(attributes.launchpad_details);
  const categories = Array.isArray(attributes.categories)
    ? attributes.categories.filter((item): item is string => typeof item === "string")
    : [];
  const categoryIds = Array.isArray(attributes.gt_category_ids)
    ? attributes.gt_category_ids.filter((item): item is string => typeof item === "string")
    : [];
  return {
    name: asString(attributes.name),
    symbol: asString(attributes.symbol),
    imageUrl: asString(attributes.image_url),
    coinId: asString(attributes.coingecko_coin_id),
    description: asString(attributes.description),
    gtScore: parseNum(attributes.gt_score),
    gtVerified: typeof attributes.gt_verified === "boolean" ? attributes.gt_verified : null,
    categories,
    categoryIds,
    holderCount: parseNum(holders?.count),
    distribution: distribution
      ? Object.entries(distribution).map(([key, value]) => ({
          key,
          label: DISTRIBUTION_LABELS[key] ?? key,
          pct: parseNum(value),
        }))
      : [],
    holdersUpdatedAt: asString(holders?.last_updated),
    mintAuthority: asString(attributes.mint_authority),
    freezeAuthority: asString(attributes.freeze_authority),
    honeypot: honeypotOf(attributes.is_honeypot),
    nsfw: typeof attributes.is_nsfw === "boolean" ? attributes.is_nsfw : null,
    developerAddress: asString(attributes.developer_address),
    developerHoldingPct: parseNum(attributes.developer_holding_percentage),
    launchpadCompleted:
      typeof launchpad?.completed === "boolean" ? launchpad.completed : null,
    launchpadGraduationPct: parseNum(launchpad?.graduation_percentage),
  };
}

export function parseOhlcv(body: unknown): Candle[] | null {
  const list = dataAttributes(body)?.ohlcv_list;
  if (!Array.isArray(list)) return null;
  const candles: Candle[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [t, o, h, l, c, v] = row.map((item) => parseNum(item));
    if (t == null || o == null || h == null || l == null || c == null || v == null) continue;
    candles.push({ t, o, h, l, c, v });
  }
  candles.sort((a, b) => a.t - b.t);
  return candles;
}

export function parseHolders(body: unknown): Holder[] | null {
  const list = dataAttributes(body)?.holders;
  if (!Array.isArray(list)) return null;
  const holders: Holder[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const address = asString(row.address);
    if (!address) continue;
    holders.push({
      rank: parseNum(row.rank),
      address,
      label: asString(row.label) ?? asString(row.wallet_tag),
      amount: asString(row.amount),
      percentage: parseNum(row.percentage),
      valueUsd: parseNum(row.value),
    });
  }
  return holders;
}

export function parseHolderChart(body: unknown): HolderPoint[] | null {
  const list = dataAttributes(body)?.token_holders_list;
  if (!Array.isArray(list)) return null;
  const points: HolderPoint[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const t = asString(row[0]) ?? (parseNum(row[0]) != null ? String(row[0]) : null);
    const count = parseNum(row[1]);
    if (!t || count == null) continue;
    points.push({ t, count });
  }
  return points;
}

function poolFromItem(
  item: unknown,
  included: Map<string, Record<string, unknown>>,
): PoolView | null {
  const row = asRecord(item);
  const attributes = asRecord(row?.attributes);
  if (!row || !attributes) return null;
  const relationships = asRecord(row.relationships);
  const dex = asString(asRecord(asRecord(relationships?.dex)?.data)?.id);
  const network = asString(asRecord(asRecord(relationships?.network)?.data)?.id);
  const baseId = asString(asRecord(asRecord(relationships?.base_token)?.data)?.id);
  const includedBase = baseId ? asRecord(included.get(baseId)?.attributes) : null;
  let baseTokenAddress = asString(includedBase?.address);
  if (!baseTokenAddress && baseId && network && baseId.startsWith(`${network}_`)) {
    baseTokenAddress = baseId.slice(network.length + 1);
  }
  const volume = asRecord(attributes.volume_usd);
  const change = asRecord(attributes.price_change_percentage);
  const tx24h = asRecord(asRecord(attributes.transactions)?.h24);
  return {
    address: asString(attributes.address) ?? "",
    name: asString(attributes.name) ?? "Pool name not returned",
    dex,
    network,
    baseTokenAddress,
    reserveUsd: parseNum(attributes.reserve_in_usd),
    volume24hUsd: parseNum(volume?.h24) ?? parseNum(attributes.h24_volume_usd),
    priceChange24h:
      parseNum(change?.h24) ?? parseNum(attributes.h24_price_change_percentage),
    priceUsd: parseNum(attributes.base_token_price_usd) ?? parseNum(attributes.token_price_usd),
    fdvUsd: parseNum(attributes.fdv_usd),
    poolCreatedAt: asString(attributes.pool_created_at),
    buys24h: parseNum(tx24h?.buys),
    sells24h: parseNum(tx24h?.sells),
  };
}

function includedMap(body: unknown): Map<string, Record<string, unknown>> {
  const included = asRecord(body)?.included;
  const map = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(included)) return map;
  for (const item of included) {
    const row = asRecord(item);
    const id = asString(row?.id);
    if (row && id) map.set(id, row);
  }
  return map;
}

export function parsePools(body: unknown): PoolView[] | null {
  const data = asRecord(body)?.data;
  if (!Array.isArray(data)) return null;
  const included = includedMap(body);
  return data
    .map((item) => poolFromItem(item, included))
    .filter((pool): pool is PoolView => pool != null && pool.address !== "");
}

export function parseCategoryPools(
  body: unknown,
  categoryId: string,
  categoryName: string,
): CategoryResult | null {
  const pools = parsePools(body);
  if (!pools) return null;
  return {
    categoryId,
    categoryName,
    pools: pools.filter((pool) => pool.network == null || pool.network === "solana"),
  };
}

export function parseSearchCoins(
  body: unknown,
): { id: string; symbol: string; name: string; marketCapRank: number | null }[] {
  const coins = asRecord(body)?.coins;
  if (!Array.isArray(coins)) return [];
  const parsed = [];
  for (const item of coins) {
    const row = asRecord(item);
    const id = asString(row?.id);
    if (!row || !id) continue;
    parsed.push({
      id,
      symbol: asString(row.symbol) ?? "",
      name: asString(row.name) ?? id,
      marketCapRank: parseNum(row.market_cap_rank),
    });
  }
  return parsed;
}

export function parseCoinPlatform(body: unknown): {
  id: string;
  name: string;
  symbol: string;
  categories: string[];
  solanaMint: string | null;
} | null {
  const row = asRecord(body);
  if (!row) return null;
  const id = asString(row.id);
  if (!id) return null;
  const platforms = asRecord(row.platforms);
  const categories = Array.isArray(row.categories)
    ? row.categories.filter((item): item is string => typeof item === "string")
    : [];
  return {
    id,
    name: asString(row.name) ?? id,
    symbol: asString(row.symbol) ?? "",
    categories,
    solanaMint: asString(platforms?.solana),
  };
}

export function parseCategoryList(body: unknown): { id: string; name: string }[] {
  if (!Array.isArray(body)) return [];
  const list = [];
  for (const item of body) {
    const row = asRecord(item);
    const id = asString(row?.category_id);
    const name = asString(row?.name);
    if (row && id && name) list.push({ id, name });
  }
  return list;
}

export function parseMarkets(body: unknown): CoinPeer[] {
  if (!Array.isArray(body)) return [];
  const peers: CoinPeer[] = [];
  for (const item of body) {
    const row = asRecord(item);
    const id = asString(row?.id);
    if (!row || !id) continue;
    peers.push({
      id,
      name: asString(row.name) ?? id,
      symbol: (asString(row.symbol) ?? "").toUpperCase(),
      priceUsd: parseNum(row.current_price),
      marketCapUsd: parseNum(row.market_cap),
      volume24hUsd: parseNum(row.total_volume),
      change24h: parseNum(row.price_change_percentage_24h),
    });
  }
  return peers;
}

function extensionNotes(value: unknown): ExtensionNote[] {
  if (!Array.isArray(value)) return [];
  const notes: ExtensionNote[] = [];
  for (const item of value) {
    const row = asRecord(item);
    const name = asString(row?.extension);
    const state = asRecord(row?.state);
    if (!name) continue;
    if (name === "permanentDelegate") {
      const delegate = asString(state?.delegate);
      notes.push({
        name: "Permanent delegate",
        detail: delegate
          ? `A permanent delegate is set: ${delegate}.`
          : "The permanent-delegate extension is present.",
        level: "flag",
      });
      continue;
    }
    if (name === "transferFeeConfig") {
      const newer = asRecord(state?.newerTransferFee);
      const bps = parseNum(newer?.transferFeeBasisPoints);
      notes.push({
        name: "Transfer fee",
        detail:
          bps == null
            ? "A transfer-fee extension is present. The basis points were not in the parsed account."
            : bps > 0
              ? `The newer transfer fee is ${bps} basis points.`
              : "A transfer-fee extension is present and the newer fee is 0 basis points.",
        level: bps != null && bps > 0 ? "flag" : "note",
      });
      continue;
    }
    if (name === "mintCloseAuthority") {
      const authority = asString(state?.closeAuthority);
      notes.push({
        name: "Mint close authority",
        detail: authority
          ? `The mint can be closed by ${authority}.`
          : "A mint close authority extension is present.",
        level: "note",
      });
      continue;
    }
    if (name === "defaultAccountState") {
      const accountState = parseNum(state?.state);
      notes.push({
        name: "Default account state",
        detail:
          accountState === 2
            ? "New token accounts default to frozen."
            : `Default account state code ${accountState ?? "not returned"}.`,
        level: accountState === 2 ? "flag" : "note",
      });
      continue;
    }
    if (name === "nonTransferable") {
      notes.push({
        name: "Non-transferable",
        detail: "The non-transferable extension is present on this mint.",
        level: "flag",
      });
      continue;
    }
    if (name === "transferHook") {
      const programId = asString(state?.programId);
      notes.push({
        name: "Transfer hook",
        detail: programId
          ? `Transfers call program ${programId}.`
          : "A transfer-hook extension is present and programId is null.",
        level: programId ? "flag" : "note",
      });
      continue;
    }
    if (name === "tokenMetadata") {
      const tokenName = asString(state?.name);
      const symbol = asString(state?.symbol);
      notes.push({
        name: "On-mint metadata",
        detail: `Name ${tokenName ?? "not returned"}, symbol ${symbol ?? "not returned"}.`,
        level: "note",
      });
      continue;
    }
    notes.push({
      name,
      detail: "This Token-2022 extension is present on the mint account.",
      level: "note",
    });
  }
  return notes;
}

export function parseMintAccount(account: unknown): MintAccount | null {
  const value = asRecord(account);
  if (!value) return null;
  const owner = asString(value.owner);
  const data = asRecord(value.data);
  const parsed = asRecord(data?.parsed);
  const info = asRecord(parsed?.info);
  if (!owner || parsed?.type !== "mint" || !info) return null;
  const program =
    owner === TOKEN_PROGRAM_ID
      ? "spl-token"
      : owner === TOKEN_2022_PROGRAM_ID
        ? "token-2022"
        : "other";
  return {
    program,
    programId: owner,
    decimals: parseNum(info.decimals),
    supplyRaw: asString(info.supply),
    mintAuthority: asString(info.mintAuthority),
    freezeAuthority: asString(info.freezeAuthority),
    extensions: extensionNotes(info.extensions),
  };
}

export function parseLargestAccounts(
  body: unknown,
  supplyRaw: string | null,
  owners: Record<string, string | null>,
): LargestAccount[] {
  const value = asRecord(asRecord(body)?.result)?.value ?? asRecord(body)?.value;
  if (!Array.isArray(value)) return [];
  const rows: LargestAccount[] = [];
  for (const item of value) {
    const row = asRecord(item);
    const tokenAccount = asString(row?.address);
    const amountRaw = asString(row?.amount);
    if (!row || !tokenAccount || !amountRaw) continue;
    rows.push({
      tokenAccount,
      amountRaw,
      uiAmount: asString(row.uiAmountString),
      decimals: parseNum(row.decimals),
      owner: owners[tokenAccount] ?? null,
      sharePct: supplyRaw ? sharePercent(amountRaw, supplyRaw) : null,
    });
  }
  return rows;
}

export function parseOwnerMap(body: unknown, tokenAccounts: string[]): Record<string, string | null> {
  const value = asRecord(asRecord(body)?.result)?.value;
  const owners: Record<string, string | null> = {};
  if (!Array.isArray(value)) return owners;
  value.forEach((item, index) => {
    const address = tokenAccounts[index];
    if (!address) return;
    const account = asRecord(item);
    const parsed = asRecord(asRecord(account?.data)?.parsed);
    const info = asRecord(parsed?.info);
    owners[address] = asString(info?.owner);
  });
  return owners;
}
