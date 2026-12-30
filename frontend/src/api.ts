import { useQuery } from "@tanstack/react-query";
import { Decimal } from "decimal.js";
import { z } from "zod";

export const currencies = ["INR", "USD", "EUR", "GBP"] as const;
export type Currency = (typeof currencies)[number];

export const countries = [
  { code: "IN", label: "India (INR)", currency: "INR" },
  { code: "US", label: "United States (USD)", currency: "USD" },
  { code: "GB", label: "United Kingdom (GBP)", currency: "GBP" },
  { code: "EU", label: "European Union (EUR)", currency: "EUR" },
  { code: "DE", label: "Germany (EUR)", currency: "EUR" },
  { code: "FR", label: "France (EUR)", currency: "EUR" },
  { code: "IT", label: "Italy (EUR)", currency: "EUR" },
  { code: "ES", label: "Spain (EUR)", currency: "EUR" },
  { code: "NL", label: "Netherlands (EUR)", currency: "EUR" },
  { code: "IE", label: "Ireland (EUR)", currency: "EUR" },
] as const;

export type User = {
  id: string;
  walletId?: string;
  name: string;
  email: string;
  country?: string;
  hasPin?: boolean;
};

export type Wallet = {
  id: string;
  currency: Currency;
  balance: string;
  inrEquivalent?: string;
  fxRateToInr?: string;
  rateSource?: string;
};

export type Kind = "deposit" | "transfer" | "withdrawal";
export type TxStatus = "COMPLETED" | "FLAGGED" | "FAILED";
export type TxType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER_IN" | "TRANSFER_OUT";

export type Item = {
  id: string;
  kind: Kind;
  type: "credit" | "debit";
  txType: TxType;
  createdAt: string;
  amount: string;
  currency: Currency;
  inrEquivalent: string;
  fxRateToInr: string;
  referenceKey: string | null;
  status: TxStatus;
  note: string | null;
  counterpartyWalletId: number | null;
  counterpartyWalletHandle: string | null;
  counterpartyName: string | null;
  counterpartyEmail: string | null;
  balanceAfter?: string;
};

export type RateSource =
  | "identity"
  | "config"
  | "config_fallback"
  | "external"
  | "demo"
  | "open_er_api";

type Rate = {
  rateSource: RateSource;
  exchangeRate: string;
  rateAsOf: string;
};

type Sum = { amount: string; currency: Currency };

export type Receipt = Rate & {
  source: Sum;
  destination: Sum;
  id: string;
  referenceKey?: string | null;
  kind: Kind;
  createdAt: string;
  balance?: string;
  inrEquivalent?: string;
  walletCurrency?: Currency;
  status?: TxStatus;
};

type BackendRatesResponse = {
  baseCurrency: "INR";
  rates: Record<Currency, string>;
  source: RateSource;
  updatedAt: string;
  supportedCurrencies: Currency[];
  limits: {
    dailyLimitInr: string;
    dailyLimitUsdEquivalent: string;
    highValueThresholdInr: string;
    burstMaxCount: number;
    burstWindowMinutes: number;
  };
};

type BackendHistoryRow = {
  id: number;
  walletId: number;
  counterpartyWalletId: number | null;
  counterpartyWalletHandle?: string | null;
  counterpartyName: string | null;
  counterpartyEmail: string | null;
  txType: TxType;
  direction: "CREDIT" | "DEBIT";
  amount: string;
  currency: Currency;
  inrEquivalent: string;
  fxRateToInr: string;
  referenceKey: string | null;
  status: TxStatus;
  note: string | null;
  createdAt: string;
};

