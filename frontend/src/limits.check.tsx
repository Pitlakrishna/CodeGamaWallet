import { it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { equivalent, resetAt, Limit } from "./features/Limits";
import { money } from "./api";
afterEach(cleanup);
it.each([
  ["INR", "85", "₹8,50,000.00"],
  ["GBP", "0.79", "GBP 7,900.00"],
  ["EUR", "0.92", "EUR 9,200.00"],
  ["USD", "1", "USD 10,000.00"],
] as const)("shows a local %s cap", (currency, rate, expected) => {
  expect(equivalent("10000.00", currency, rate).replace(/\s/g, " ")).toEqual(
    expected,
  );
});
it("never relabels USD when a quote is missing", () =>
  expect(equivalent("42.00", "INR")).toBe(money("42.00")));
it("handles year rollover in UTC", () =>
  expect(resetAt("2026-12-31").toISOString()).toEqual(
    "2027-01-01T00:00:00.000Z",
  ));
it("keeps a nonzero amount visible below minimum precision", () =>
  expect(equivalent("0.01", "GBP", "0.40")).toMatch(/^< /));
it("shows an exhausted limit without requesting an invalid zero quote", () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(["wallet/limits"], {
    limit: "10000.00",
    used: "10000.00",
    remaining: "0.00",
    day: new Date().toISOString().slice(0, 10),
  });
  client.setQueryData(["exchange-rates/quote?from=USD&to=INR&amount=1"], {
    exchangeRate: "85",
    rateSource: "demo",
    rateAsOf: new Date().toISOString(),
  });
  render(
    <QueryClientProvider client={client}>
      <Limit currency="INR" />
    </QueryClientProvider>,
  );
  expect(screen.getByText("Limit reached")).toBeTruthy();
  expect(screen.getByText("₹0.00")).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("value")).toEqual("100");
});
