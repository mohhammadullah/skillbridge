import { NoopPaymentProvider } from "./noop-payment.provider";
import { SslCommerzPaymentProvider } from "./sslcommerz-payment.provider";
import { StripePaymentProvider } from "./stripe-payment.provider";
import type { PaymentProvider } from "./payment-provider.interface";

export type { PaymentProvider } from "./payment-provider.interface";
export * from "./payment-provider.interface";

export function createPaymentProvider(env: NodeJS.ProcessEnv): PaymentProvider {
  const name = (env.PAYMENT_PROVIDER ?? "none").toLowerCase().trim();
  if (name === "sslcommerz") return new SslCommerzPaymentProvider(env);
  if (name === "stripe") return new StripePaymentProvider(env);
  return new NoopPaymentProvider();
}
