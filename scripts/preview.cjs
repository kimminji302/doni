// Generate a standalone synthetic demo outside the web root.
const fs = require('node:fs')
const read = name => fs.readFileSync(name,'utf8')
// Pass a directory containing the two @fontsource packages. No runtime requests.
const path = require('node:path')
const fontRoot = process.argv[3] || path.join(__dirname,'../node_modules/@fontsource')
function embed(family, files) {
  const base = path.join(fontRoot, family)
  const license = read(path.join(base,'LICENSE'))
  return '/*' + license + '*/\n' + files.map(file =>
    read(path.join(base,file+'.css')).replace(/url\((\.\/files\/[\w.-]+\.woff2)\)/g, (_,src) =>
      'url(data:font/woff2;base64,' + fs.readFileSync(path.join(base,src)).toString('base64') + ')')
  ).join('\n')
}
const fonts = embed('gowun-batang',['400','700']) +
  embed('montserrat',['latin-300','latin-400','latin-500','latin-600'])
function demo() {
  const db = new Map()
  const storage = {
    getItem: k => db.get(k) ?? null,
    setItem: (k,v) => db.set(k,String(v)),
    removeItem: k => db.delete(k),
    clear: () => db.clear()
  }
  Object.defineProperty(window,'localStorage',{value:storage})
  Object.defineProperty(window,'sessionStorage',{value:storage})
  storage.setItem('doni_logged','1')
  if (location.hash === '#empty') return
  const now = new Date()
  const year = now.getFullYear(), month = now.getMonth()+1
  const fullDate = [year,month,now.getDate()].map(v=>String(v).padStart(2,'0')).join('-')
  const day = Date.UTC(year,month-1,now.getDate())/86400000
  storage.setItem('doni_exp_v3',JSON.stringify([
    ['산책길 커피',4500,'joy','food'],['드로잉 수업',28000,'growth','study'],['꽃 한 송이',3500,'joy','hobby']
  ].map(([item,cost,tag,category],i)=>({item,cost,tag,category,year,month,fullDate,id:String(i+1),time:'10:00',customHash:''}))))
  storage.setItem('doni_plan_v3',JSON.stringify([
    {id:'4',createdAt:+now-14*86400000,item:'운동화',cost:89000,tag:'exercise',status:'skipped'},
    {id:'5',createdAt:+now-20*86400000,item:'수채화 물감',cost:20000,tag:'hobby',status:'bought',satisfaction:'good'},
    {id:'6',createdAt:+now,item:'운동화',cost:79000,tag:'exercise',status:'thinking',reason:'출근길에 오래 걸어서',doniReply:'지난번과 달라진 점이 있어?'}
  ]))
  storage.setItem('doni_recall_v1',JSON.stringify({'4':{day:day-7,status:'skipped'},'5':{day:day-17,status:'bought',answer:'good'}}))
}
let html = read('index.html')
  .replace(/<link [^>]*>/g,'')
  .replace(/@import[^}]*?display=swap";/g,'')
  .replace(/<script src="https:[^>]*><\/script>/g,'')
  .replace(/ +initSupabase\(\); \/\/ 익명.*/,'')
  .replace(/<script>\s*if \('serviceWorker' in navigator\)[\s\S]*?<\/script>/,'')
  .replace('<meta charset="UTF-8">',()=>`<meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
    <script>(${demo})()</script>`)
  .replace(/<script src="\/?(graduation|decision-recall).js"><\/script>/g,(_,name)=>'<script>'+read(name+'.js')+'</script>')
  .replace(/(["'])\/?doni\.gif\1/g,()=>'"data:image/gif;base64,'+fs.readFileSync('doni.gif').toString('base64')+'"')
  .replace('</head>',()=>'<style>'+fonts+read('decision-recall.css')+'</style></head>')
  .replace('</body>',`<nav aria-label="테스트 모드" style="position:fixed;top:3px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:11px;color:#73695d;z-index:50">테스트 · 새로 열면 초기화　
    <a style="color:inherit" href="#demo" onclick="location.hash='demo';location.reload();return false">예시</a>　
    <a style="color:inherit" href="#empty" onclick="location.hash='empty';location.reload();return false">빈 화면</a></nav></body>`)
fs.writeFileSync(process.argv[2],html)
