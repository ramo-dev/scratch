const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8828";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const fails=[];const check=(c,m)=>{if(!c)fails.push(m);};
(async()=>{
  for (const c of await api("list_canvases")) await api("delete_canvas",{id:c.id}).catch(()=>{});
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null}); await api("save_note",{id:note.id,content:"# Canvas host\n\ntext\n"});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1500,height:950}});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  const listCalls=[];
  p.on("request",(request)=>{
    if(!request.url().includes("/api/invoke")) return;
    try {
      const body=JSON.parse(request.postData()||"{}");
      if(body.cmd==="list_canvases") listCalls.push(Date.now());
    } catch { /* ignore */ }
  });
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1500);
  // sidebar toggle exists, canvases mode
  const toggle=await p.getByRole("tab",{name:"Canvases"}).count();
  check(toggle>=1,"Notes/Canvases toggle missing");
  await p.getByRole("tab",{name:"Canvases"}).click(); await p.waitForTimeout(500);
  check(await p.getByText("No canvases yet",{exact:false}).count()>=1,"empty canvas state missing");
  // create drawing from sidebar +
  await p.getByLabel("New Canvas").click(); await p.waitForTimeout(300);
  await p.getByRole("menuitem",{name:/New Drawing/}).click();
  for (let attempt=0; attempt<12; attempt++) {
    await p.waitForTimeout(500);
    if ((await p.locator(".excalidraw").count())>0) break;
  }
  check(await p.locator(".excalidraw").count()>=1,"drawing studio did not open for new canvas");
  check(!/Save drawing/.test(await p.locator("body").innerText()),"drawing save dialog still present");
  let list1=await api("list_canvases");
  check(list1.length===1 && list1[0].kind==="excalidraw","canvas not created: "+JSON.stringify(list1));
  check(!list1[0].preview,"drawing preview generated before leaving the canvas");
  const canvasId=list1[0].id;
  check(await p.getByLabel("Canvas title").count()>=1,"canvas studio missing");
  // create diagram — leaving the drawing should generate its thumbnail once
  await p.getByLabel("New Canvas").click(); await p.waitForTimeout(300);
  await p.getByRole("menuitem",{name:/New Diagram/}).click();
  for (let attempt=0; attempt<12; attempt++) {
    await p.waitForTimeout(500);
    if ((await p.locator(".react-flow").count())>0) break;
  }
  check(await p.locator(".react-flow").count()>=1,"flow studio did not open");
  await p.waitForTimeout(2200);
  const listCallsBeforeEdit=listCalls.length;
  await p.getByRole("button",{name:"Add node"}).click();
  await p.waitForTimeout(1500);
  let list2=await api("list_canvases");
  const flowBeforeLeave=list2.find(c=>c.kind==="flow");
  check(!flowBeforeLeave?.preview,"flow preview generated during editing");
  check(listCalls.length===listCallsBeforeEdit,"canvas list refetched during editing");
  // drawing thumbnail was generated when its studio unmounted
  for (let attempt=0; attempt<15; attempt++) {
    await p.waitForTimeout(400);
    list2=await api("list_canvases");
    if (list2.find(c=>c.kind==="excalidraw")?.preview) break;
  }
  check(!!list2.find(c=>c.kind==="excalidraw")?.preview,"drawing thumbnail not generated on leave");
  // rename canvas, then leave to generate its thumbnail
  await p.getByLabel("Canvas title").fill("System map"); await p.keyboard.press("Enter");
  for (let attempt=0; attempt<10; attempt++) {
    await p.waitForTimeout(300);
    if ((await api("list_canvases")).some(c=>c.title==="System map")) break;
  }
  check((await api("list_canvases")).some(c=>c.title==="System map"),"rename failed");
  await p.getByLabel("Back to notes").click();
  for (let attempt=0; attempt<15; attempt++) {
    await p.waitForTimeout(400);
    list2=await api("list_canvases");
    if (list2.find(c=>c.kind==="flow")?.preview) break;
  }
  check(list2.length===2,"second canvas not created");
  const flow=list2.find(c=>c.kind==="flow");
  check(!!flow?.preview,"flow preview not stored");
  // save_canvas should return metadata, not the whole scene again
  const flowCanvas=await api("read_canvas",{id:flow.id});
  const saveResponse=await api("save_canvas",{id:flow.id,scene:flowCanvas.scene});
  check(!("scene" in saveResponse),"save_canvas still returns full scene");
  check(!("preview" in saveResponse),"save_canvas still returns full preview");
  // switch notes and embed canvas via slash
  await p.getByRole("tab",{name:"Notes"}).click(); await p.waitForTimeout(600);
  await p.getByText("Canvas host",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(700);
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("/canvas"); await p.waitForTimeout(700);
  await p.keyboard.press("ArrowDown"); await p.waitForTimeout(400);
  await p.keyboard.press("Enter"); await p.waitForTimeout(900);
  // picker
  check(await p.getByText("Embed a canvas",{exact:false}).count()>=1,"canvas picker missing");
  await p.getByText("System map",{exact:true}).last().click(); await p.waitForTimeout(1500);
  let md=(await api("read_note",{id:note.id})).content;
  check(/:::canvas/.test(md),"canvas embed markdown missing");
  check(await p.getByText("shared reference",{exact:false}).count()>=1,"embed preview missing");
  // open canvas from embed
  await p.getByRole("button",{name:"Open canvas"}).first().click(); await p.waitForTimeout(1200);
  check(await p.getByLabel("Canvas title").count()>=1,"open canvas from embed failed");
  // reload embed persistence
  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1600);
  if (await p.getByRole("tab",{name:"Canvases"}).getAttribute("aria-selected") === "true") {
    await p.getByRole("tab",{name:"Notes"}).click(); await p.waitForTimeout(500);
  }
  await p.getByText("Canvas host",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(800);
  check(await p.getByText("shared reference",{exact:false}).count()>=1,"embed missing after reload");
  // switch canvases mode
  await p.getByRole("tab",{name:"Canvases"}).click(); await p.waitForTimeout(600);
  check(await p.getByText("System map",{exact:false}).count()>=1,"canvas list missing after reload");
  // remove the shared reference without undo
  await p.getByRole("tab",{name:"Notes"}).click(); await p.waitForTimeout(500);
  await p.getByText("Canvas host",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(700);
  await p.getByLabel("Remove canvas reference").click(); await p.waitForTimeout(400);
  await p.getByRole("alertdialog").getByRole("button",{name:"Remove"}).click(); await p.waitForTimeout(800);
  md=(await api("read_note",{id:note.id})).content;
  check(!/:::canvas/.test(md),"canvas reference remove did not update markdown");
  await b.close(); await api("delete_note",{id:note.id}).catch(()=>{});
  for(const c of await api("list_canvases")) await api("delete_canvas",{id:c.id}).catch(()=>{});
  if(fails.length||errors.length){console.error("CANVAS TEST FAILED:\n- "+[...fails,...errors].join("\n- "));process.exit(1);}
  console.log("CANVAS TEST OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
