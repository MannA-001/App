const {chromium}=require('playwright');
const origin='http://localhost:8096';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:false,args:['--window-position=0,40','--window-size=1280,740']});
 try{
 const ctx=await browser.newContext({viewport:null,colorScheme:'light',recordVideo:{dir:'out',size:{width:1512,height:769}}});
 await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin});
 await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const page=await ctx.newPage();
 page.setDefaultTimeout(15000);
 await page.bringToFront();
 const exec=require('node:util').promisify(require('node:child_process').execFile);
 const wait=n=>page.waitForTimeout(n);
 const press=k=>page.keyboard.press(k);
 const see=()=>page.evaluate(()=>String(window.getSelection()));
 console.log('Chrome',browser.version(),process.platform);
 let n=0,dups=0;
 async function run(field,editor,s,positions,clickCount,copy,key='Backspace'){
  await editor.waitFor({state:'visible'});
  for(const [i,x] of positions.entries()){
   await editor.click();
   if((await editor.innerText()).trim()){await press('Meta+a');await press('Backspace');}
   await page.keyboard.type(s,{delay:i===0?95:40});
   await wait(i===0?800:270);
   const before=(await editor.innerText()).trim();
   if(before!==s)throw Error('Draft mismatch '+before);
   const b=await editor.boundingBox();
   const y=b.y+b.height/2;
   const xy=await page.evaluate(()=>({x:screenX+(outerWidth-innerWidth)/2,y:screenY+outerHeight-innerHeight,w:innerWidth,h:innerHeight}));
   if(b.x+x>xy.w||y>xy.h)throw Error('Target outside window');
   const gesture=exec('./MacInput',[String(xy.x+b.x+x),String(xy.y+y),String(clickCount),copy?'copy':'plain']);
   await wait(710);
   const selected=await see();
   await gesture;
   await wait(430);
   const clip=copy?await page.evaluate(()=>navigator.clipboard.readText().catch(()=>null)):null;
   const pre=selected;
   const after=(await editor.innerText()).trim();
   const expected=s.slice(0,-1)+s;
   const duplicate=after===expected;
   console.log('CASE '+JSON.stringify({field,before,x,clickCount,copy,key,selected,pre,clip,after,duplicate}));
   n++;
   if(duplicate){dups++;await page.screenshot({path:'out/dup-'+n+'.png'});await wait(2500);}
  }
 }
 for(const id of ['1038750002','1038750001']){
  await page.goto(origin+'/r/'+id,{waitUntil:'domcontentloaded'});
  const c=page.locator('[contenteditable="true"][aria-multiline="true"]:visible').last();
  await c.waitFor({timeout:90000});await wait(3000);
  const field=id.endsWith('1')?'workspace':'report';
  await run(field,c,'hjkljhlhhjkljhlhk',[222,150,55],3,null);
  if(field==='report'){
   
   await run(field,c,'kjhgkgk',[32,26],2,null);
  }
  if(field==='workspace'){
   await page.getByText('$20.00',{exact:true}).click();
   const diag=page.getByRole('dialog').last();
   await diag.getByRole('button',{name:'Description',exact:true}).click();
   await wait(650);
   const editors=page.locator('[contenteditable=true]:visible');
   await wait(900);
   const bounds=await editors.evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {x:r.left,y:r.top,h:r.height,focus:e===document.activeElement}}));
   console.log('Editor positions',bounds);
   const slot=bounds.findIndex(b=>b.x>530&&b.y>40&&b.y<500&&b.h>0);
   if(slot<0)throw Error('Cannot identify inline editor');
   const d=editors.nth(slot);
   if((await d.boundingBox()).y>500)throw Error('Description did not open');
   await run('description',d,'google.com',[135,130,55,16],2,'Meta+c');
   await run('description',d,'google.com',[135,75,16],3,'Meta+c');
  }
 }
 console.log('RESULT',dups,'/',n);
 await ctx.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
