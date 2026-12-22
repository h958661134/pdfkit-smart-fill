const $=id=>document.getElementById(id);
let data,token,mode='plain',num=2;
const seed=()=>[['纸张','2','12.30','24.60'],['墨水','1','37.00','37.00']];
function values(){return [...document.querySelectorAll('#grid .line')].map(r=>[...r.querySelectorAll('input')].map(i=>i.value))}
function dirty(){data=null;$('proof').textContent='等待生成新副本';$('save').disabled=true;$('notice').className='';$('notice').textContent='草稿已更改，请重新生成。左侧保留上一次成功预览。'}
function draw(v){
 $('grid').replaceChildren();
 for(let r=0;r<num;r++){
  const n=r===0?(mode==='merge'?3:mode==='split'?5:4):4;
  let div=document.createElement('div');div.className='line';div.style='margin-top:10px;gap:5px;flex-wrap:nowrap';
  for(let i=0;i<n;i++){const el=document.createElement('input');el.style='padding:7px 5px;flex:1;width:1px';el.value=v[r]?.[i]||'';el.placeholder=(r+1)+'-'+(i+1);el.maxLength=80;div.append(el)}
  $('grid').append(div)
 }dirty()
}
function layout(){
 const v=values(),next=$('mode').value,n=+$('rows').value;
 if(n<num&&v.slice(n).flat().some(x=>x.trim())){$('rows').value=num;return reject('待删除行仍有文字，请先清空对应内容。')}
 if(next!==mode){
  if(v[0].some(s=>s)&&!confirm('切换首行结构将只重置首行草稿。继续吗？')){$('mode').value=mode;return}
  v[0]=next==='merge'?['文具包','12.30','24.60']:next==='split'?['纸','张','2','12.30','24.60']:seed()[0];mode=next
 }
 num=n;draw(v)
}
function reject(s){$('notice').textContent=s;$('notice').className='error'}
async function build(over=false){
 dirty();$('loading').hidden=false;
 try{
  const q={lab:true,rows:num,mode,values:values(),size:+$('size').value,align:$('align').value,color:$('color').value};
  for(const k of ['bold','italic','underline','fit'])q[k]=$(k).checked;
  if(over)q.values.push(['额外记录']);
  if(!token){const html=await(await fetch('/')).text();token=html.match(/name="token" content="([^"]+)"/)[1]}
  const r=await fetch('/process',{method:'POST',headers:{'Content-Type':'application/json','X-Demo':token},body:JSON.stringify(q)});
  const a=await r.json();if(a.error)throw Error(a.error);
  data=a;$('pdf').src='data:image/png;base64,'+a.image;$('counts').textContent='逐行格数　'+a.actual.join(' / ');
  $('inspect').textContent='重开核实 '+a.placed.length+' 格文字，明细区外像素检查通过。';
  $('proof').textContent=JSON.stringify({cells:a.placed,glyphs:a.styles},null,2);
  $('notice').textContent='副本已验证 · '+a.actual.length+' 行 · '+(a.placed.length?'实际字号 '+[...new Set(a.placed.map(x=>x.pt))].join(' / ')+' pt':'空白网格');$('save').disabled=false
 }catch(e){reject(e.message+' 左侧保留上次成功结果。')}finally{$('loading').hidden=true}
}
$('panel').oninput=e=>{if(!['mode','rows'].includes(e.target.id))dirty()};
$('mode').onchange=layout;$('rows').onchange=layout;
$('build').onclick=()=>build();$('overflow').onclick=()=>build(true);
$('long').onclick=()=>{$('grid').querySelector('input').value='一次性办公用品及会议资料采购清单';dirty()};
$('empty').onclick=()=>draw([]);$('reset').onclick=()=>{mode=$('mode').value='plain';num=2;$('rows').value=2;draw(seed())};
$('save').onclick=()=>{if(!data)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}));a.download='表格编辑-'+mode+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
draw(seed());build()
