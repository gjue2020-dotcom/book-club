const http=require('node:http'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path')
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required')
const {Pool}=require('pg')
const url=new URL(process.env.DATABASE_URL)
for(const name of ['sslmode','sslrootcert','sslcert','sslkey','ssl'])url.searchParams.delete(name)
const pool=new Pool({connectionString:url.toString(),ssl:{rejectUnauthorized:true},max:4,connectionTimeoutMillis:15000,idleTimeoutMillis:15000})
pool.on('error',()=>console.error('Database connection closed'))
async function initialize(){
 await pool.query('CREATE TABLE IF NOT EXISTS club(id INTEGER PRIMARY KEY,data TEXT NOT NULL)')
 await pool.query('INSERT INTO club(id,data) VALUES(1,$1) ON CONFLICT(id) DO NOTHING',[JSON.stringify({users:[],notes:[],open:[],sessions:[]})])
}
async function transaction(action,fn){
 const client=await pool.connect()
 try{
  await client.query('BEGIN')
  const result=await client.query('SELECT data FROM club WHERE id=1'+(action==='state'?'':' FOR UPDATE'))
  const state=JSON.parse(result.rows[0].data)
  const response=fn(state)
  if(action!=='state')await client.query('UPDATE club SET data=$1 WHERE id=1',[JSON.stringify(state)])
  await client.query('COMMIT')
  return response
 }catch(err){
  await client.query('ROLLBACK').catch(()=>{})
  throw err
 }finally{client.release()}
}
const token=()=>crypto.randomBytes(24).toString('hex'),hash=(p,s)=>crypto.scryptSync(p,s,64).toString('hex')
function week(){
 let t=new Date(Date.now()+32400000)
 t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7)
 return t.toISOString().slice(0,10)
}
function check(v,m='요청을 확인해 주세요.'){if(!v)throw Error(m)}
let tries=[]
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
 if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(path.join(__dirname,'index.html')))}
 if(req.url!='/api'){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type','application/json')
 try{
 check(req.method==='POST'&&req.headers['content-type']==='application/json'&&(!req.headers.origin||new URL(req.headers.origin).host===req.headers.host))
 let raw='';req.setEncoding('utf8');for await(let part of req){raw+=part;check(raw.length<30000)}
 const b=JSON.parse(raw),a=b.action
 const result=await transaction(a,d=>{
 const w=week(),now=Date.now()
 const val=(k,max=80,required=true)=>{let v=b[k];check(typeof v==='string'&&v.length<=max&&(!required||v.trim()),'입력값과 글자 수를 확인해 주세요.');return v.trim()}
 let sid=req.headers.cookie?.match(/(?:^|; )leaf=([a-f0-9]+)/)?.[1]
 d.sessions=d.sessions.filter(x=>x.until>now)
 let u=d.users.find(x=>x.id===d.sessions.find(s=>s.sid===sid)?.uid)
 const reply=o=>JSON.stringify(o)
 if(a==='logout'){d.sessions=d.sessions.filter(x=>x.sid!==sid);res.setHeader('Set-Cookie','leaf=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return reply({setup:!d.users.length})}
 if(['login','join','start'].includes(a)){
 tries=tries.filter(t=>now-t<60000);check(tries.length<60,'잠시 후 다시 시도해 주세요.');tries.push(now)
 let name=val('name',16),pw=val('pw',128);check(pw.length>=8,'비밀번호는 8자 이상 입력해 주세요.')
 u=d.users.find(x=>x.name===name)
 if(a==='login')check(u&&hash(pw,u.salt)===u.hash,'닉네임이나 비밀번호를 확인해 주세요.')
 else{
 check(a==='start'?!d.users.length:d.code&&d.code===b.code?.trim().toUpperCase(),'초대 코드 또는 모임 생성 여부를 확인해 주세요.')
 check(!u,'이미 사용 중인 닉네임이에요.')
 if(!d.users.length){check(process.env.SETUP_KEY && b.setupKey===process.env.SETUP_KEY,'모임장 등록 키를 확인하세요.');d.title=val('title',24);d.code=token().slice(0,12).toUpperCase()}
 let salt=token();u={id:d.users.length+1,name,salt,hash:hash(pw,salt)};d.users.push(u)
 }
 sid=token();d.sessions.push({sid,uid:u.id,until:now+604800000})
 res.setHeader('Set-Cookie','leaf='+sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800'+(req.headers['x-forwarded-proto']==='https'?'; Secure':''))
 } 
 if(!u)return reply({setup:!d.users.length})
 let admin=u.id===1
 const visible=n=>n.mode!=='private'&&d.open.includes(n.week)
 if(a==='open'){check(admin&&b.week===w);if(!d.open.includes(w))d.open.push(w)}
 if(a==='save'){
 check(b.week===w&&['early','day','private'].includes(b.mode),'이번 주 화면을 다시 열어 주세요.')
 check(b.mode==='private'||b.opened===d.open.includes(w),'책장이 열렸어요. 공개하려면 새로고침 후 다시 작성해 주세요.')
 let n=d.notes.find(x=>x.uid===u.id&&x.week===w)
 let fields={q:val('q',500),book:val('book',150,false),hint:val('hint',3000,false),mode:b.mode}
 check(fields.mode==='private'||fields.mode==='early'||fields.book&&fields.hint,'당일 공개하려면 책과 실마리를 모두 적어 주세요.')
 check(!d.open.includes(w)||fields.mode==='private'||fields.book&&fields.hint,'공개할 책과 실마리를 모두 적어 주세요.')
 if(!n){n={uid:u.id,id:token(),week:w,stickers:{}};d.notes.push(n)}
 Object.assign(n,fields)
 }
 if(a==='hide'){let n=d.notes.find(x=>x.id===b.id&&x.uid===u.id);check(n);n.mode='private'}
 if(a==='react'){
 let n=d.notes.find(x=>x.id===b.id);check(n&&visible(n)&&n.uid!==u.id&&[0,1,2,3].includes(b.i))
 if(n.stickers[u.id]===b.i)delete n.stickers[u.id];else n.stickers[u.id]=b.i
 }

 const notes=d.notes.flatMap(n=>{
 let full=visible(n),mine=n.uid===u.id,early=n.mode==='early'
 if(!mine&&!full&&!early)return []
 let info={id:n.id,week:n.week,uid:n.uid,name:d.users[n.uid-1].name,q:n.q,full,mine}
 if(mine)info.mode=n.mode
 if(full||mine)Object.assign(info,{book:n.book,hint:n.hint})
 if(full)Object.assign(info,{counts:[0,1,2,3].map(i=>Object.values(n.stickers).filter(x=>x===i).length),pick:n.stickers[u.id]})
 return [info]
 })
 return reply({name:u.name,title:d.title,code:admin?d.code:null,week:w,open:d.open,notes,count:d.users.length})
 })
 res.end(result)
 }catch(e){res.removeHeader('Set-Cookie');res.statusCode=400;res.end(JSON.stringify({error:/[가-힣]/.test(e.message)?e.message:'요청을 처리하지 못했어요.'}))}
})
initialize().then(()=>server.listen(Number(process.env.PORT||4387),process.env.BOOK_HOST||'127.0.0.1')).catch(()=>{console.error('Database setup failed. Check DATABASE_URL.');process.exit(1)})
