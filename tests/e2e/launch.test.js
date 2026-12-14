// Dedicated local database and intercepted mail only. Never load .env or Atlas.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {MongoMemoryReplSet}=require('mongodb-memory-server');
const mongoose=require('mongoose');
const mail=require('../../services/accountEmail');
const {createApp}=require('../../app');
const User=require('../../models/User');
const TimelineRecord=require('../../models/TimelineRecord');
const Application=require('../../models/Application');
const Session=require('../../models/Session');

test('launch browser checks: responsive pages, onboarding, Journey, recovery and deletion', {timeout:240000},async t=>{
    process.env.COMMUNITY_DATA_MODE='testing';
    process.env.SUPPORT_EMAIL='private-reply@example.com';
    delete process.env.PUBLIC_SUPPORT_EMAIL;
    const replica=await MongoMemoryReplSet.create({binary:{version:'8.0.17'},replSet:{count:1,storageEngine:'wiredTiger'}});
    let browser,server;
    const messages=[];
    const oldReady=mail.ready,oldSend=mail.send;
    mail.ready=()=>true;mail.send=async(to,purpose,token)=>messages.push({to,purpose,token});
    const output=path.resolve('.qa-output');fs.mkdirSync(output,{recursive:true});
    try{
        await mongoose.connect(replica.getUri('maplepath_test_launch'));
        await Promise.all([User.init(),TimelineRecord.init(),Application.init(),Session.init()]);
        server=createApp().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
        let base='http://127.0.0.1:'+server.address().port;
        browser=await chromium.launch({headless:true});
        async function layout(page,label){
            await page.evaluate(()=>document.fonts.ready);
            const overflow=await page.evaluate(()=>({width:innerWidth,body:document.body.scrollWidth,document:document.documentElement.scrollWidth}));
            assert.ok(Math.max(overflow.body,overflow.document)<=overflow.width+1,label+' overflow: '+JSON.stringify(overflow));
        }
        await t.test('public pages at 320, 390, 768 and 1280 pixels',async()=>{
            const context=await browser.newContext();const page=await context.newPage();
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            for(const width of [320,390,768,1280]){
                await page.setViewportSize({width,height:900});
                for(const file of ['index.html','about.html','aboutdev.html','auth.html','contact.html','privacy.html','community-method.html','recover.html']){
                    const response=await page.goto(base+'/'+file);assert.equal(response.status(),200);
                    await layout(page,file+' '+width);
                }
            }
            assert.equal((await (await page.request.get(base+'/api/support')).json()).email,'maplepathsupport@gmail.com');
            for(const file of ['contact.html','privacy.html']){
                await page.goto(base+'/'+file);
                await page.waitForLoadState('networkidle');
                assert.equal(await page.locator('[data-support-email]').first().getAttribute('href'),'mailto:maplepathsupport@gmail.com');
            }
            assert.deepEqual(errors,[]);await context.close();
        });
        const scenarios=[
            {name:'planning',type:'planning'},
            {name:'express-entry',type:'pathway',pathway:'Express Entry',stream:'Canadian Experience Class (CEC)'},
            {name:'pnp-completed',type:'completed',pathway:'Provincial Nominee Program',province:'Manitoba'},
            {name:'study-permit',type:'pathway',pathway:'Study Permit'},
            {name:'work-permit',type:'pathway',pathway:'Work Permit'}
        ];
        for(const scenario of scenarios)await t.test(scenario.name,async()=>{
            // Each scenario gets a fresh app limiter, preserving production rate limits.
            await new Promise(r=>server.close(r));server=createApp().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;
            const context=await browser.newContext({viewport:{width:390,height:844}});
            const page=await context.newPage(),errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            process.env.COMMUNITY_DATA_MODE=scenario.name==="planning" ? "community" : "testing";
            const username='launch-'+scenario.name,password='Launch88';
            await page.goto(base+'/auth.html?mode=signup');
            await page.locator('#signup-username').fill(username);await page.locator('#signup-password').fill(password);
            await page.locator('#signup-form button[type=submit]').click();
            await page.locator('#login-form').waitFor({state:'visible'});
            await page.locator('#login-username').fill(username);await page.locator('#login-password').fill(password);
            await page.locator('#login-form button[type=submit]').click();await page.waitForURL('**/onboarding.html');
            await page.locator('#location option').nth(1).waitFor({state:'attached'});
            await page.locator('[data-journey-type="'+scenario.type+'"]').click();
            if(scenario.pathway){
                await page.locator('#pathway').selectOption(scenario.pathway);
                if(scenario.province)await page.locator('#pnp-province').selectOption(scenario.province);
                await page.locator('#stream').waitFor({state:'visible'});
                await page.locator('#stream').selectOption(scenario.stream || {index:1});
            }
            if(scenario.pathway)assert.match(await page.locator('#intake-note').innerText(),/Reviewed \d{4}-/);
            await page.locator('#location').selectOption('Inside Canada');
            for(const id of ['current-status','settlement-province','application-status','current-stage']){
                const select=page.locator('#'+id);
                if(await select.isVisible() && await select.isEnabled())await select.selectOption({index:1});
            }
            await layout(page,'onboarding '+scenario.name);
            await page.locator('#save-profile').click();await page.waitForURL('**/dashboard.html');
            const user=await User.findOne({username});assert.ok(user.profileCompleted);
            assert.equal(user.immigrationProfile.journeyStartDate,null,'Unknown start remains unknown');
            for(const width of [320,768,900,1024,1280,1920]){
                await page.setViewportSize({width,height:900});
                for(const file of ['dashboard.html','profile.html','journey.html','account.html']){
                    await page.goto(base+'/'+file);await page.locator('#sidebar-container nav').waitFor();
                    await page.waitForLoadState('networkidle');
                    if(file==='journey.html' && scenario.pathway && width===320) {
                        await page.locator('.intake-note').first().waitFor({state:'visible',timeout:5000});
                    }
                    await layout(page,scenario.name+' '+file+' '+width);
                    if(width===320 || width===1280)await page.screenshot({path:path.join(output,scenario.name+'-'+file.replace('.html','')+'-'+width+'.png'),fullPage:true});
                }
            }
            const preference=enabled=>page.request.post(base+'/api/account/community',{data:{enabled},headers:{'X-Requested-With':'MaplePath'}});
            if(scenario.name==='planning'){
                assert.equal(user.communityEligible,true);
                assert.equal(user.communitySharing,false);
                await page.goto(base+'/account.html#community-sharing');
                const checkbox=page.locator('#share-timelines');
                await checkbox.waitFor({state:'visible'});
                assert.equal(await checkbox.isChecked(),false);
                assert.equal((await preference('true')).status(),400);
                const seeded=await User.create(Array.from({length:6},(_,i)=>({
                    username:'peer'+i,passwordHash:'fixture',communitySharing:true,communityEligible:i!==5
                })));
                const row={pathway:'Express Entry',profileKey:'EE-CEC',stepOrder:1,stepTitle:'Check Eligibility',dataSource:'self-reported',
                    status:'completed',startedAt:new Date(Date.now()-8*86400000),completedAt:new Date(Date.now()-86400000),durationDays:7};
                await TimelineRecord.insertMany([user,...seeded].map(owner=>({...row,ownerId:owner._id,username:owner.username})));
                const summary=async()=> (await page.request.get(base+'/api/analytics/EE-CEC/1')).json();
                assert.equal((await summary()).totalUsers,5);
                await checkbox.check();await page.locator('#sharing-form button').click();
                await page.waitForFunction(()=>document.querySelector('#sharing-status').textContent.includes('enabled'));
                assert.equal((await User.findById(user._id)).communitySharing,true);
                assert.equal((await summary()).totalUsers,5);
                await User.updateOne({_id:seeded[0]._id},{$set:{communitySharing:false}});
                assert.equal((await summary()).status,'insufficient-data');
                process.env.COMMUNITY_DATA_MODE='testing';
                assert.equal((await preference(false)).status(),200);
                assert.equal((await preference(true)).status(),409);
                assert.equal((await User.findById(user._id)).communitySharing,false);
                await TimelineRecord.deleteMany({profileKey:'EE-CEC'});
                await User.deleteMany({_id:{$in:seeded.map(owner=>owner._id)}});
            }else{
                process.env.COMMUNITY_DATA_MODE='community';
                assert.equal((await preference(true)).status(),409,'Testing accounts stay excluded');
                process.env.COMMUNITY_DATA_MODE='testing';
            }
            if(scenario.name==='express-entry'){
                await page.setViewportSize({width:390,height:844});await page.goto(base+'/dashboard.html');
                await page.locator('#next-step-link').click();
                await page.waitForURL('**/journey.html#step-1');
                await page.locator('#step-1 .stage-expander[open]').waitFor();
                await page.waitForFunction(()=>document.querySelector('#step-1').getBoundingClientRect().top < innerHeight);
                const future=page.locator('#step-3 .stage-toggle');
                await future.press('Enter');
                await page.locator('#step-3 .stage-expander[open]').waitFor();
                await future.press('Enter');
                assert.equal(await page.locator('#step-3 .stage-expander').getAttribute('open'),null);
                const start=page.locator('[data-action="start"]').first();await start.click();
                await page.locator('#timeline-edit-dialog').waitFor({state:'visible'});
                await page.locator('#timeline-start-date').fill('2026-01-01');
                await page.locator('#timeline-edit-save').click();
                await page.locator('#timeline-edit-dialog').waitFor({state:'hidden'});
                await page.locator('[data-action="complete"]').first().click();
                await page.locator('#timeline-finish-date').fill('2026-01-10');
                await page.locator('#timeline-edit-save').click();
                await page.locator('#timeline-edit-dialog').waitFor({state:'hidden'});
                await page.locator('[data-action="edit-dates"]').first().click();
                await page.locator('#timeline-start-date').fill('2026-01-02');
                await page.locator('#timeline-edit-save').click();await page.locator('#timeline-edit-dialog').waitFor({state:'hidden'});
                const record=await TimelineRecord.findOne({username});assert.equal(record.status,'completed');assert.equal(record.durationDays,8);
                // Exercise the recovery UI using captured local email, never real inboxes.
                await page.goto(base+'/account.html');await page.locator('#account-email').fill('launch@example.com');
                await page.locator('#email-password').fill(password);await page.locator('#email-form button').click();
                await page.waitForFunction(()=>document.querySelector('#email-form [role=status]').textContent.includes('Check your inbox'));
                const verification=messages.find(m=>m.purpose==='verify');assert.ok(verification);
                await page.goto(base+'/recover.html#purpose=verify&token='+verification.token);await page.locator('#recovery-submit').click();
                await page.waitForFunction(()=>document.querySelector('#recovery-message').textContent.includes('Email verified'));
                await page.goto(base+'/recover.html');await page.locator('#recovery-email').fill('launch@example.com');await page.locator('#recovery-submit').click();
                await page.waitForFunction(()=>document.querySelector('#recovery-message').textContent.includes('If that address'));
                const reset=messages.find(m=>m.purpose==='reset');assert.ok(reset);
                await page.goto(base+'/recover.html#purpose=reset&token='+reset.token);await page.waitForFunction(()=>location.hash==='');
                await page.locator('#recovery-password').fill('Updated8');await page.locator('#recovery-confirm').fill('Updated8');await page.locator('#recovery-submit').click();
                await page.waitForFunction(()=>document.querySelector('#recovery-message').textContent.includes('Password reset'));
                await page.goto(base+'/auth.html?mode=login');await page.locator('#login-username').fill(username);await page.locator('#login-password').fill('Updated8');
                await page.locator('#login-form button[type=submit]').click();await page.waitForURL('**/dashboard.html');
            }
            if(scenario.name==='planning'){
                await page.goto(base+'/journey.html');
                await page.locator('.journey-empty-action').waitFor();
                assert.equal(await page.locator('#journey-summary').isVisible(),false);
                await page.goto(base+'/dashboard.html');
                await page.locator('#new-task').fill('Prepare language test');
                await page.locator('#add-task-btn').click();
                await page.getByText('Prepare language test',{exact:true}).waitFor();
                await page.locator('.task-list-main input').check();
                await page.waitForFunction(()=>document.querySelector('#task-count').textContent==='0 open');
                await page.reload();
                await page.waitForFunction(()=>document.querySelector('.task-list-main input')?.checked);
                await page.locator('.task-delete-btn').click();
                await page.locator('#task-empty').waitFor({state:'visible'});
                await page.locator('[data-section="tasks"]').click();
                await page.waitForFunction(()=>document.querySelector('[data-section="tasks"]')?.getAttribute('aria-current')==='location');
                assert.equal(await page.locator('.sidebar nav [aria-current]').count(),1);
                await page.setViewportSize({width:320,height:900});
                await page.goto(base+'/profile.html');
                await page.locator('#edit-profile-btn').click();
                await page.locator('#edit-section').waitFor({state:'visible'});
                await layout(page,'profile editor');
                await page.locator('#save-btn').click();
                await page.locator('#edit-section').waitFor({state:'hidden'});
                await page.locator('.account-tabs a[href="account.html"]').click();
                await page.locator('#account-content').waitFor({state:'visible'});
                assert.equal(await page.locator('.sidebar a[data-page="profile.html"]').getAttribute('aria-current'),'page');
                await page.route('**/api/auth/session',route=>route.fulfill({status:429,contentType:'application/json',body:'{"message":"Too many requests"}'}));
                await page.goto(base+'/account.html');await page.locator('#session-load-error').waitFor();
                assert.ok(page.url().endsWith('/account.html'),'temporary throttling must not redirect to login');
                assert.equal(await page.evaluate(()=>localStorage.getItem('username')),username);
                await page.unroute('**/api/auth/session');await page.locator('#session-load-error button').click();
                await page.locator('#account-content').waitFor({state:'visible'});
            }
            if(scenario.name==='work-permit'){
                await page.locator('#sidebar-logout').click();await page.waitForURL('**/auth.html');
                await page.locator('#login-tab').click();
                await page.locator('#login-username').fill(username);await page.locator('#login-password').fill(password);
                await page.locator('#login-form button[type=submit]').click();await page.waitForURL('**/dashboard.html');
            }
            await page.goto(base+'/account.html');await page.locator('#account-content').waitFor({state:'visible'});
            await page.locator('.account-card--danger summary').click();await page.locator('#delete-password').fill(scenario.name==='express-entry'?'Updated8':password);
            await page.locator('#delete-confirmation').fill('DELETE');await page.locator('#delete-form button').click();await page.waitForURL('**/auth.html?deleted=1');
            assert.equal(await User.countDocuments({username}),0);assert.equal(await TimelineRecord.countDocuments({username}),0);
            assert.equal(await Application.countDocuments({username}),0);assert.equal(await Session.countDocuments({userId:user._id}),0);
            assert.deepEqual(errors,[]);await context.close();
        });
    }finally{
        mail.ready=oldReady;mail.send=oldSend;
        if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));
        await mongoose.disconnect();await replica.stop();
    }
});
