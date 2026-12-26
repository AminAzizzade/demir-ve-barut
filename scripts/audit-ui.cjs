// Optional browser smoke test. Run after npm run build with Playwright and Chrome installed.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const errors=[];
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({viewport:{width:1440,height:900}});p.setDefaultTimeout(30000)
p.on('pageerror',e=>errors.push(e.message))
await p.route('http://dvb.test/**',route=>{const url=new URL(route.request().url());return route.fulfill({path:'.'+(url.pathname==='/'?'/index.html':url.pathname)}).catch(()=>route.abort())})
await p.goto('http://dvb.test/');

await p.locator('#mm-new').click()
await p.locator('#setup-start').click()
await p.locator('#council-open').click()
await p.locator('[data-section="Ordu"]').click()
p.on('dialog',async d=>{errors.push('Unexpected browser dialog');await d.dismiss()})
await p.getByText('Terhis et',{exact:true}).click()
assert.match(await p.locator('#council').innerText(),/Terhisi onayla/)
await p.keyboard.press('Escape')
await p.locator('#council button').getByText('Ordu kur',{exact:true}).click()
await p.locator('#council nav button').last().click()
const [preview,manage,build]=await p.evaluate(async()=>{
const {GameEngine}=await import('/dist/core/engine.js'),{createGrandEuropeScenario}=await import('/dist/data/scenarios/grandEurope.js')
const {previewMarch}=await import('/dist/ui/council.js'),{renderModernCityPanel}=await import('/dist/ui/cityView.js')
const g=new GameEngine(createGrandEuropeScenario()),s=g.state,u=s.units.ot_inf_1;
g.createArmy(u.id,'Tuna')
const {getReachablePaths}=await import('/dist/core/hex/pathfinding.js')
const route=[...getReachablePaths(s,u).values()].sort((a,b)=>b.path.length-a.path.length)[0]
previewMarch(g,u.id,route.path.at(-1),()=>{})
const d=document.querySelector('#council'),result=[d.innerText]; d.close()
const city=Object.values(s.facilities).find(f=>f.nationId===s.playerNationId).homeCityId
for(const tab of ['manage','build']){
 const panel=document.createElement('div')
 renderModernCityPanel(panel,s,city,tab,{})
 result.push(panel.textContent.match(/Topçu tesisi bu şehrin [^.]+/i)?.[0])
}
return result
})
assert.match(preview,/\d+ adım/)
assert.doesNotMatch(preview,/\d+,\s*\d+/)
assert.match(manage,/1 bina alanını/)
assert.equal(manage,build)
await p.evaluate(()=>{
 const banner=document.querySelector('body > [role=status]')
 window.events=[]
 new MutationObserver(()=>{if(banner.textContent.includes('yürüyüş')||banner.hidden){
 window.events.push([performance.now(),banner.hidden,banner.textContent]);
 if(!banner.hidden){document.querySelector('#council-open').click();window.events.push(document.querySelector('#council').open)}
 }}).observe(banner,{attributes:true,childList:true})
})
// Simulate a background tab where animation frames stop arriving.
if(process.argv.includes('--no-frames')){
  await p.evaluate(()=>{window.requestAnimationFrame=()=>1;document.querySelector('#btn-end-turn').click()})
}else await p.locator('#btn-end-turn').click()
await p.keyboard.press('Space')
await p.waitForFunction(()=>window.events?.length>=3,null,{polling:50,timeout:30000})
const [start,opened,end]=await p.evaluate(()=>window.events)
assert.equal(opened,false)
assert.equal(start[1],false)
assert.equal(end[1],true)
if(process.argv.includes('--no-frames'))assert.ok(end[0]-start[0]>=1390)
assert.deepEqual(errors,[])
console.log(preview,manage,'Kilit süresi (ms)',Math.round(end[0]-start[0]))
}finally{await b.close()}})()
