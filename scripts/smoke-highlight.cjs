const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8808";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const read=async(id)=>(await api("read_note",{id})).content;
(async()=>{
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:"# Highlight test\n\nalpha beta gamma delta\n\nplain ==portable== highlight stays\n\n"});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1280,height:950}});
  const errors=[]; p.on("console",m=>{if(m.type()==="error")errors.push(m.text())}); p.on("pageerror",e=>errors.push("pageerror: "+e.message));
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1600);
  await p.getByText("Highlight test",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1000);

  // default ==highlight== parsed?
  const portable = await p.evaluate(()=>Array.from(document.querySelectorAll('.ProseMirror mark')).map(m=>({text:m.textContent,color:m.getAttribute('data-highlight-color'),comment:m.getAttribute('data-comment-id')})));

  // select "beta" and open the palette from the toolbar
  await p.locator(".ProseMirror p",{hasText:"alpha beta"}).first().click(); await p.waitForTimeout(300);
  await p.keyboard.press("Home");
  for (let i=0;i<6;i++) await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Shift+ArrowRight"); await p.keyboard.press("Shift+ArrowRight");
  await p.keyboard.press("Shift+ArrowRight"); await p.keyboard.press("Shift+ArrowRight");
  await p.waitForTimeout(200);
  const selected = await p.evaluate(()=>window.getSelection()?.toString());
  await p.getByLabel(/^Highlight colour/).first().click(); await p.waitForTimeout(500);
  const popover = await p.getByRole("dialog",{name:"Highlight colour"}).count();
  await p.screenshot({path:".build/highlight-popover.png"});
  await p.getByLabel("Green highlight").click(); await p.waitForTimeout(1100);
  const greenMd = await read(note.id);
  const greenDom = await p.evaluate(()=>Array.from(document.querySelectorAll('.ProseMirror mark[data-highlight-color]')).map(m=>({text:m.textContent,color:m.getAttribute('data-highlight-color'),bg:getComputedStyle(m).backgroundColor})));

  // reload: colour kept
  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1700);
  await p.getByText("Highlight test",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1100);
  const afterReload = await p.evaluate(()=>Array.from(document.querySelectorAll('.ProseMirror mark[data-highlight-color]')).map(m=>({text:m.textContent,color:m.getAttribute('data-highlight-color'),bg:getComputedStyle(m).backgroundColor})));

  // remove highlight again via popover
  await p.locator(".ProseMirror mark[data-highlight-color]").first().click(); await p.waitForTimeout(200);
  await p.getByLabel(/^Highlight colour/).first().click(); await p.waitForTimeout(400);
  await p.getByRole("button",{name:/Remove/}).click(); await p.waitForTimeout(900);
  const removedMd = await read(note.id);

  // bubble menu palette
  await p.locator(".ProseMirror p",{hasText:"gamma"}).first().click(); await p.waitForTimeout(200);
  await p.keyboard.press("Home");
  for (let i=0;i<11;i++) await p.keyboard.press("ArrowRight");
  for (let i=0;i<5;i++) await p.keyboard.press("Shift+ArrowRight");
  await p.waitForTimeout(300);
  const bubbleBtn = p.locator('button[aria-label="Highlight colour"]');
  const bubbleCount = await bubbleBtn.count();
  await bubbleBtn.last().click(); await p.waitForTimeout(400);
  const bubblePopover = await p.getByRole("dialog",{name:"Highlight colour"}).count();
  await p.getByLabel("Blue highlight").click(); await p.waitForTimeout(1000);
  const blueMd = await read(note.id);

  // shortcut still toggles the default yellow highlight
  await p.locator(".ProseMirror p",{hasText:"delta"}).first().click(); await p.waitForTimeout(200);
  await p.keyboard.press("End");
  for (let i=0;i<6;i++) await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("Control+Shift+H"); await p.waitForTimeout(900);
  const shortcutMd = await read(note.id);

  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  console.log(JSON.stringify({portable,selected,popover,greenMd,greenDom,afterReload,removedMd,bubbleCount,bubblePopover,blueMd,shortcutMd,errors},null,1));
  const failures=[];
  if (portable.find(m=>m.text==="portable")?.color!==null) failures.push("plain ==highlight== lost");
  if (!/mark data-highlight-color="#6fcf97">beta</.test(greenMd)) failures.push("green coloured highlight markdown wrong: "+greenMd);
  if (!greenDom.length || greenDom[0].color!=="#6fcf97") failures.push("green highlight not rendered");
  if (!afterReload.length || afterReload[0].color!=="#6fcf97") failures.push("colour lost after reload");
  if (/data-highlight-color=/.test(removedMd)) failures.push("highlight not removed: "+removedMd);
  if (!popover) failures.push("toolbar popover did not open");
  if (!bubbleCount) failures.push("bubble highlight button missing");
  if (!bubblePopover) failures.push("bubble popover did not open");
  if (!/data-highlight-color="#7aa7f5">gamma</.test(blueMd)) failures.push("bubble blue highlight not saved: "+blueMd);
  if (!/==delta==/.test(shortcutMd)) failures.push("shortcut default highlight missing: "+shortcutMd);
  if (errors.length) failures.push("console errors: "+errors.slice(0,2).join(" | "));
  if (failures.length){console.error("HIGHLIGHT PALETTE FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("HIGHLIGHT PALETTE OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
