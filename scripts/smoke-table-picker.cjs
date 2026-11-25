const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8813";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const tableShape=(p)=>p.evaluate(()=>{
  const t=document.querySelector('.ProseMirror table');
  if(!t) return null;
  return {rows:t.querySelectorAll('tr').length, firstRowCells:t.querySelector('tr').querySelectorAll('th,td').length, th:t.querySelectorAll('th').length};
});
(async()=>{
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:"# Table picker\n\n"});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1280,height:900}});
  const errors=[]; p.on("pageerror",e=>errors.push(e.message)); p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1600);
  await p.getByText("Table picker",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(900);
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End");

  const openPicker=async()=>{ await p.getByLabel("Insert Table").click(); await p.waitForTimeout(350); };
  const closePicker=async()=>{ await p.keyboard.press("Escape"); await p.waitForTimeout(200); };

  // 1. defaults + hover preview
  await openPicker();
  const defaults=await p.evaluate(()=>({
    rows: document.querySelector('input[aria-label="Table rows"]')?.value,
    cols: document.querySelector('input[aria-label="Table columns"]')?.value,
    hasInsert: !!Array.from(document.querySelectorAll('button')).find(b=>b.textContent?.trim()==="Insert"),
  }));
  const cells=p.locator('.p-2\\.5 > div.grid > div');
  await cells.nth(4*5+1).hover(); // row 5? index formula: (row-1)*5+(col-1) => row5,col2
  await p.waitForTimeout(250);
  const hoverPreview=await p.evaluate(()=>({
    rows: document.querySelector('input[aria-label="Table rows"]')?.value,
    cols: document.querySelector('input[aria-label="Table columns"]')?.value,
  }));

  // 2. custom size 7 x 5 via fields + Insert
  await p.getByLabel("Table rows").fill("7");
  await p.getByLabel("Table columns").fill("5");
  await p.getByRole("button",{name:"Insert",exact:true}).click();
  await p.waitForTimeout(1200);
  const custom=await tableShape(p);
  const menuClosed=await p.evaluate(()=>!document.querySelector('input[aria-label="Table rows"]'));


  // 3. reload keeps the table
  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1700);
  await p.getByText("Table picker",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1100);
  const reloaded=await tableShape(p);

  // 4. grid quick click still works: 2x2 after pressing Enter below table
  await p.locator(".ProseMirror table").click();
  await p.keyboard.press("Control+End"); await p.keyboard.press("Enter");
  await openPicker();
  await cells.nth(1*5+1).hover(); await p.waitForTimeout(150);
  await cells.nth(1*5+1).click(); await p.waitForTimeout(1000);
  const quick=await p.evaluate(()=>{const tables=document.querySelectorAll('.ProseMirror table'); const t=tables[tables.length-1]; return {rows:t.querySelectorAll('tr').length, cells:t.querySelector('tr').querySelectorAll('th,td').length};});

  // 5. Enter key in a field inserts; clamping (99 -> 20)
  await p.locator(".ProseMirror").click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter");
  await openPicker();
  await p.getByLabel("Table rows").fill("99");
  await p.getByLabel("Table columns").fill("0");
  await p.getByLabel("Table rows").press("Enter");
  await p.waitForTimeout(1200);
  const clamped=await p.evaluate(()=>{const tables=document.querySelectorAll('.ProseMirror table'); const t=tables[tables.length-1]; return {rows:t.querySelectorAll('tr').length, cells:t.querySelector('tr').querySelectorAll('th,td').length};});
  const markdown=(await api("read_note",{id:note.id})).content;
  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  console.log(JSON.stringify({defaults,hoverPreview,custom,menuClosed,reloaded,quick,clamped,markdownTail:markdown.slice(-260),errors},null,1));
  const failures=[];
  if (defaults.rows!=="3"||defaults.cols!=="3") failures.push("defaults wrong: "+JSON.stringify(defaults));
  if (!defaults.hasInsert) failures.push("Insert button missing");
  if (hoverPreview.rows!=="5"||hoverPreview.cols!=="2") failures.push("hover preview did not fill fields: "+JSON.stringify(hoverPreview));
  if (!custom || custom.rows!==7 || custom.firstRowCells!==5) failures.push("custom 7x5 table wrong: "+JSON.stringify(custom));
  if (!menuClosed) failures.push("picker did not close after insert");
  if (!reloaded || reloaded.rows!==custom.rows || reloaded.firstRowCells!==custom.firstRowCells) failures.push("table not persisted: "+JSON.stringify(reloaded));
  if (!quick || quick.rows!==2 || quick.cells!==2) failures.push("grid quick click wrong: "+JSON.stringify(quick));
  if (!clamped || clamped.rows!==20 || clamped.cells!==1) failures.push("clamping wrong: "+JSON.stringify(clamped));
  if (!/\|/.test(markdown)) failures.push("markdown has no table");
  if (errors.length) failures.push("errors: "+errors.slice(0,3).join(" | "));
  if (failures.length){console.error("TABLE PICKER FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("TABLE PICKER OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