type BackendHistoryResponse = {
  items: BackendHistoryRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

export type Reads = {
  "auth/me": User;
  wallet: Wallet;
  "wallet/balance": Wallet;
  "wallet/limits": {
    limit: string;
    used: string;
    remaining: string;
    day: string;
    currency?: Currency;
    highValueThresholdInr?: string;
    burstMaxCount?: number;
    burstWindowMinutes?: number;
    dailyLimitUsdEquivalent?: string;
  };
  currencies: { currencies: Currency[] };
  "exchange-rates": BackendRatesResponse;
  [path: `transactions?${string}`]: {
    items: Item[];
    pagination: BackendHistoryResponse["pagination"];
  };
  [path: `exchange-rates/quote?${string}`]: Rate & {
    convertedAmount: string;
    from: Currency;
    to: Currency;
  };
};

export const amount = z
  .string()
  .refine(
    (v) =>
      /^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(v) &&
      new Decimal(v).gt(0) &&
      new Decimal(v).lte("10000000000000"),
    "Enter a positive amount up to 10 trillion with at most two decimal places.",
  );

export function money(value: string, currency: string = "USD") {
  const formatted = new Decimal(value).toFixed(2);
  const format = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    currencyDisplay: currency === "INR" ? "symbol" : "code",
  });
  return format
    .formatToParts(BigInt(formatted.split(".")[0]))
    .map((p) => (p.type === "fraction" ? formatted.split(".")[1] : p.value))
    .join("");
}

export const date = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });

export class Failure extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

const cooldown = new Map<string, number>();

export function resetLimits() {
  cooldown.delete("payments");
}

const API_BASE = import.meta.env.VITE_API_URL || "/api";

function getExpiresInSeconds(token: string): number {
  try {
    const [, payload] = token.split(".");
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(base64)) as { exp?: number };
    if (typeof decoded.exp === "number") {
      return Math.max(60, Math.floor(decoded.exp - Date.now() / 1000));
    }
  } catch {
    // Fallback to 24h default matching backend JWT_EXPIRES_IN
  }
  return 86400;
}

function mapTxTypeToKind(txType: TxType): Kind {
  if (txType === "DEPOSIT") return "deposit";
  if (txType === "WITHDRAWAL") return "withdrawal";
  return "transfer";
}

function mapHistoryItem(row: BackendHistoryRow): Item {
  return {
    id: String(row.id),
    kind: mapTxTypeToKind(row.txType),
    type: row.direction === "CREDIT" ? "credit" : "debit",
    txType: row.txType,
    createdAt: row.createdAt,
    amount: row.amount,
    currency: row.currency,
    inrEquivalent: row.inrEquivalent,
    fxRateToInr: row.fxRateToInr,
    referenceKey: row.referenceKey,
    status: row.status,
    note: row.note,
    counterpartyWalletId: row.counterpartyWalletId,
    counterpartyWalletHandle: row.counterpartyWalletHandle || null,
    counterpartyName: row.counterpartyName,
    counterpartyEmail: row.counterpartyEmail,
  };
}

