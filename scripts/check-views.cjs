const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const dir='output/ui-check';fs.mkdirSync(dir,{recursive:true});
(async()=>{
const b=await chromium.launch({channel:'chrome'});
try{for(const [width,height] of [[1280,720],[1440,900]]){
const p=await b.newPage({viewport:{width,height}});
p.setDefaultTimeout(6000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,80))});
p.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
const click=sel=>p.locator(sel).first().click();
const shot=async name=>{
await p.evaluate(()=>Promise.all([...document.images].map(img=>img.decode().catch(()=>{}))));
const overflow=await p.evaluate(()=>[...document.querySelectorAll('#top-bar,.setup-shell,.divan,.frame,.scroll-d,.card,.tab-bar,.d-head,.resource,button,.c-grid,#council,.commands,.stat-grid')].filter(x=>x.clientWidth && x.scrollWidth>x.clientWidth+4 && x.getBoundingClientRect().width>1).map(x=>[x.id||x.className,x.scrollWidth-x.clientWidth,x.innerText.slice(0,24)]).slice(0,5));
if(overflow.length)console.log(name,JSON.stringify(overflow));
await p.screenshot({path:dir+'/'+width+'-'+name+'.jpg',quality:84,animations:'disabled'});
};
try{
await p.goto('http://localhost:5173/');
assert.equal(await p.evaluate(async()=>await (await fetch('/dist/main.js')).text()),fs.readFileSync('dist/main.js','utf8'));
const contrast=async sel=>{
  const button=p.locator(sel);
  await button.hover();
  await p.waitForTimeout(300);
  const ratio=await button.evaluate(el=>{
    const lum=rgb=>rgb.match(/\d+/g).slice(0,3).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
      .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const css=getComputedStyle(el);
    const backgrounds=css.backgroundImage.match(/rgb\([^)]+\)/g)||[css.backgroundColor];
    const labels=[...el.querySelectorAll('strong,small,span,.card-btn-sub')];
    return Math.min(...(labels.length?labels:[el]).flatMap(node=>backgrounds.map(bg=>{
      const a=lum(getComputedStyle(node).color),b=lum(bg);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    })));
  });
  console.log(width,sel,ratio.toFixed(2));
  assert.ok(ratio>=4.5,sel);
};
await shot('home');await contrast('#mm-new');await shot('new-hover');await click('#mm-new');await shot('setup');
for(const mode of ['grand_europe','short','quick','rhine_1806']){
  await click('[data-pick-sc='+mode+']');await contrast('[data-pick-sc='+mode+'].active');
}
await contrast('#setup-start');await shot('start-hover');
await click('[data-pick-sc=quick]');await click('[data-era="3"]');await shot('quick');
await click('[data-pick-sc=grand_europe]');await click('[data-pick-nation=ottoman]');await click('#setup-start');
await shot('map');
const canvas=await p.locator('#game-canvas').boundingBox();
await p.mouse.click(canvas.x+canvas.width/2-320,canvas.y+canvas.height/2-222);
await click('#send-march');
await click('#game-canvas');
await p.locator('#cancel-march').waitFor();
assert.match(await p.locator('.auto-march').innerText(),/İstanbul.*tur/);
await p.waitForTimeout(800);
await shot('auto-march');
await click('#cancel-march');
await p.locator('#send-march').waitFor();
await p.keyboard.press('Escape');
await click('#council-open');
for(const [i,name] of ['food','projects','goals','doctrine','army','reserves'].entries()){
await p.locator('#council nav button').nth(i).evaluate(el=>{if(!el.disabled)el.click()});
if(i===4){await p.getByText('Ordu kur',{exact:true}).click();await p.locator('.army-detail').waitFor()}
await shot(name);
}
await click('#council nav button:last-child');
await click('#btn-tech');await shot('tech');
assert.equal(await p.locator('[data-tech]').count(),130);
await click('[data-branch=skirmisher]');
assert.equal(await p.locator('[data-tech]').count(),16);
await click('[data-tech=sk_recon]');await shot('skirmisher');
await click('[data-branch=agriculture]');await shot('agriculture');await click('[data-ttab=national]');await shot('national');await click('#t-close');
await click('#btn-diplomacy');await shot('embassy');
await click('[data-diptab=network]');await shot('network');await click('[data-diptab=homefront]');await shot('homefront');await click('#dip-close');
await p.evaluate(async()=>{
const {GameEngine}=await import('/dist/core/engine.js'),{createGrandEuropeScenario}=await import('/dist/data/scenarios/grandEurope.js');
const g=new GameEngine(createGrandEuropeScenario()),s=g.state,u=s.units.ot_inf_1;
g.createArmy(u.id,'Tuna Ordusu');
const {getReachablePaths}=await import('/dist/core/hex/pathfinding.js');
const {previewMarch}=await import('/dist/ui/council.js');
previewMarch(g,u.id,[...getReachablePaths(s,u).values()].at(-1).path.at(-1),()=>{});
});
await shot('march');await p.keyboard.press('Escape');
await click('#game-canvas');
await p.locator('#c-close').waitFor();
for(const name of ['manage','build','recruit','shipyard']){
await click('.d-head [data-ctab='+name+']');await shot(name)}
await click('#c-close');
await click('#btn-end-turn');await p.locator('body > [role=status]').waitFor();await shot('turn');await p.locator('body > [role=status]').waitFor({state:'hidden',timeout:20000});
await p.reload();await click('#mm-new');await click('[data-pick-sc=rhine_1806]');await click('#setup-start');await click('#btn-diplomacy');await p.locator('#btn-sign-peace').waitFor();await shot('peace');
for(const mode of ['quick','short']){
 await p.reload();await click('#mm-new');await click('[data-pick-sc='+mode+']');if(mode==='quick')await click('[data-era="3"]');
 await click('#setup-start'); await p.locator('#council-open').waitFor();await p.locator('#setup-start').waitFor({state:'hidden'});await shot(mode+'-map');
}
assert.deepEqual(errors,[]);
}finally{console.log(width,errors.slice(0,18));await p.close()}
}}finally{await b.close()}
})().catch(e=>{console.log(e.message.slice(0,700));process.exitCode=1})
