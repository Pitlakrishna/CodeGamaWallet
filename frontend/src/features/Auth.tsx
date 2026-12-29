import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Wifi } from "lucide-react";
import { z } from "zod";
import { authenticate, countries } from "../api";
import { Brand, Theme } from "../ui";
type Fields = {
  email: string;
  name: string;
  password: string;
  confirm: string;
  country: string;
};
export function Auth({
  signup,
  done,
  expired,
}: {
  signup: boolean;
  done: (token: string, seconds: number) => void;
  expired: boolean;
}) {
  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({ defaultValues: { country: "IN" } });
  const [visible, set] = useState(false);
  const title = signup ? "Create account" : "Sign in";
  function field(
    key: Exclude<keyof Fields, "country">,
    label: string,
    validate: (s: string) => boolean | string,
    auto: string,
  ) {
    const secret = key === "password" || key === "confirm";
    return (
      <label>
        {label}
        <span className="relative block">
          <input
            autoComplete={auto}
            aria-invalid={!!errors[key]}
            placeholder={
              key === "email"
                ? "you@example.com"
                : key === "name"
                  ? "Your full name"
                  : key === "confirm"
                    ? "Repeat password"
                    : signup
                      ? "8–72 characters"
                      : "Enter your password"
            }
            type={
              secret && !visible
                ? "password"
                : key === "email"
                  ? "email"
                  : "text"
            }
            {...register(key, { required: "Required", validate })}
          />
          {key === "password" && (
            <button
              type="button"
              className="icon reveal"
              aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => set(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          )}
        </span>
        {errors[key] && <small role="alert">{errors[key].message}</small>}
      </label>
    );
  }
  return (
    <main className="auth">
      <section className="art">
        <Brand />
        <div className="cards" aria-hidden>
          <div className="plastic back" />
          <div className="plastic">
            <Brand />
            <Wifi />
            <i />
            <b>••••　 ••••　 ••••　 ••••</b>
          </div>
        </div>
        <div>
          <h1>
            One wallet.
            <br />
            Four currencies.
          </h1>
          <p>
            Send money, convert currencies and track every transaction in one
            place.
          </p>
        </div>
      </section>
      <section className="entry">
        <header>
          <Brand />
          <Theme />
        </header>
        <form
          noValidate
          className="stack"
          onSubmit={handleSubmit(
            async ({ name, email, password, country }) => {
              try {
                const r = await authenticate(
                  signup
                    ? { name, email, password, country }
                    : { email, password },
                );
                done(r.token, r.expiresIn);
              } catch (e) {
                setError("root", { message: (e as Error).message });
              }
            },
          )}
        >
          <div>
            <h1>{signup ? "Create your wallet" : "Welcome back"}</h1>
            <p>
              {signup
                ? "Get started with WalletFlow."
                : "Sign in to your WalletFlow account."}
            </p>
          </div>
          {expired && (
            <p role="alert">Session expired. Please sign in again.</p>
          )}
          {signup &&
            field(
              "name",
              "Full name",
              (v) =>
                (v.trim().length >= 2 && v.trim().length <= 100) ||
                "Use 2–100 characters",
              "name",
            )}
          {field(
            "email",
            "Email address",
            (v) =>
              z.string().trim().email().max(254).safeParse(v).success ||
              "Enter a valid email",
            "email",
          )}
          {field(
            "password",
            "Password",
            (v) =>
              (v.length <= 72 && (!signup || v.length >= 8)) ||
              "Use 8–72 characters",
            signup ? "new-password" : "current-password",
          )}
          {signup && (
            <>
              {field(
                "confirm",
                "Confirm password",
                (v) => v === getValues("password") || "Passwords must match",
                "new-password",
              )}
              <label>
                Country
                <select {...register("country")}>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <small>
                  Your wallet starts in your country’s currency.
                </small>
              </label>
            </>
          )}
          {errors.root && <div role="alert">{errors.root.message}</div>}
          <button className="primary" disabled={isSubmitting}>
            {isSubmitting ? "Please wait…" : title}
            <ArrowRight />
          </button>
          <p className="text-center">
            {signup ? "Already registered?" : "New to WalletFlow?"}{" "}
            <Link to={signup ? "/login" : "/register"}>
              {signup ? "Sign in" : "Create account"}
            </Link>
          </p>
        </form>
        <footer className="row justify-center">
          <LockKeyhole /> Simulated wallet · No real funds
        </footer>
      </section>
    </main>
  );
}
