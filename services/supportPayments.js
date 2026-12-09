// Only publish payment destinations deliberately enabled by the operator.
// These are public destinations, never bank credentials or Stripe secret keys.
function supportPaymentOptions(env=process.env) {
    if (env.SUPPORT_PAYMENTS_ENABLED !== 'true') return {interac:null,stripe:null};
    const email=env.SUPPORT_ETRANSFER_EMAIL || '';
    const interac=email.length<=254 && /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
        ? {email} : null;
    const link=env.SUPPORT_STRIPE_PAYMENT_LINK || '';
    // Canonical Stripe Payment Links only. No arbitrary redirects or credentials.
    const allowed=/^https:\/\/buy\.stripe\.com\/(?:test_)?[a-zA-Z0-9]+$/.test(link);
    const testLink=link.startsWith('https://buy.stripe.com/test_');
    const stripe=allowed && !(env.NODE_ENV==='production' && testLink) ? {url:link} : null;
    return {interac,stripe};
}
module.exports={supportPaymentOptions};
