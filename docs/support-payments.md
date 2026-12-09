# Public support payments

The public `support.html` page works without an account. Public headers and footers
link to it; the signed-in sidebar has no support link. Payments default to OFF.
No payment email, Stripe account or live transaction was configured in this release.
Existing personal contact details were not changed.

## Owner setup, in order

1. Ask RBC: "Can my student personal chequing account receive voluntary tips for
   my website and Stripe payouts, or do I need another account?" RBC's
   [personal account agreement](https://www.rbcroyalbank.com/onlinebanking/servicech/disclosures/part3.html)
   restricts personal accounts to personal banking. Establish an eligible receiving
   account before activating support. Do not assume voluntary payments are exempt.
2. Create a dedicated project email and enable two-step verification. The email
   will be public. It does not need to be your bank's sign-in email.
3. In RBC online/mobile banking, find Interac e-Transfer Autodeposit settings.
   Register the chosen project email, select the eligible receiving account and
   complete the verification RBC sends. Confirm the registered recipient name:
   supporters see it; a project inbox does not hide that name or separate the funds.
4. Register with Stripe using accurate details for the actual operator. If under
   18, a parent/legal guardian must be the account owner before accepting payments
   or payouts. Follow [Stripe's age requirements](https://support.stripe.com/questions/age-requirement-to-create-a-stripe-account).
   Enter identity documents and banking details only inside Stripe's own onboarding,
   never in chat or the repository. Do not select a registered-charity status unless true.
5. In the Stripe web Dashboard, open Payment Links, choose New, then **Customers
   choose what to pay**. Use CAD and title **Support MaplePath** with a description
   such as "Optional tip supporting MaplePath's service, hosting and improvements."
   A suggested C$5 amount is optional. This model is one-time, not a subscription.
   Follow [Payment Link setup](https://docs.stripe.com/payment-links/create) and
   [tips/donations requirements](https://support.stripe.com/questions/requirements-for-accepting-tips-or-donations).
6. Test the checkout in Stripe's test environment before creating the live link.
   Complete Stripe's verification and make the live CAD Payment Link. Share only
   the public `https://buy.stripe.com/...` link and public project email with the
   developer. No Stripe API secret is needed for this integration.
7. After verifying the receiving account and destinations, configure the Render
   service Environment settings as described below, then save/redeploy. Until then
   leave payments off; the page can still be published and viewed.
8. Verify both methods and the displayed recipient before announcing payments.
   Confirm real transactions in RBC/Stripe, never from a MaplePath success message.
   A separate project inbox can also replace the existing Contact/Privacy address
   in a later update once the owner chooses it.

## Runtime configuration

| Variable | Meaning |
| --- | --- |
| `SUPPORT_PAYMENTS_ENABLED` | Exact `true` enables valid configured methods. Unset/false keeps both off. |
| `SUPPORT_ETRANSFER_EMAIL` | Public project email registered with Autodeposit. No default. |
| `SUPPORT_STRIPE_PAYMENT_LINK` | Canonical `https://buy.stripe.com/...` Payment Link. No query string or fragment; no default. |

Only configure the methods ready for use. Invalid destinations are suppressed.
Production suppresses Stripe `test_` links. To disable payments, unset the enable
flag and restart/redeploy. Never put credentials in the public HTML or Git.
The existing `SUPPORT_EMAIL` setting is only a contact address and is never reused
as an e-Transfer destination.

The public GET `/api/support/options` returns only public payment destinations or
null. It is not cached and does not query the database. POST does not accept a
payment. The browser does not send account credentials when fetching the options.

## Payment flow and scope

The card button opens Stripe-hosted checkout in a new tab. It is not an embedded
form: there is no Stripe secret key, SDK, iframe, webhook or card data in MaplePath.
Existing security headers stay intact. Bank/Stripe systems handle financial data.
There is no donor history or automated payment confirmation. Copying an email,
clicking a link or adding `?paid=true` to the page never marks anything paid.
Use the provider dashboard for payment verification and refunds.

Stripe domestic-card pricing checked during setup: 2.9% + C$0.30; other charges may
apply. [Current pricing](https://stripe.com/en-ca/payments/pricing).
The website intentionally does not hardcode fees or promise tax receipts.

## Files in this release

Created: `public/support.html`, `public/css/support-payments.css`,
`public/js/support-payments.js`, `services/supportPayments.js`,
`tests/support-payments.test.js`, `tests/e2e/support-page.test.js`, and this document.
Updated: `app.js`, `public/css/style.css`, `tests/public-pages.test.js`,
and public `index.html`, `about.html`, `aboutdev.html`, `community-method.html`,
`contact.html`, `privacy.html` for Support navigation.

The previous draft's dashboard sidebar/link changes were undone. Existing Contact
and Privacy assets `support.css` and `support.js` are unchanged. No database models,
real records, .env files, bank settings or payment-provider accounts were changed.
The earlier external-timeline import work is separate and not part of this release.

## Validation

The working-copy regression suite passed 77 tests (including four unrelated local
external-import tests). The browser test exercises anonymous access, public links,
absence of a dashboard link, inactive/configured states, clipboard success/denial,
network-error retry, zero session cookies and no fake payment confirmation.
All seven public pages were checked at widths 320, 390, 768, 900, 1024, 1440 and
1920 pixels. Phone and desktop screenshots were visually reviewed. No physical
device/Safari or real payment was tested.
