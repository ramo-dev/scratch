const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8819";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const fails=[]; const check=(c,m)=>{if(!c)fails.push(m);};
(async()=>{
  const s=await api("get_settings"); await api("update_settings",{newSettings:{...s,editorLayout:null}});
  const notes=await api("list_notes"); await Promise.all(notes.map(n=>api("delete_note",{id:n.id}).catch(()=>{})));
  const note=await api("create_note",{targetFolder:null}); await api("save_note",{id:note.id,content:"# Final\n\nquick brown fox jumps over the lazy dog\n\n"});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1500,height:950}});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1500);
  await p.getByText("Final",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(700);
  // default toolbar: keyboard works on fresh layout
  await p.locator('[role="toolbar"]').focus(); await p.waitForTimeout(200);
  const firstTool=await p.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
  check(/Bold/.test(firstTool||""),"toolbar keyboard focus not on first tool: "+firstTool);
  await p.keyboard.press("Alt+ArrowRight"); await p.waitForTimeout(600);
  const live=await p.evaluate(()=>document.querySelector('[role="status"].sr-only')?.textContent||"");
  check(/moved/i.test(live),"keyboard reorder announcement missing: "+live);
  await p.getByLabel("Customize toolbar").click(); await p.waitForTimeout(500);
  const cats=(await p.getByRole("dialog",{name:"Customize tools"}).innerText()).toUpperCase();
  for(const c of ["TEXT","HEADINGS","BLOCKS","INSERT","ALIGN"]) check(cats.includes(c),"category "+c+" missing");
  await p.screenshot({path:".build/final-popover.png"});
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  // selection popover + Esc hides
  await p.locator(".ProseMirror p").first().click(); await p.keyboard.press("Home");
  for(let i=0;i<5;i++) await p.keyboard.press("Shift+ArrowRight"); await p.waitForTimeout(500);
  check(await p.evaluate(()=>!!document.querySelector('.tool-popover.relative')),"bubble missing");
  const bubbleBtns=await p.evaluate(()=>Array.from(document.querySelectorAll('.tool-popover.relative button[aria-label]')).map(b=>b.getAttribute('aria-label')));
  for(const label of ["Bold","Italic","Underline","Strikethrough","Highlight","Text colour","Link","Heading 1"]) check(bubbleBtns.some(x=>x&&x.startsWith(label)),"bubble missing "+label);
  await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  check(!(await p.evaluate(()=>!!document.querySelector('.tool-popover.relative'))),"Esc did not hide selection popover");
  // slash: add tool via More panel updates menu immediately
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("/"); await p.waitForTimeout(600);
  const beforeCount=await p.locator('[role="option"]').count();
  await p.getByText(/More tools/).first().click(); await p.waitForTimeout(300);
  const headingRow=p.locator('[data-tippy-root] [role="checkbox"][aria-label$="Heading 2"]').last();
  const wasChecked=await headingRow.getAttribute("aria-checked");
  if(wasChecked==="true") await headingRow.click(); await p.waitForTimeout(500);
  await p.getByText("Done",{exact:true}).first().click(); await p.waitForTimeout(300);
  const afterCount=await p.locator('[role="option"]').count();
  check(afterCount===beforeCount-1,"slash list did not update live: "+beforeCount+"→"+afterCount);
  await p.keyboard.press("Escape");
  // split color indicator present
  const indicator=await p.evaluate(()=>!!document.querySelector('[data-split="highlight"] span[style*="background-color"]') && !!document.querySelector('[data-split="text-color"] span[style*="background-color"]'));
  check(indicator,"colour indicators missing on split buttons");
  await p.screenshot({path:".build/final-toolbar.png"});
  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  const reset=await api("get_settings"); await api("update_settings",{newSettings:{...reset,editorLayout:null}});
  console.log(JSON.stringify({fails,live,firstTool,expectToolbar:true},null,1));
  if(fails.length){console.error("FINAL FAILED:\n- "+fails.join("\n- "));process.exit(1);}
  console.log("FINAL OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
