# Billing operations

![Plans and payment providers](../../assets/screenshots/admin/17-plans-and-providers.jpg)

Plans have no price until you set one: **Billing > Plans > Monthly price**, then **Put on sale**.

## Connect a provider

| Provider | Variables | At the provider |
|---|---|---|
| Stripe: Visa, Mastercard, Apple Pay | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Add the webhook `https://your-site/api/webhooks/stripe` |
| M-Pesa (Daraja) | `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_SECRET` | Nothing: the callback address is sent with each request. Use a random secret of 24 or more characters |
| PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` | Add the webhook `https://your-site/api/webhooks/paypal` |
| Bank transfer | `BANK_ACCOUNT_NAME`, `BANK_NAME`, `BANK_ACCOUNT_NUMBER`, `BANK_SWIFT` | None |
| Payoneer | Not available | Its checkout is only open to approved merchants, so it is not built |

`PAYMENTS_MODE` applies to all of them. Stripe stays **Not configured** while its key does not match the mode, and events from the other mode are ignored.

No provider has been tested with a real merchant account in this project. Automated tests use stand-in replies written from the provider documentation. Complete a full sandbox payment, renewal and refund with each provider before taking money.

## Daily work

- **Bank transfers:** enter the invoice number, reference, amount and date from your statement. The amount must match exactly.
- **Refunds:** give an amount and a reason. The total can never exceed the payment. M-Pesa and bank refunds are recorded as **Manual action**: send the money yourself.
- **Reconcile:** compare each payment with the provider's statement and mark it.
- **Messages from providers:** shows every webhook and any that failed. Providers send failed ones again.

A payment that does not match its invoice is refused and raises a high security event.
