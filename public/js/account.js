(async function(){
    if (!await MaplePathSession.require()) return;
    const $=id=>document.getElementById(id);
    async function request(path,body){
        const response=await fetch('/api/account'+path,{method:body?'POST':'GET',cache:'no-store',
            headers:{'Content-Type':'application/json','X-Requested-With':'MaplePath'},body:body?JSON.stringify(body):undefined});
        const data=await response.json();
        if(!response.ok)throw new Error(data.message||'Please try again.');
        return data;
    }
    function signedOut(){localStorage.removeItem('username');localStorage.removeItem('journeyType');window.location.href='auth.html?mode=login';}
    function submit(id,work){
        const form=$(id);
        form.addEventListener('submit',async event=>{
            event.preventDefault();
            const button=form.querySelector('button');if(button.disabled)return;
            const message=form.querySelector('[role="status"]');message.textContent='';button.disabled=true;
            try {await work(message);form.querySelectorAll('input[type="password"]').forEach(input=>input.value='');}
            catch(error){message.textContent=error.message;}
            finally{button.disabled=false;}
        });
    }
    try {
        const data=await request('');
        $('account-content').hidden=false;
        const allowed=data.communityEligible && data.communityAvailable;
        const choice=$('share-timelines');
        choice.checked=data.communitySharing===true;
        $('sharing-form').hidden=!allowed && !choice.checked;
        $('sharing-note').textContent=allowed
            ? 'Optional. Include past and future eligible steps, durations, location group and permit type in comparisons. Other users see group results only. Turn this off at any time to exclude your data from new calculations.'
            : (data.communityAvailable ? 'This test account is excluded from community results.' : 'Community contributions are paused. Test records stay excluded.');
        $('sharing-form').addEventListener('submit',async event=>{
            event.preventDefault();
            const button=event.target.querySelector('button'),status=$('sharing-status');
            if(button.disabled)return;
            button.disabled=choice.disabled=true;
            const enabled=choice.checked;
            status.textContent='Saving…';
            status.removeAttribute('data-error');
            try {
                const saved=await request('/community',{enabled});
                choice.checked=data.communitySharing=saved.communitySharing;
                status.textContent=saved.message;
                event.target.hidden=!allowed && !choice.checked;
            }catch(error){
                choice.checked=data.communitySharing;
                status.setAttribute('data-error','');
                status.textContent=error.message+' Refresh to check your saved preference.';
            }finally{button.disabled=choice.disabled=false;}
        });
        if(location.hash==='#community-sharing')$('community-sharing').focus();
        $('email-status').textContent=data.email?`Verified: ${data.email}`:'No verified recovery email yet.';
        if(data.pendingEmail)$('email-status').textContent+=` Verification pending: ${data.pendingEmail}`;
        if(!data.emailRecoveryAvailable){$('email-form').hidden=true;$('email-status').textContent+=' Email setup will be available when MaplePath’s email service is connected.';}
    }catch(error){$('account-notice').textContent=error.message;}
    submit('email-form',async message=>{const data=await request('/email',{email:$('account-email').value,password:$('email-password').value});message.textContent=data.message;});
    submit('password-form',async()=>{
        if($('new-password').value!==$('confirm-password').value)throw new Error('The new passwords do not match.');
        await request('/password',{currentPassword:$('current-password').value,newPassword:$('new-password').value});signedOut();
    });
    submit('delete-form',async()=>{await request('/delete',{password:$('delete-password').value,confirmation:$('delete-confirmation').value});localStorage.removeItem('username');localStorage.removeItem('journeyType');window.location.href='auth.html?deleted=1';});
    submit('logout-all-form',async()=>{await request('/logout-all',{});signedOut();});
})();
