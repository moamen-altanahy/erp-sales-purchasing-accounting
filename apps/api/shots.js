const puppeteer=require('puppeteer-core');
const U='https://erp-accounting-two.vercel.app';
(async()=>{
 const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 const p=await b.newPage();
 await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await p.goto(U+'/login',{waitUntil:'networkidle2'});
 await p.screenshot({path:'/downloads/erp-proof/01-login.png'});
 await Promise.all([p.waitForNavigation({waitUntil:'networkidle2'}).catch(()=>{}),p.click('button[type=submit]')]);
 await new Promise(r=>setTimeout(r,2500));
 const pages=[['02-dashboard','/'],['03-invoices','/invoices'],['04-inventory','/inventory'],['05-reports','/reports'],['06-journal','/journal']];
 for(const [n,u] of pages){ await p.goto(U+u,{waitUntil:'networkidle2'}); await new Promise(r=>setTimeout(r,2500)); await p.screenshot({path:`/downloads/erp-proof/${n}.png`}); }
 await b.close();
})();