async function requestApi<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: object;
    cooldownGroup?: string;
    idempotencyKey?: string;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { method = "GET", body, cooldownGroup, idempotencyKey, signal } = options;
  const token = sessionStorage.token;
  const group = cooldownGroup || path.split("?")[0];

  function limited(seconds: number) {
    return new Failure(
      `API request limit reached. Try again in ${seconds} seconds.`,
      "429",
    );
  }

  const wait = Math.ceil(((cooldown.get(group) || 0) - Date.now()) / 1000);
  if (wait > 0) throw limited(wait);

  try {
    const res = await fetch(`${API_BASE}/${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.any([
        AbortSignal.timeout(20000),
        ...(signal ? [signal] : []),
      ]),
    });

    if (res.status === 401 && token && token === sessionStorage.token) {
      window.dispatchEvent(new Event("expired"));
    }

    if (res.status === 429) {
      const seconds = Number(res.headers.get("Retry-After")) || 60;
      cooldown.set(group, Date.now() + seconds * 1000);
      throw limited(seconds);
    }

    const json = await res.json();
    if (!res.ok) {
      const errCode = json?.error?.code || "unknown";
      const errMsg =
        errCode === "EMAIL_ALREADY_EXISTS"
          ? "This email is already registered."
          : json?.error?.message || "Request failed";
      throw new Failure(errMsg, res.status >= 500 ? "unknown" : errCode);
    }

    return (json?.data ?? json) as T;
  } catch (e) {
    if (e instanceof Failure) throw e;
    throw new Failure("Connection interrupted. Check your network.", "unknown");
  }
}

async function fetchRead<P extends keyof Reads>(
  path: P,
  signal?: AbortSignal,
): Promise<Reads[P]> {
  if (path === "auth/me") {
    const data = await requestApi<{
      user: {
        id: number;
        walletId?: string;
        name: string;
        email: string;
        country?: string;
        hasPin?: boolean;
      };
    }>("auth/me", { signal });
    return {
      id: String(data.user.id),
      walletId: data.user.walletId,
      name: data.user.name,
      email: data.user.email,
      country: data.user.country,
      hasPin: Boolean(data.user.hasPin),
    } as Reads[P];
  }

  if (path === "wallet" || path === "wallet/balance") {
    const data = await requestApi<{
      id?: number;
      walletId: string | number;
      currency: Currency;
      balance: string;
      inrEquivalent?: string;
      fxRateToInr?: string;
      rateSource?: string;
    }>("wallet/balance", { signal });
    return {
      id: String(data.walletId),
      currency: data.currency,
      balance: data.balance,
      inrEquivalent: data.inrEquivalent,
      fxRateToInr: data.fxRateToInr,
      rateSource: data.rateSource,
    } as Reads[P];
  }

  if (path === "wallet/limits") {
    const data = await requestApi<{
      currency: Currency;
      dailyLimitInr: string;
      dailyLimitUsdEquivalent: string;
      usedLast24hInr: string;
      remainingInr: string;
      highValueThresholdInr: string;
      burstMaxCount: number;
      burstWindowMinutes: number;
    }>("wallet/limits", { signal });
    return {
      limit: data.dailyLimitInr,
      used: data.usedLast24hInr,
      remaining: data.remainingInr,
      day: new Date().toISOString().slice(0, 10),
      currency: data.currency,
      dailyLimitUsdEquivalent: data.dailyLimitUsdEquivalent,
      highValueThresholdInr: data.highValueThresholdInr,
      burstMaxCount: data.burstMaxCount,
      burstWindowMinutes: data.burstWindowMinutes,
    } as Reads[P];
  }

  if (path === "exchange-rates") {
    return requestApi<BackendRatesResponse>("wallet/rates", {
      signal,
    }) as Promise<Reads[P]>;
  }

  if (path.startsWith("exchange-rates/quote?")) {
    const params = new URLSearchParams(path.split("?")[1]);
    const from = (params.get("from") || "INR").toUpperCase() as Currency;
    const to = (params.get("to") || "USD").toUpperCase() as Currency;
    const rawAmount = params.get("amount") || "1";

    const rateData = await requestApi<BackendRatesResponse>("wallet/rates", {
      signal,
    });
    const fromRate = new Decimal(rateData.rates[from]);
    const toRate = new Decimal(rateData.rates[to]);
    const crossRate = from === to ? new Decimal(1) : fromRate.div(toRate);
    const converted = new Decimal(rawAmount).times(crossRate);

    return {
      from,
      to,
      exchangeRate: crossRate.toDecimalPlaces(6).toFixed(6),
      convertedAmount: converted.toDecimalPlaces(4).toFixed(4),
      rateSource: from === to ? "identity" : rateData.source,
      rateAsOf: rateData.updatedAt,
    } as Reads[P];
  }

  if (path.startsWith("transactions?")) {
    const params = new URLSearchParams(path.split("?")[1]);
    const page = Number(params.get("page") || 1);
    const limit = Number(params.get("limit") || 10);
    const kind = params.get("kind") || "";
    const direction = params.get("type") || "";
    const status = params.get("status") || "";

    const backendParams = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });

    if (status) backendParams.set("status", status);

    if (kind === "deposit") {
      backendParams.set("type", "DEPOSIT");
    } else if (kind === "withdrawal") {
      backendParams.set("type", "WITHDRAWAL");
    } else if (kind === "transfer" && direction === "credit") {
      backendParams.set("type", "TRANSFER_IN");
    } else if (kind === "transfer" && direction === "debit") {
      backendParams.set("type", "TRANSFER_OUT");
    }

    const data = await requestApi<BackendHistoryResponse>(
      `transactions/history?${backendParams.toString()}`,
      { signal },
    );

    let items = data.items.map(mapHistoryItem);
    if (kind === "transfer" && !direction) {
      items = items.filter((item) => item.kind === "transfer");
    } else if (!kind && direction) {
      items = items.filter((item) => item.type === direction);
    }

    return {
      items,
      pagination: data.pagination,
    } as Reads[P];
  }

  throw new Failure(`Unsupported read endpoint: ${path}`, "unknown");
}

export function useRead<P extends keyof Reads>(path: P, enabled = true) {
  return useQuery<Reads[P]>({
    enabled,
    queryKey: [path],
    queryFn: ({ signal }) => fetchRead<P>(path, signal),
  });
}

type Credentials = { email: string; password: string };

export const authenticate = async (
  body: Credentials | (Credentials & { name: string; country: string }),
) => {
  const endpoint = "name" in body ? "auth/register" : "auth/login";
  const data = await requestApi<{ token: string }>(endpoint, {
    method: "POST",
    body,
  });
  return {
    token: data.token,
    expiresIn: getExpiresInSeconds(data.token),
  };
};

export const setPin = (pin: string) =>
  requestApi<{ hasPin: boolean }>("auth/pin", {
    method: "POST",
    body: { pin },
    cooldownGroup: "payments",
  });

export type Intent = {
  kind: Kind;
  key: string;
  body: {
    amount: string;
    recipientWalletId?: string;
    pin?: string;
  };
};

export const execute = async ({ kind, key, body }: Intent): Promise<Receipt> => {
  const path =
    kind === "deposit"
      ? "transactions/deposit"
      : kind === "withdrawal"
        ? "transactions/withdraw"
        : "transactions/transfer";

  const data = await requestApi<{
    referenceKey?: string;
    transaction: {
      id: number;
      amount: string;
      currency: Currency;
      inrEquivalent: string;
      fxRateToInr: string;
      rateSource?: RateSource;
      referenceKey?: string;
      status: TxStatus;
    };
    wallet: {
      id: number;
      currency: Currency;
      balance: string;
    };
    recipient?: {
      walletId: number;
      name: string;
      email: string;
      creditedAmount: string;
      creditedCurrency: Currency;
    };
    fx?: {
      fromCurrency: Currency;
      toCurrency: Currency;
      crossRate: string;
      inrEquivalent: string;
      source: RateSource;
    };
  }>(path, {
    method: "POST",
    body,
    cooldownGroup: "payments",
    idempotencyKey: key,
  });

  const source: Sum = {
    amount: data.transaction.amount,
    currency: data.transaction.currency,
  };
  const destination: Sum = data.recipient
    ? {
      amount: data.recipient.creditedAmount,
      currency: data.recipient.creditedCurrency,
    }
    : source;

  return {
    id: String(data.transaction.id),
    referenceKey: data.referenceKey || data.transaction.referenceKey || null,
    kind,
    createdAt: new Date().toISOString(),
    source,
    destination,
    exchangeRate: data.fx?.crossRate || "1.000000",
    rateSource: data.fx?.source || data.transaction.rateSource || "config",
    rateAsOf: new Date().toISOString(),
    balance: data.wallet.balance,
    walletCurrency: data.wallet.currency,
    inrEquivalent: data.transaction.inrEquivalent,
    status: data.transaction.status,
  };
};
