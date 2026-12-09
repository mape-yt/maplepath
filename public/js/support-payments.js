(async function(){
    const $=id=>document.getElementById(id);
    let paymentEmail='';
    function reset(){
        paymentEmail='';
        $('support-options').hidden=true;
        $('interac-ready').hidden=true;$('stripe-ready').hidden=true;
        $('interac-unavailable').hidden=false;$('stripe-unavailable').hidden=false;
        $('interac-email').textContent='';$('copy-status').textContent='';
        $('stripe-checkout').removeAttribute('href');$('support-retry').hidden=true;
    }
    async function load(){
        reset();$('support-status').textContent='Loading payment options…';
        try {
            const response=await fetch('/api/support/options',{cache:'no-store',credentials:'omit'});
            if(!response.ok)throw Error('Payment options could not load. Please retry.');
            const data=await response.json();
            if(data.interac?.email){
                paymentEmail=data.interac.email;$('interac-email').textContent=paymentEmail;
                $('interac-ready').hidden=false;$('interac-unavailable').hidden=true;
            }
            if(typeof data.stripe?.url==='string' && /^https:\/\/buy\.stripe\.com\/(?:test_)?[a-zA-Z0-9]+$/.test(data.stripe.url)){
                $('stripe-checkout').href=data.stripe.url;
                $('stripe-ready').hidden=false;$('stripe-unavailable').hidden=true;
            }
            $('support-options').hidden=false;
            $('support-status').textContent=paymentEmail || !$('stripe-ready').hidden ? '' : 'Support payments are not open yet. Thanks for being here.';
        }catch{
            reset();$('support-status').textContent='Payment options could not load. Please retry.';
            $('support-retry').hidden=false;
        }
    }
    $('copy-payment-email').addEventListener('click',async()=>{
        if(!paymentEmail)return;
        try{await navigator.clipboard.writeText(paymentEmail);$('copy-status').textContent='Email copied. Open your banking app to send an e-Transfer.';}
        catch{$('copy-status').textContent='Select the email above and copy it manually.';}
    });
    $('support-retry').addEventListener('click',load);
    await load();
})();
