const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8815";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const breadcrumb=async(p)=>p.evaluate(()=>{const btn=Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('title')?.startsWith("All notes")); return btn?btn.innerText.replace(/\s+/g," ").trim():null;});
(async()=>{
  const s=await api("get_settings");
  await api("update_settings",{newSettings:{...s,foldersEnabled:true}});
  const root=await api("create_note",{targetFolder:null}); await api("save_note",{id:root.id,content:"# Root note\n\nroot\n"});
  const arch=await api("create_note",{targetFolder:"arch"}); await api("save_note",{id:arch.id,content:"# Arch note\n\narch\n"});

  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1100,height:900}});
  const errors=[]; p.on("pageerror",e=>errors.push(e.message)); p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1800);
  const initial=await breadcrumb(p);

  // 1. focus folder by clicking its name (a click also toggles open/close)
  await p.locator("[data-folder-tree]").getByText("arch",{exact:true}).first().click(); await p.waitForTimeout(500);
  if ((await p.locator("[data-folder-tree]").getByText("Arch note",{exact:false}).count()) === 0) {
    await p.locator("[data-folder-tree]").getByText("arch",{exact:true}).first().click(); await p.waitForTimeout(500);
  }
  const afterFocus=await breadcrumb(p);
  const highlighted=await p.evaluate(()=>!!Array.from(document.querySelectorAll('[data-folder-tree] div[role="button"]')).find(r=>r.className.includes("ring-accent/30")));
  const archNoteVisible=await p.locator("[data-folder-tree]").getByText("Arch note",{exact:false}).count();

  // 2. new note lands in focused folder
  await p.getByLabel("New Note or Folder").click(); await p.waitForTimeout(250);
  await p.getByRole("menuitem",{name:/New Note/}).click(); await p.waitForTimeout(1500);
  const notes1=await api("list_notes");
  const newNote=notes1.find(n=>n.title==="Untitled");
  const createdFolder=newNote?newNote.folder:null;

  // 3. new folder dialog uses focused parent, then focuses the new folder
  await p.getByLabel("New Note or Folder").click(); await p.waitForTimeout(250);
  await p.getByRole("menuitem",{name:/New Folder/}).click(); await p.waitForTimeout(500);
  await p.getByRole("textbox").last().fill("child");
  await p.getByRole("button",{name:/^Create$/}).click(); await p.waitForTimeout(1300);
  const folders=await api("list_folders");
  const afterChild=await breadcrumb(p);

  // 4. root breadcrumb clears focus; next note goes to root
  await p.evaluate(()=>{Array.from(document.querySelectorAll('button')).find(x=>x.getAttribute('title')?.startsWith("All notes"))?.click();});
  await p.waitForTimeout(400);
  const rootBreadcrumb=await breadcrumb(p);
  await p.getByLabel("New Note or Folder").click(); await p.waitForTimeout(250);
  await p.getByRole("menuitem",{name:/New Note/}).click(); await p.waitForTimeout(1500);
  const notes2=await api("list_notes");
  const rootNew=notes2.find(n=>n.title==="Untitled" && !n.folder);
  const rootTarget=rootNew?rootNew.folder:null;

  // 5. one click toggles open/close (and keeps the folder focused)
  await p.locator("[data-folder-tree]").getByText("arch",{exact:true}).first().click(); await p.waitForTimeout(500);
  const afterChevron=await breadcrumb(p);
  const hidden=await p.locator("[data-folder-tree]").getByText("Arch note",{exact:false}).count();
  await p.locator("[data-folder-tree]").getByText("arch",{exact:true}).first().click(); await p.waitForTimeout(500);
  const afterReopen=await breadcrumb(p);
  const visibleAgain=await p.locator("[data-folder-tree]").getByText("Arch note",{exact:false}).count();

  await b.close();
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  await api("delete_folder",{path:"arch"}).catch(()=>{});
  const out={initial,afterFocus,highlighted,archNoteVisible,createdFolder,folders,afterChild,rootBreadcrumb,rootTarget,afterChevron,hidden,afterReopen,visibleAgain,errors};
  console.log(JSON.stringify(out,null,1));
  const failures=[];
  if (initial!=="Notes") failures.push("initial breadcrumb "+initial);
  if (afterFocus!=="Notes / arch") failures.push("folder name click focus: "+afterFocus);
  if (!highlighted) failures.push("focused folder not highlighted");
  if (!archNoteVisible) failures.push("folder not expanded");
  if (createdFolder!=="arch") failures.push("new note folder "+createdFolder);
  if (!folders.includes("arch/child")) failures.push("subfolder path: "+JSON.stringify(folders));
  if (!/arch\/child/.test(afterChild||"")) failures.push("new subfolder not focused: "+afterChild);
  if (rootBreadcrumb!=="Notes") failures.push("root clear: "+rootBreadcrumb);
  if (rootTarget!=="") failures.push("root new note folder: "+JSON.stringify(rootTarget));
  if (!/arch/.test(afterChevron||"")) failures.push("folder click did not focus while collapsing: "+afterChevron);
  if (hidden) failures.push("click did not collapse folder");
  if (afterReopen!=="Notes / arch") failures.push("reopen focus: "+afterReopen);
  if (!visibleAgain) failures.push("row click did not expand");
  if (errors.length) failures.push("errors: "+errors.slice(0,3).join(" | "));
  if (failures.length){console.error("FOLDER FOCUS FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("FOLDER FOCUS OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
