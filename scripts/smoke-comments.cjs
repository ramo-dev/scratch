const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8802";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const read=async(id)=>(await api("read_note",{id})).content;
(async()=>{
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:"# Selection test\n\nthe quick brown fox jumps\n\nsecond paragraph text\n\n"});
  const b=await launchChromium({ ignoreHTTPSErrors: true });
  const p=await b.newPage({viewport:{width:1440,height:950}});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1800);
  await p.getByText("Selection test").first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1200);
  const para = p.locator(".ProseMirror p",{hasText:"quick brown fox"}).first();
  await para.click(); await p.waitForTimeout(500);
  await p.keyboard.press("Home"); await p.keyboard.press("Shift+End"); await p.waitForTimeout(300);
  const sel = await p.evaluate(()=>window.getSelection()?.toString());
  const bubble = await p.locator('button[aria-label="Comment on selection"]').count();
  await p.locator('[role="toolbar"]').getByLabel(/^Comment on selection/).first().click(); await p.waitForTimeout(400);
  await p.getByPlaceholder(/Add a comment/).fill("selection comment");
  await p.getByRole("button",{name:/^Comment$/}).last().click(); await p.waitForTimeout(1200);
  const md = await read(note.id);

  // slash /comment on the second paragraph
  await p.locator(".ProseMirror p",{hasText:"second paragraph"}).first().click(); await p.waitForTimeout(300);
  await p.keyboard.press("End"); await p.keyboard.type(" more words /comment"); await p.waitForTimeout(700);
  await p.keyboard.press("Enter"); await p.waitForTimeout(700);
  const slashDialog = await p.evaluate(()=>!!document.querySelector('[role="dialog"][aria-label="Comment"]'));
  await p.getByPlaceholder(/Add a comment/).fill("block comment");
  await p.getByRole("button",{name:/^Comment$/}).last().click(); await p.waitForTimeout(1200);
  const md2 = await read(note.id);
  await p.screenshot({path:".build/comment-sel.png"});
  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  console.log(JSON.stringify({sel, bubble, md, slashDialog, md2},null,1));
  const failures=[];
  if (!/quick brown fox/.test(sel||"")) failures.push("paragraph selection wrong: "+sel);
  // Comment is opt-in on the selection popover; the toolbar path must work.
  if (!/data-comment="selection%20comment"/.test(md) || !/quick brown fox/.test(md)) failures.push("selection comment not persisted: "+md);
  if (!slashDialog) failures.push("/comment did not open dialog");
  if (!/data-comment="block%20comment"/.test(md2)) failures.push("slash comment not persisted: "+md2);
  if (failures.length){console.error("COMMENT SELECTION TEST FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("COMMENT SELECTION TEST OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
