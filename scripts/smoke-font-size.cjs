const { launchChromium } = require("./lib/browser.cjs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8811";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};
const read=async(id)=>(await api("read_note",{id})).content;
(async()=>{
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:"# Font size test\n\nalpha beta gamma delta\n\nsecond paragraph stays regular\n\n"});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1280,height:950}});
  const errors=[]; p.on("pageerror",e=>errors.push(e.message)); p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1600);
  await p.getByText("Font size test",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1000);

  const selectWord = async (word) => {
    await p.locator(".ProseMirror p",{hasText:word}).first().click(); await p.waitForTimeout(150);
    await p.keyboard.press("Home");
    const text = "alpha beta gamma delta";
    const idx = text.indexOf(word);
    for (let i=0;i<idx;i++) await p.keyboard.press("ArrowRight");
    for (let i=0;i<word.length;i++) await p.keyboard.press("Shift+ArrowRight");
    await p.waitForTimeout(150);
  };

  // toolbar: beta -> 1.1em -> 1.25em
  await selectWord("beta");
  await p.getByLabel(/^Increase font size/).first().click(); await p.waitForTimeout(300);
  await p.getByLabel(/^Increase font size/).first().click(); await p.waitForTimeout(900);
  const md1=await read(note.id);
  const dom1=await p.evaluate(()=>{
    const span=Array.from(document.querySelectorAll('.ProseMirror span[style*="font-size"]')).find(s=>s.textContent==="beta");
    const para=document.querySelector('.ProseMirror p');
    return {spanSize:span?getComputedStyle(span).fontSize:null, paraSize:para?getComputedStyle(para).fontSize:null, spanCount:document.querySelectorAll('.ProseMirror span[style*="font-size"]').length};
  });

  // reload: size preserved
  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1800);
  await p.getByText("Font size test",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1100);
  const domReload=await p.evaluate(()=>{
    const span=Array.from(document.querySelectorAll('.ProseMirror span[style*="font-size"]')).find(s=>s.textContent==="beta");
    return {size:span?getComputedStyle(span).fontSize:null};
  });

  // colour + size combo on gamma
  await selectWord("gamma");
  await p.getByLabel("Choose text colour").click(); await p.waitForTimeout(300);
  await p.getByLabel("Red",{exact:true}).click(); await p.waitForTimeout(500);
  await p.getByLabel(/^Increase font size/).first().click(); await p.waitForTimeout(900);
  const md2=await read(note.id);

  // decrement beta back to default (1.25 -> 1.1 -> 1)
  await selectWord("beta");
  await p.getByLabel(/^Decrease font size/).first().click(); await p.waitForTimeout(250);
  await p.getByLabel(/^Decrease font size/).first().click(); await p.waitForTimeout(900);
  const md3=await read(note.id);

  // keyboard increase on delta
  await selectWord("delta");
  await p.keyboard.press("Control+Shift+."); await p.waitForTimeout(900);
  const md4=await read(note.id);

  // bubble menu increase on alpha (font tools are opt-in via the More panel)
  await selectWord("alpha");
  await p.waitForTimeout(500);
  await p.getByRole("button",{name:"More formatting tools"}).click(); await p.waitForTimeout(300);
  const incRow = p.locator('.tool-popover.relative [role="checkbox"][aria-label$="Increase font size"]').last();
  if ((await incRow.getAttribute("aria-checked")) !== "true") await incRow.click();
  await p.waitForTimeout(300);
  const doneBtn = p.locator('.tool-popover.relative').getByRole("button",{name:"Done"});
  if (await doneBtn.count()) await doneBtn.first().click();
  await p.waitForTimeout(500);
  await p.waitForSelector('button[aria-label="Increase font size"]', { timeout: 5000 });
  await p.locator('button[aria-label="Increase font size"]').last().click(); await p.waitForTimeout(900);
  const md5=await read(note.id);


  // color dropdown preserves size after reload of md2 state? check md2 styles ordering
  await b.close();
  await api("delete_note",{id:note.id}).catch(()=>{});
  console.log(JSON.stringify({md1,dom1,domReload,md2,md3,md4,md5,errors},null,1));
  const failures=[];
  if (!/font-size:1\.25em/.test(md1)) failures.push("toolbar increase wrong: "+md1);
  if (!dom1.spanSize || !dom1.paraSize) failures.push("no DOM span/paragraph size");
  else if (parseFloat(dom1.spanSize) <= parseFloat(dom1.paraSize)) failures.push("span not visually larger");
  if (domReload.size !== dom1.spanSize) failures.push("size lost after reload: "+domReload.size+" vs "+dom1.spanSize);
  if (!/color:#dc2626;font-size:1\.1em/.test(md2)) failures.push("colour+size combo wrong: "+md2);
  if (/<span[^>]*>beta<\/span>/.test(md3)) failures.push("decrement did not reset to default: "+md3);
  if (!/font-size:1\.1em/.test(md4)) failures.push("keyboard shortcut failed: "+md4);
  if (!/font-size:1\.1em/.test(md5)) failures.push("bubble button failed: "+md5);
  if (errors.length) failures.push("errors: "+errors.slice(0,3).join(" | "));
  if (failures.length){console.error("FONT SIZE TEST FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("FONT SIZE TEST OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
