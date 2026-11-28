const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8826";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const fails=[];const check=(c,m)=>{if(!c)fails.push(m);};
(async()=>{
 const note=await api("create_note",{targetFolder:null}); await api("save_note",{id:note.id,content:"# Drawings\n\nintro\n\n"});
 const b=await launchChromium();
 const p=await b.newPage({viewport:{width:1500,height:950}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
 const requests=[]; p.on("request",r=>requests.push(r.url()));
 await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1500);
 await p.getByText("Drawings",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(700);
 // insert drawing from toolbar
 await p.getByLabel("Insert Drawing").click(); await p.waitForTimeout(900);
 let md=(await api("read_note",{id:note.id})).content;
 check(/```excalidraw/.test(md),"excalidraw fence missing: "+md.slice(0,120));
 await p.waitForTimeout(2500);
 const excalLoaded=await p.locator(".excalidraw").count();
 check(excalLoaded>=1,"inline Excalidraw did not load");
 const externalFonts=requests.filter(u=>/excalidraw\.com|cdn/.test(u));
 check(externalFonts.length===0,"external Excalidraw asset requests: "+externalFonts.slice(0,2));
 // draw a rectangle directly on the inline canvas (no modal, no save button)
 await p.locator(".excalidraw").first().scrollIntoViewIfNeeded();
 check(await p.locator(".excalidraw").count()>=1,"inline Excalidraw not visible");
 check(!/Save drawing/.test(await p.locator("body").innerText()),"drawing save dialog still present");
 // insert flow
 await p.getByLabel("Insert Diagram").click(); await p.waitForTimeout(900);
 md=(await api("read_note",{id:note.id})).content;
 check(/```flow/.test(md),"flow fence missing");
 await p.waitForTimeout(2000);
 check(await p.locator(".react-flow").count()>=1,"inline React Flow did not load");
 const flowZoom=await p.evaluate(()=>{
   const transform=document.querySelector(".react-flow__viewport")?.style.transform ?? "";
   const match=transform.match(/scale\(([\d.]+)\)/);
   return match ? Number(match[1]) : null;
 });
 check(flowZoom!==null && flowZoom<=1.01,"diagram opens too zoomed: "+flowZoom);
 const shapeOptions=await p.getByLabel("Node shape").locator("option").allTextContents();
 check(shapeOptions.includes("Hexagon") && shapeOptions.includes("Database"),"extended shapes missing");
 check(await p.getByLabel("Connection type").count()===1,"connection control missing");
 check(await p.getByLabel("Arrowheads").count()===1,"arrowhead control missing");
 check(await p.locator(".react-flow__minimap").count()===1,"diagram minimap missing");
 check(await p.getByRole("button",{name:"Focus"}).count()===1,"focus control missing");
 await p.getByLabel("Node shape").selectOption("hexagon");
 const flowStarter=JSON.parse(md.split("```flow")[1].split("```")[0]).nodes.length;
 await p.getByRole("button",{name:"Add node"}).click();
 let flowJson=null;
 for (let attempt=0; attempt<12; attempt++) {
   await p.waitForTimeout(500);
   md=(await api("read_note",{id:note.id})).content;
   flowJson=JSON.parse(md.split("```flow")[1].split("```")[0]);
   if (flowJson.nodes.length===flowStarter+1) break;
 }
 check(flowJson?.nodes.length===flowStarter+1,"flow inline autosave failed: "+flowJson?.nodes.length);
 check(flowJson.nodes.at(-1)?.data?.shape==="hexagon","new node shape not saved");
 // change the connection style for all existing edges (no edge selection needed)
 await p.getByLabel("Connection type").selectOption("straight");
 for (let attempt=0; attempt<10; attempt++) {
   await p.waitForTimeout(400);
   flowJson=JSON.parse((await api("read_note",{id:note.id})).content.split("```flow")[1].split("```")[0]);
   if (flowJson?.edges?.[0]?.type==="straight") break;
 }
 check(flowJson?.edges?.[0]?.type==="straight","edge style not saved: "+flowJson?.edges?.[0]?.type);
 await p.getByLabel("Arrowheads").selectOption("both");
 for (let attempt=0; attempt<10; attempt++) {
   await p.waitForTimeout(400);
   flowJson=JSON.parse((await api("read_note",{id:note.id})).content.split("```flow")[1].split("```")[0]);
   if (flowJson?.edges?.[0]?.data?.arrow==="both") break;
 }
 check(flowJson?.edges?.[0]?.data?.arrow==="both","arrowheads not saved: "+flowJson?.edges?.[0]?.data?.arrow);
 check(await p.locator(".react-flow__handle").count()>=6,"additional connection handles missing");
 // reload persistence
 await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1500);
 await p.getByText("Drawings",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1000);
 check(await p.locator(".excalidraw").count()>=1,"Excalidraw lost on reload");
 check(await p.locator(".react-flow").count()>=1,"React Flow lost on reload");
 // slash menu contains drawing/diagram
 await p.getByText("intro",{exact:false}).first().click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("/"); await p.waitForTimeout(700);
 const options=await p.evaluate(()=>Array.from(document.querySelectorAll('[role="option"]')).map(o=>o.textContent));
 check(options.some(t=>/Drawing/.test(t||"")),"slash drawing missing");
 check(options.some(t=>/Diagram/.test(t||"")),"slash diagram missing");
 await p.keyboard.press("Escape");
 // explicit remove controls — no undo required
 await p.getByLabel("Remove drawing").first().click(); await p.waitForTimeout(400);
 await p.getByRole("alertdialog").getByRole("button",{name:"Remove"}).click(); await p.waitForTimeout(1200);
 md=(await api("read_note",{id:note.id})).content;
 check(!/```excalidraw/.test(md),"drawing remove did not update markdown");
 await p.getByLabel("Remove diagram").first().click(); await p.waitForTimeout(400);
 await p.getByRole("alertdialog").getByRole("button",{name:"Remove"}).click(); await p.waitForTimeout(1200);
 md=(await api("read_note",{id:note.id})).content;
 check(!/```flow/.test(md),"diagram remove did not update markdown");
 check(!/Remove drawing|Remove diagram/.test(await p.locator("body").innerText()),"remove controls left behind");
  await b.close(); await api("delete_note",{id:note.id}).catch(()=>{});
 console.log(JSON.stringify({fails,errors:errors.slice(0,5),excalLoaded,externalFonts:externalFonts.slice(0,3),options:options.slice(0,5),mdSample:md.slice(0,80)},null,1));
 if(fails.length||errors.length){console.error("DRAW TEST FAILED:\n- "+[...fails,...errors].join("\n- "));process.exit(1);}
 console.log("DRAW TEST OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
