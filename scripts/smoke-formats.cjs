const { launchChromium } = require("./lib/browser.cjs");
const fs=require("fs");
const BASE=process.env.SMOKE_URL || "http://127.0.0.1:8809";
const api=async(cmd,args={})=>{const r=await fetch(BASE+"/api/invoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd,args})});const j=await r.json();if(!j.ok)throw new Error(j.error);return j.data;};

const fixture = [
"# Format matrix",
"",
"Plain **bold** _italic_ ~~strike~~ ==yellow highlight== and `inline code`.",
"",
"Nested: **<u>bold underline</u>**, ==**bold inside highlight**==, <u>u with ==highlight== inside</u>.",
"",
"Colour: <span style=\"color:#dc2626\">red plain</span>, **<span style=\"color:#2563eb\">bold blue</span>**, <span style=\"color:#16a34a\">green with **bold** and ==highlight==</span>.",
"",
"Size: <span style=\"font-size:1.4em\">larger words</span> and <span style=\"color:#2563eb;font-size:0.9em\">small blue</span> with **bold**.",
"",
"Sup/sub: x<sup>2</sup> and <sub>2</sub>, <sup>**bold sup**</sup>, <sub><span style=\"color:#ca8a04\">coloured sub</span></sub>, <sup><sub>==M==</sub></sup>.",
"",
"Link: [**bold link**](https://example.com) and [<u>underlined link</u>](https://example.org).",
"",
"Comment: <mark data-comment-id=\"11111111-1111-1111-1111-111111111111\" data-comment-color=\"#f2c94c\" data-comment=\"**bold** note\">annotated words</mark>.",
"",
"Coloured highlight: <mark data-highlight-color=\"#6fcf97\">green marked **bold**</mark>.",
"",
":::callout {type=\"warning\"}",
"",
"Callout with **bold** and ==highlight==.",
"",
":::",
"",
"- [x] task with **bold**",
"- [ ] another task",
"",
"| A | B |",
"| --- | --- |",
"| **bold cell** | ==marked cell== |",
"",
":::iframe {src=\"https://www.youtube.com/embed/dQw4w9WgXcQ\" width=\"560\" height=\"315\"} :::",
"",
"$$",
"E = mc^2",
"$$",
"",
"Wikilink: [[Some Note]] and @mention-style [[Another Note]].",
"",
].join("\n");

(async()=>{
  for (const n of await api("list_notes")) await api("delete_note",{id:n.id}).catch(()=>{});
  const note=await api("create_note",{targetFolder:null});
  await api("save_note",{id:note.id,content:fixture});
  const b=await launchChromium();
  const p=await b.newPage({viewport:{width:1440,height:1200}});
  const errors=[]; p.on("pageerror",e=>errors.push(e.message)); p.on("console",m=>{if(m.type()!=="error")return; const url=m.location()?.url??""; if(url && !url.startsWith(BASE) && /^https?:/i.test(url))return; errors.push(m.text());});
  const inspect = () => p.evaluate(()=>{
    const root=document.querySelector('.ProseMirror');
    const text=root?.innerText||'';
    const q=(s)=>root.querySelectorAll(s).length;
    return {
      u:q('u'), strong:q('strong'), em:q('em'), strike:q('s'),
      marks:q('mark:not([data-comment-id])'), comments:q('mark[data-comment-id]'),
      colored:q('mark[data-highlight-color]'), spans:q('span[style*="color"]'),
      sized:q('span[style*="font-size"]'),
      sup:q('sup'), sub:q('sub'), callouts:q('[data-callout]'),
      tasks:q('ul[data-type="taskList"]'), tables:q('table'), iframes:q('iframe'),
      wikilinks:q('span[data-wikilink]'), katex:q('.katex'),
      literals: {
        eq: (text.match(/==/g)||[]).length,
        stars: (text.match(/\*\*/g)||[]).length,
        uTags: (text.match(/<u>/g)||[]).length,
        spanTags: (text.match(/<span/g)||[]).length,
        supTags: (text.match(/<sup>/g)||[]).length,
        subTags: (text.match(/<sub>/g)||[]).length,
        markTags: (text.match(/<mark/g)||[]).length,
        calloutFence: (text.match(/:::/g)||[]).length,
      },
      textSample: text.slice(0,400),
    };
  });
  await p.goto(BASE,{waitUntil:"networkidle"}); await p.waitForTimeout(1500);
  await p.getByText("Format matrix",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1200);
  const first=await inspect();
  const mdSaved=(await api("read_note",{id:note.id})).content;
  const savedLiteralEq=(mdSaved.match(/==/g)||[]).length;

  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1700);
  await p.getByText("Format matrix",{exact:false}).first().click();
  await p.waitForSelector(".ProseMirror"); await p.waitForTimeout(1200);
  const second=await inspect();
  await p.screenshot({path:".build/format-matrix.png",fullPage:true});

  await b.close();
  console.log("SAVED_MD", JSON.stringify(mdSaved));
  console.log(JSON.stringify({first,second,savedLiteralEq,errors},null,1));
  const failures=[];
  for (const [label,v] of [["initial",first],["refresh",second]]) {
    for (const k of ["u","strong","em","strike","sup","sub","callouts","tasks","tables","iframes","wikilinks","katex"]) if (!v[k]) failures.push(`${label}: missing ${k}`);
    if (!v.marks) failures.push(`${label}: missing highlight marks`);
    if (!v.comments) failures.push(`${label}: missing comment mark`);
    if (!v.colored) failures.push(`${label}: missing coloured highlight`);
    if (!v.spans) failures.push(`${label}: missing colour span`);
    if (v.sized < 2) failures.push(`${label}: missing font-size spans`);
    const literals=Object.entries(v.literals).filter(([,n])=>n>0);
    if (literals.length) failures.push(`${label}: literal markdown leaked: ${JSON.stringify(literals)}`);
  }
  if (errors.length) failures.push("errors: "+errors.slice(0,3).join(" | "));
  if (failures.length){console.error("FORMAT MATRIX FAILED:\n- "+failures.join("\n- "));process.exit(1);}
  console.log("FORMAT MATRIX OK");
})().catch(e=>{console.error("CRASH",e);process.exit(1)});
