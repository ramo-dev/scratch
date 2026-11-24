const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8806";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const diagram=['flowchart LR','    A["one"] --> B["two"]','    style A fill:#eef,stroke:#44f,color:#225'].join("\n");
(async()=>{
  const b=await launchChromium();
  const ctx=await b.newContext({permissions:["clipboard-read","clipboard-write"],viewport:{width:1280,height:1000}});
  const p=await ctx.newPage();
  const errors=[]; p.on("pageerror",e=>errors.push(e.message));
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:"# Extra test\n\n"});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1500);
  await p.getByText("Extra test",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(800);

  // 1. slash /mermaid inserts a mermaid block
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End");
  await p.keyboard.type(" /mermaid"); await p.waitForTimeout(800);
  await p.keyboard.press("Enter"); await p.waitForTimeout(600);
  const slashState=await p.evaluate(()=>({lang: document.querySelector('.code-block-wrapper select')?.value, hasSource: !!document.querySelector('.code-block-wrapper pre')}));

  // 2. paste a bare diagram while inside that empty mermaid block (source shown)
  await p.evaluate(t=>navigator.clipboard.writeText(t), diagram);
  await p.keyboard.press("Control+V"); await p.waitForTimeout(1400);
  const inside=await p.evaluate(()=>({
    codeBlocks: document.querySelectorAll('.code-block-wrapper').length,
    preview: !!document.querySelector('.mermaid-preview'),
    svg: document.querySelectorAll('.mermaid-diagram svg').length,
    text: (document.querySelector('.mermaid-preview')?.innerText||'').slice(0,80),
  }));
  await p.screenshot({path:".build/mermaid-slash.png"});

  // 3. fenced mermaid pasted into an empty paragraph
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End");
  await p.keyboard.press("Enter");
  await p.evaluate(t=>navigator.clipboard.writeText("```mermaid\n"+t+"\n```"), diagram);
  await p.keyboard.press("Control+V"); await p.waitForTimeout(1500);
  const fenced=await p.evaluate(()=>({codeBlocks: document.querySelectorAll('.code-block-wrapper').length, svg: document.querySelectorAll('.mermaid-diagram svg').length}));
  const md=(await api("read_note",{id:note.id})).content;
  await b.close();
  console.log(JSON.stringify({slashState, inside, fenced, md, errors},null,1));
  const failures=[];
  if (slashState.lang!=="mermaid") failures.push("slash /mermaid did not insert mermaid block: "+JSON.stringify(slashState));
  if (inside.codeBlocks!==1) failures.push("nested code block created on paste inside mermaid block");
  if (!inside.preview || !inside.svg) failures.push("diagram did not render after paste inside block");
  if (fenced.svg<1) failures.push("fenced paste did not render");
  if (!/```mermaid/.test(md)) failures.push("mermaid block not saved as fenced markdown");
  if (errors.length) failures.push("errors: "+errors.join(" | "));
  if (failures.length){console.error("MERMAID EXTRA FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("MERMAID EXTRA OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
