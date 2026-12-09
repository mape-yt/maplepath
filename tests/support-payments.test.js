const test=require('node:test');
const assert=require('node:assert/strict');
const {supportPaymentOptions}=require('../services/supportPayments');
const {createApp}=require('../app');
const valid={SUPPORT_PAYMENTS_ENABLED:'true',SUPPORT_ETRANSFER_EMAIL:'project@example.invalid',
    SUPPORT_STRIPE_PAYMENT_LINK:'https://buy.stripe.com/test_Synthetic123'};

test('payment options stay off by default and never reuse the contact email',()=>{
    for(const env of [{},{SUPPORT_EMAIL:'personal@example.invalid'}, {...valid,SUPPORT_PAYMENTS_ENABLED:'false'}])
        assert.deepEqual(supportPaymentOptions(env),{interac:null,stripe:null});
    assert.deepEqual(supportPaymentOptions(valid),{interac:{email:valid.SUPPORT_ETRANSFER_EMAIL},stripe:{url:valid.SUPPORT_STRIPE_PAYMENT_LINK}});
    assert.equal(supportPaymentOptions({...valid,NODE_ENV:'production'}).stripe,null);
    assert.ok(supportPaymentOptions({...valid,NODE_ENV:'production',SUPPORT_STRIPE_PAYMENT_LINK:'https://buy.stripe.com/Synthetic123'}).stripe);
});

test('payment destinations reject unsafe URLs and malformed emails independently',()=>{
    for(const url of ['javascript:alert(1)','https://buy.stripe.com.evil.example/x',
        'https://buy.stripe.com@evil.example/x','http://buy.stripe.com/x',
        'https://buy.stripe.com/x?redirect=https://evil.example','https://buy.stripe.com/x#anything',
        'https://evil.example','sk_live_secret']) {
        const options=supportPaymentOptions({...valid,SUPPORT_STRIPE_PAYMENT_LINK:url});
        assert.equal(options.stripe,null);assert.ok(options.interac);
    }
    for(const email of ['<script>@example.com','hello\n@example.com','mailto:test@example.com','test@example.com?subject=hi'])
        assert.equal(supportPaymentOptions({...valid,SUPPORT_ETRANSFER_EMAIL:email}).interac,null);
});

test('payment options are public, are not cached, and cannot accept payment data',async t=>{
    const server=createApp().listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    const base='http://127.0.0.1:'+server.address().port;
    const options=await fetch(base+'/api/support/options');
    assert.equal(options.status,200);assert.equal(options.headers.get('cache-control'),'no-store');
    assert.deepEqual(await options.json(),supportPaymentOptions());
    const page=await fetch(base+'/support.html');
    assert.equal(page.status,200);assert.equal(page.headers.get('cache-control'),'no-store');
    const post=await fetch(base+'/api/support/options',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{}'});
    assert.equal(post.status,404);
});
