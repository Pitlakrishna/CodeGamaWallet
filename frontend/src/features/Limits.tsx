import { useEffect } from "react";
import { Decimal } from "decimal.js";
import { Clock3, ShieldCheck } from "lucide-react";
import { money, useRead, date, type Currency, type Reads } from "../api";
import { Data, Source } from "../ui";

type Props = { currency: Currency };
type Usage = Reads["wallet/limits"];
export function equivalent(value: string, currency: Currency, rate?: string) {
  if (!rate || currency === "USD") return money(value);
  const estimate = new Decimal(value).mul(rate);
  return estimate.gt(0) && estimate.lt("0.01")
    ? "< " + money("0.01", currency)
    : money(estimate.toFixed(2), currency);
}
export function resetAt(day: string) {
  return new Date(Date.parse(day + "T00:00:00Z") + 86400000);
}
function useEstimate(base: Currency, currency: Currency, enabled = true) {
  return useRead(
    `exchange-rates/quote?from=${base}&to=${currency}&amount=1`,
    enabled && currency !== base,
  );
}
function Summary({ v, currency }: { v: Usage } & Props) {
  const baseCurrency: Currency = v.currency || "USD";
  const quote = useEstimate(baseCurrency, currency);
  const local = currency !== baseCurrency;
  const rate = quote.isSuccess ? quote.data.exchangeRate : undefined;
  const display = (value: string) =>
    local && rate
      ? equivalent(value, currency, rate)
      : money(value, baseCurrency);
  const limitDec = new Decimal(v.limit);
  const percent = limitDec.gt(0)
    ? Decimal.min(100, new Decimal(v.used).div(limitDec).times(100))
    : new Decimal(0);
  const full = percent.eq(100);
  const label = full
    ? "Limit reached"
    : percent.gt(0) && percent.lt(1)
      ? "<1% used"
      : percent.gt(99)
        ? ">99% used"
        : percent.floor() + "% used";
  const reset = resetAt(v.day);
  return (
    <>
      <div className="row justify-between">
        <h2 className="row">
          <ShieldCheck />
          Daily outgoing limit
        </h2>
        <small className={full ? "debit" : ""}>{label}</small>
      </div>
      <div>
        <small>
          {local && rate
            ? "Estimated remaining · " + currency
            : "Remaining (rolling 24h)"}
        </small>
        <strong className="remaining">{display(v.remaining)}</strong>
      </div>
      <progress
        aria-label="Daily usage"
        aria-valuetext={label}
        max={100}
        value={percent.toNumber()}
      />
      <div className="row justify-between usage">
        <div>
          <small>{local && rate ? "Estimated usage" : "Used"}</small>
          <strong>{display(v.used)}</strong>
        </div>
        <div>
          <small>{local && rate ? "Estimated cap" : "Daily cap"}</small>
          <strong>{display(v.limit)}</strong>
        </div>
      </div>
      {local && quote.isPending && (
        <small role="status">Getting your {currency} estimate…</small>
      )}
      {local && quote.isError && (
        <small role="alert">
          {currency} estimate unavailable. Showing {baseCurrency}.{" "}
          {quote.error.message}
          <button onClick={() => quote.refetch()}>Retry</button>
        </small>
      )}
    </>
  );
}
export function Limit({ currency }: Props) {
  const q = useRead("wallet/limits");
  const day = q.data?.day;
  const refetch = q.refetch;
  useEffect(() => {
    if (!day) return;
    const id = setTimeout(
      () => void refetch(),
      Math.max(1000, resetAt(day).getTime() - Date.now() + 500),
    );
    return () => clearTimeout(id);
  }, [day, refetch]);
  return (
    <section className="panel stack limit">
      <Data q={q}>{(v) => <Summary currency={currency} v={v} />}</Data>
    </section>
  );
}
