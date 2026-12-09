// No accounts, Atlas or real payments. All configured destinations below are synthetic.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createApp}=require('../../app');
test('public support: anonymous access, navigation, responsive layouts, clipboard and retry',
    {timeout:180000},async()=>{
    const keys=['SUPPORT_PAYMENTS_ENABLED','SUPPORT_ETRANSFER_EMAIL','SUPPORT_STRIPE_PAYMENT_LINK','NODE_ENV'];
    const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
    for(const key of keys)delete process.env[key];
    const server=createApp().listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    let browser;
    try {
        browser=await chromium.launch({headless:true});
        const context=await browser.newContext({baseURL:base,permissions:['clipboard-read','clipboard-write']});
        const page=await context.newPage();const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        const output=path.resolve('.qa-output');fs.mkdirSync(output,{recursive:true});
        const pages=['index.html','about.html','aboutdev.html','contact.html','privacy.html','community-method.html','support.html'];
        for(const width of [320,390,768,900,1024,1440,1920]){
            await page.setViewportSize({width,height:900});
            for(const file of pages){
                assert.equal((await page.goto(base+'/'+file)).status(),200);
                assert.equal(new URL(page.url()).pathname,'/'+file);
                const sizes=await page.evaluate(()=>({width:innerWidth,body:document.body.scrollWidth,document:document.documentElement.scrollWidth}));
                assert.ok(Math.max(sizes.body,sizes.document)<=width+1,file+' '+JSON.stringify(sizes));
                assert.equal(await page.locator('.site-nav__link--support').isVisible(),true,file);
                assert.equal(await page.locator('.site-footer a[href="support.html"]').count(),1);
            }
            await page.locator('#support-options').waitFor({state:'visible'});
            assert.match(await page.locator('#support-status').textContent(),/not open yet/);
            assert.equal(await page.locator('#stripe-checkout').getAttribute('href'),null);
            assert.equal(await page.locator('#interac-email').textContent(),'');
            await page.screenshot({path:path.join(output,'public-support-'+width+'.png'),fullPage:true});
        }
        await page.goto(base+'/');await page.locator('.site-nav__link--support').click();
        await page.waitForURL('**/support.html');
        assert.equal(await page.locator('.site-nav__link--support').getAttribute('aria-current'),'page');
        assert.equal(await page.locator('#sidebar-container').count(),0);
        const sidebar=await context.request.get('/components/sidebar.html');
        assert.doesNotMatch(await sidebar.text(),/support\.html/);
        process.env.SUPPORT_PAYMENTS_ENABLED='true';
        process.env.SUPPORT_ETRANSFER_EMAIL='synthetic-maplepath-support@example.invalid';
        process.env.SUPPORT_STRIPE_PAYMENT_LINK='https://buy.stripe.com/test_Synthetic123';
        for(const width of [320,768,1440]){
            await page.setViewportSize({width,height:900});await page.goto(base+'/support.html?paid=true');
            await page.locator('#interac-ready').waitFor({state:'visible'});
            const overflowing=await page.evaluate(()=>Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)>innerWidth+1);
            assert.equal(overflowing,false);
            assert.equal(await page.locator('#stripe-checkout').getAttribute('href'),process.env.SUPPORT_STRIPE_PAYMENT_LINK);
            assert.doesNotMatch(await page.locator('main').textContent(),/payment received|payment successful/i);
        }
        await page.locator('#copy-payment-email').click();
        assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),process.env.SUPPORT_ETRANSFER_EMAIL);
        assert.match(await page.locator('#copy-status').textContent(),/Email copied/);
        await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('fixture denied');}},configurable:true}));
        await page.locator('#copy-payment-email').click();assert.match(await page.locator('#copy-status').textContent(),/manually/);
        await page.route('**/api/support/options',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
        await page.reload();await page.locator('#support-retry').waitFor({state:'visible'});
        assert.equal(await page.locator('#support-options').isVisible(),false);
        await page.unroute('**/api/support/options');await page.locator('#support-retry').click();
        await page.locator('#interac-ready').waitFor({state:'visible'});
        assert.deepEqual(errors,[]);
        assert.equal((await context.cookies()).length,0);
        await context.close();
    } finally {
        await browser?.close();await new Promise(resolve=>server.close(resolve));
        for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}
    }
});
