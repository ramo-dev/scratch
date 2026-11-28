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
 check(await p.getByText("Open drawing",{exact:false}).count()>=1,"drawing placeholder missing");
 // edit drawing -> Excalidraw loads, save preview
 await p.getByRole("button",{name:/Edit drawing/}).click(); await p.waitForTimeout(3000);
 const excalLoaded=await p.locator(".excalidraw").count();
 check(excalLoaded>=1,"Excalidraw did not load");
 const externalFonts=requests.filter(u=>/excalidraw\.com|cdn/.test(u));
 check(externalFonts.length===0,"external Excalidraw asset requests: "+externalFonts.slice(0,2));
 await p.getByRole("button",{name:"Save drawing"}).click(); await p.waitForTimeout(2500);
 md=(await api("read_note",{id:note.id})).content;
 check(/scratchPreview/.test(md),"preview not saved into scene");
 check((await p.locator('img[alt="Excalidraw drawing preview"]').count())>0 || (await p.getByText("Empty drawing",{exact:false}).count())>0,"excalidraw preview missing");
 // insert flow
 await p.getByLabel("Insert Diagram").click(); await p.waitForTimeout(900);
 md=(await api("read_note",{id:note.id})).content;
 check(/```flow/.test(md),"flow fence missing");
 check(await p.locator('img[alt="Architecture diagram preview"]').count()>=1,"flow preview missing");
 await p.getByRole("button",{name:/Edit diagram/}).click(); await p.waitForTimeout(2000);
 check(await p.locator(".react-flow").count()>=1,"React Flow did not load");
 await p.getByRole("button",{name:"Add node"}).click(); await p.waitForTimeout(300);
 await p.getByRole("button",{name:"Save diagram"}).click(); await p.waitForTimeout(2000);
 md=(await api("read_note",{id:note.id})).content;
 const flowJson=JSON.parse(md.split("```flow")[1].split("```")[0]);
 check(flowJson.nodes.length===4,"flow node add/save failed: "+flowJson.nodes.length);
 // reload persistence
 await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1500);
 await p.getByText("Drawings",{exact:false}).first().click(); await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1000);
 check((await p.locator('img[alt="Excalidraw drawing preview"]').count())>0 || (await p.getByText("Empty drawing",{exact:false}).count())>0,"excalidraw preview lost on reload");
 check(await p.locator('img[alt="Architecture diagram preview"]').count()>=1,"flow preview lost on reload");
 // slash menu contains drawing/diagram
 await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("/"); await p.waitForTimeout(600);
 const options=await p.evaluate(()=>Array.from(document.querySelectorAll('[role="option"]')).map(o=>o.textContent));
 check(options.some(t=>/Drawing/.test(t||"")),"slash drawing missing");
 check(options.some(t=>/Diagram/.test(t||"")),"slash diagram missing");
 await p.keyboard.press("Escape");
  await b.close(); await api("delete_note",{id:note.id}).catch(()=>{});
 console.log(JSON.stringify({fails,errors:errors.slice(0,5),excalLoaded,externalFonts:externalFonts.slice(0,3),options:options.slice(0,5),mdSample:md.slice(0,80)},null,1));
 if(fails.length||errors.length){console.error("DRAW TEST FAILED:\n- "+[...fails,...errors].join("\n- "));process.exit(1);}
 console.log("DRAW TEST OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
