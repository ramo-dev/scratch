const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8812";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const filler = Array.from({length: 40}, (_,i)=>`Paragraph ${i+1} with some filler text so the note is long enough to scroll comfortably.\n`).join("\n");
const md = [
"# Anchors",
"",
"[Jump to target](#target-section)",
"",
filler,
"## Target section",
"",
"# Second section",
"",
"### Duplicate heading",
"",
"### Duplicate heading",
"",
].join("\n");
(async()=>{
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:md});
  const b=await launchChromium();
  const ctx=await b.newContext({permissions:["clipboard-read","clipboard-write"],viewport:{width:1280,height:900}});
  const p=await ctx.newPage();
  const errors=[]; p.on("pageerror",e=>errors.push(e.message)); p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1600);
  await p.getByText("Anchors",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1200);

  const initial=await p.evaluate(()=>({
    anchors: document.querySelectorAll('.ProseMirror .heading-anchor').length,
    ids: Array.from(document.querySelectorAll('.ProseMirror h1,.ProseMirror h2,.ProseMirror h3')).map(h=>h.id),
    opacity: (()=>{const a=document.querySelector('.ProseMirror h2 .heading-anchor'); return a?getComputedStyle(a).opacity:null;})(),
    transition: (()=>{const a=document.querySelector('.ProseMirror .heading-anchor'); return a?getComputedStyle(a).transitionProperty:null;})(),
  }));

  // hover -> anchor fades in smoothly
  await p.locator(".ProseMirror h2").first().hover(); await p.waitForTimeout(300);
  const hovered=await p.evaluate(()=>{const a=document.querySelector('.ProseMirror h2 .heading-anchor'); return a?{opacity:getComputedStyle(a).opacity, transform:getComputedStyle(a).transform}:null;});


  // click -> copies markdown link
  await p.locator(".ProseMirror h2 .heading-anchor").first().click(); await p.waitForTimeout(500);
  const clip=await p.evaluate(()=>navigator.clipboard.readText());
  const copied=await p.evaluate(()=>{
    const btn=document.querySelector('.ProseMirror h2 .heading-anchor');
    return {text:btn?.textContent, cls:btn?.className};
  });
  const mdAfter=(await api("read_note",{id:note.id})).content;

  // internal link click scrolls to the heading and flashes it
  await p.evaluate(()=>document.querySelector('[data-editor-scroll]')?.scrollTo(0,0));
  await p.waitForTimeout(150);
  const beforeScroll=await p.evaluate(()=>document.querySelector('[data-editor-scroll]')?.scrollTop ?? 0);
  await p.locator('.ProseMirror a').first().click();
  await p.waitForTimeout(200);
  const flashState=await p.evaluate(()=>{
    const target=document.getElementById('target-section');
    const c=document.querySelector('[data-editor-scroll]');
    return {flash: target?target.classList.contains('heading-flash'):null, scrollTop: c?c.scrollTop:null, targetId: target?target.id:null, locationHash: location.hash};
  });
  await p.waitForTimeout(800);
  const after=await p.evaluate(()=>{
    const c=document.querySelector('[data-editor-scroll]');
    return {scrollTop: c?c.scrollTop:null, locationHash: location.hash};
  });

  // duplicate headings get unique ids
  const dupIds=await p.evaluate(()=>Array.from(document.querySelectorAll('.ProseMirror h3')).map(h=>h.id));

  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  const out={initial,hovered,clip,copied,mdAfter,beforeScroll,flashState,after,dupIds,errors};
  console.log(JSON.stringify(out,null,1));
  const failures=[];
  if (initial.anchors!==5) failures.push("expected 5 anchors, got "+initial.anchors);
  if (!initial.transition?.includes("opacity")) failures.push("anchor transition missing");
  if (Number(initial.opacity)!==0) failures.push("anchor should start hidden: "+initial.opacity);
  if (!hovered || Number(hovered.opacity)<=0) failures.push("anchor not revealed on hover");
  if (clip!=="[Target section](#target-section)") failures.push("clipboard wrong: "+clip);
  if (!copied.cls.includes("heading-anchor-copied")) failures.push("copied feedback missing");
  if (mdAfter!==md) failures.push("markdown changed by anchors");
  if (!after.scrollTop || after.scrollTop < 80) failures.push("internal link did not scroll: "+JSON.stringify({beforeScroll,flashState,after}));
  if (!flashState.flash) failures.push("target heading did not flash");
  if (after.locationHash) failures.push("location hash should stay untouched");
  if (!dupIds.every((id,i,a)=>a.indexOf(id)===i)) failures.push("duplicate heading ids: "+JSON.stringify(dupIds));
  if (errors.length) failures.push("errors: "+errors.slice(0,3).join(" | "));
  if (failures.length){console.error("HEADING ANCHORS FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("HEADING ANCHORS OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
