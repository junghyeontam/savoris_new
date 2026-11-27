const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('../savoris_fe/node_modules/playwright');
const people=require('./revised.json');
const escape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const p=people[0];
const rows=p.rows.slice(0,25);
const head=['Requirement Level 1<br>Chức năng','Requirement Level 2<br>Chức năng con','Requirement Level 3<br>Trường hợp','Requirement Level 4<br>Mã testcase','Requirement Level 5<br>Nội dung kiểm thử','Requirement Level 6<br>Loại','Requirement Level 7<br>Kết quả mong đợi'];
const spans=new Map(),skip=new Set();
for(let col=0;col<3;col++){
 let begin=0;
 for(let i=1;i<=rows.length;i++){
  const same=i<rows.length&&rows[i].cells.slice(0,col+1).join('|')===rows[begin].cells.slice(0,col+1).join('|');
  if(!same){spans.set(`${begin}:${col}`,i-begin);for(let k=begin+1;k<i;k++)skip.add(`${k}:${col}`);begin=i;}
 }
}
const html=`<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#f5f7f9;font:13px Arial;color:#1b252a}header{padding:18px 24px;background:#18364c;color:white;font-size:18px}header small{float:right;font-size:13px;margin-top:3px}main{padding:20px}table{border-collapse:collapse;table-layout:fixed;width:100%;background:white}th,td{border:1px solid #adb8c0;padding:7px 6px;line-height:1.4}th{background:#00b0d7;font-weight:700;text-align:center;height:56px}td{vertical-align:top}td.c0{background:#f4cccc;font-weight:bold}td.c1{background:#cfe2f3;font-weight:bold}tr.y td:not(.c0):not(.c1){background:#ffe08a}tr.n td:not(.c0):not(.c1){background:#e7e6e6}td.c3,td.c5{text-align:center}footer{display:flex;background:#e4edf2;padding:12px 20px;gap:24px}.active{background:white;border-bottom:3px solid #00a6c8;padding:5px 20px}</style><header>SAVORIS — 650 TESTCASE<small>tam: 130 • đạt: 130 • duong: 130 • tuấn: 130 • cuong: 130</small></header><main><table><colgroup>${[12,12,8,7,27,6,28].map(w=>`<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr class="${r.outcome==='Success'?'y':'n'}">${r.cells.map((v,c)=>skip.has(`${i}:${c}`)?'':`<td class="c${c}" rowspan="${spans.get(`${i}:${c}`)||1}">${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></main><footer><span>Phân công</span><span class="active">tam</span><span>đạt</span><span>duong</span><span>tuấn</span><span>cuong</span></footer>`;
fs.writeFileSync(path.join(__dirname,'preview.html'),html);
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const page=await browser.newPage({viewport:{width:1700,height:1100},deviceScaleFactor:1});await page.setContent(html);await page.screenshot({path:path.join(__dirname,'preview.png'),fullPage:true});console.log('Preview: report-work/preview.png');}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
