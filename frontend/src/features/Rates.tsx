import { ArrowRightLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { amount, date, money, useRead, type Currency } from "../api";
import { CurrencyOptions, Data, Source } from "../ui";
type Input = { from: Currency; to: Currency; amount: string };
function Quote({ input }: { input: Input }) {
  const q = useRead(`exchange-rates/quote?${new URLSearchParams(input)}`);
  return (
    <Data q={q}>
      {(r) => (
        <div className="stack">
          <div className="review" role="status">
            <small>{money(input.amount, r.from)} converts to</small>
            <h1>{money(r.convertedAmount, r.to)}</h1>
          </div>
          1 {r.from} = {r.exchangeRate.replace(/\.?0+$/, "")} {r.to}
          <p>
            <Source source={r.rateSource} /> · {date(r.rateAsOf)}
          </p>
        </div>
      )}
    </Data>
  );
}
export function Rates({ currency }: { currency: Currency }) {
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<Input>({
    defaultValues: { from: currency, to: currency === "INR" ? "USD" : "INR" },
  });
  const [input, set] = useState<Input>();
  return (
    <section className="panel stack max-w-xl">
      <h2>Currency converter</h2>
      <p>Indicative only. The final transfer rate may differ.</p>
      <form
        className="stack"
        onChange={() => set(undefined)}
        onSubmit={handleSubmit((v) => set({ ...v }))}
      >
        <label>
          Amount
          <input
            inputMode="decimal"
            placeholder="0.00"
            {...register("amount", {
              validate: (v) =>
                amount.safeParse(v).error?.issues[0].message || true,
            })}
          />
          <small role="alert">{errors.amount?.message}</small>
        </label>
        <div className="flex gap-3 items-end">
          <label className="flex-1">
            From
            <select {...register("from")}>
              <CurrencyOptions />
            </select>
          </label>
          <button
            className="icon"
            type="button"
            aria-label="Swap currencies"
            onClick={() => {
              const { from, to } = getValues();
              setValue("from", to);
              setValue("to", from);
              set(undefined);
            }}
          >
            <ArrowRightLeft />
          </button>
          <label className="flex-1">
            To
            <select {...register("to")}>
              <CurrencyOptions />
            </select>
          </label>
        </div>
        <button className="primary">Convert</button>
      </form>
      {input && <Quote input={input} />}
    </section>
  );
}
