import { z } from "zod";
export const PRODUCT_ID = "tillvora-pos";
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email());
const id = (p: string) => z.string().regex(new RegExp(`^${p}_[a-z0-9]{20,40}$`));
export const CheckoutInput = z.strictObject({
  edition: z.string().regex(/^[a-z]{3,30}$/), quantity: z.number().int().min(1).max(10), coupon: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/).optional(),
  name: z.string().trim().min(2).max(120), email, phone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/).optional(), company: z.string().trim().max(120).optional(),
  locale: z.enum(["en", "si"]), clientRequestId: z.uuid(), acceptTerms: z.literal(true),
});
export type CheckoutInput = z.infer<typeof CheckoutInput>;
export const Envelope = z.strictObject({ format: z.string().max(60), key_id: z.string().max(60), payload: z.string().regex(/^[A-Za-z0-9_-]+$/).max(6000), signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/) });
export type Envelope = z.infer<typeof Envelope>;
export const ActivationRequest = z.strictObject({
  type: z.literal("activation-request"), product_id: z.literal(PRODUCT_ID), app_version: z.string().max(30), major_version: z.number().int().min(1).max(99), created_at: z.number().int(),
  device_label: z.string().max(60), device_public_key: z.string().regex(/^[A-Za-z0-9_-]{43}$/), installation_id: z.uuid(), nonce: z.string().regex(/^[0-9a-f]{32}$/),
});
export const orderId = id("ord"), licenseId = id("lic");
/** The parts of a Payments.lk payment this shop relies on. Extra fields are allowed; missing or odd ones are refused. */
export const GatewayPayment = z.object({ id: z.string().min(3).max(100), mode: z.enum(["test", "live"]), status: z.string().max(40), amountCents: z.number().int().positive(), currency: z.string().length(3), reference: z.string().max(64).nullable(), checkoutId: z.string().max(100).nullish() });
export type GatewayPayment = z.infer<typeof GatewayPayment>;
export const GatewayCheckout = z.object({ id: z.string().min(3).max(100), mode: z.enum(["test", "live"]), status: z.enum(["open", "processing", "completed", "expired", "canceled"]), url: z.url(), expiresAt: z.string(), payment: GatewayPayment });
export type GatewayCheckout = z.infer<typeof GatewayCheckout>;
export const GatewayRefund = z.object({ id: z.string().min(3).max(100), mode: z.enum(["test", "live"]), paymentId: z.string().max(100), status: z.string().max(40), amountCents: z.number().int().positive() });
export const GatewayEvent = z.object({ id: z.string().regex(/^[\w-]{6,100}$/), object: z.literal("event"), type: z.string().max(80), mode: z.enum(["test", "live"]), created: z.string(), data: z.record(z.string(), z.unknown()) });
