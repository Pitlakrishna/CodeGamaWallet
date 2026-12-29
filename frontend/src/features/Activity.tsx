import { Decimal } from "decimal.js";
import {
  BarChart,
  Bar,
  Rectangle,
  ResponsiveContainer,
  XAxis,
  Tooltip,
} from "recharts";
import { money, date, type Item } from "../api";
export default function Activity({ items }: { items: Item[] }) {
  const sum = (type: string) =>
    money(
      items
        .reduce(
          (a, i) => (i.type === type ? a.plus(i.amount) : a),
          new Decimal(0),
        )
        .toFixed(2),
      items[0].currency,
    );
  const data = items
    .slice()
    .reverse()
    .map((i) => ({
      label: date(i.createdAt),
      amount: Number(i.amount),
      direction: i.type,
      exact: money(i.amount, i.currency),
    }));
  return (
    <section className="panel activity">
      <div className="row justify-between">
        <h2>Cash flow</h2>
        <small>
          Latest {items.length}{" "}
          {items.length === 1 ? "transaction" : "transactions"} · oldest first
        </small>
      </div>
      <div className="row totals">
        <div>
          Money in<h2 className="credit">{sum("credit")}</h2>
        </div>
        <div>
          Money out<h2 className="debit">{sum("debit")}</h2>
        </div>
      </div>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <XAxis
              dataKey="label"
              tickFormatter={(_, index) => String(index + 1)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
            />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="panel">
                    {payload[0].payload.label} · {payload[0].payload.direction}{" "}
                    {payload[0].payload.exact}
                  </div>
                ) : null
              }
            />
            <Bar
              dataKey="amount"
              minPointSize={3}
              maxBarSize={40}
              isAnimationActive={false}
              shape={(props) => (
                <Rectangle
                  x={props.x}
                  y={props.y}
                  width={props.width}
                  height={props.height}
                  radius={4}
                  fill={
                    props.payload.direction === "credit" ? "#16ad88" : "#df6474"
                  }
                />
              )}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
