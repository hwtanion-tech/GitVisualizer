import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createServer} from 'node:http'
import {resolve} from 'node:path'
import {readFile,lstat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
export function repository(folder){
 const cwd=resolve(folder),git=async(...args)=>(await promisify(execFile)('git',args,{cwd,windowsHide:true,timeout:60000,maxBuffer:8e6,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}})).stdout.trimEnd()
 let allowed=new Set()
 async function refresh(){
  await git('fetch','--no-tags','--no-recurse-submodules','origin','+refs/heads/*:refs/remotes/origin/*')
  const head=await git('rev-parse','HEAD'),branch=await git('branch','--show-current')||'分离 HEAD'
  const upstream=await git('rev-parse','--abbrev-ref','@{u}').catch(()=>'')
  const [ahead,behind]=upstream.startsWith('origin/')?(await git('rev-list','--left-right','--count',head+'...@{u}')).split(/\s+/).map(Number):[null,null]
  const format='--format=%H%x09%P%x09%D%x09%s'
  const log=await git('log','--decorate=short','--topo-order',format,'-n','300',head,'--branches','--remotes=origin')
  const lines=log.split('\n');if(!lines.some(l=>l.startsWith(head)))lines.unshift(await git('log','--decorate=short',format,'-1',head))
  const rows=lines.map(line=>{const [sha,parents,refs,...title]=line.split('\t');return {sha,parents:parents.split(' ').filter(Boolean),refs,title:title.join(' ')}})
  allowed=new Set(rows.map(x=>x.sha));return {rows,head,branch,upstream,ahead,behind,cwd,time:Date.now()}
 }
 async function start(sha,name){
  if(!allowed.has(sha)||typeof name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(name)||name.toUpperCase()==='HEAD')throw Error('Invalid selection')
  const dir=cwd+'-'+name
  if(await lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw e}))throw Error('Directory exists')
  await git('worktree','add','-b',name,dir,sha);return dir
 }
 return {refresh,start}
}
if(import.meta.main){
 const repo=repository(fileURLToPath(new URL('../',import.meta.url))),host='127.0.0.1:41376';let busy=false
 createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  if(req.headers.host!==host)return res.writeHead(403).end()
  if(req.method==='GET'&&req.url==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(await readFile(new URL('index.html',import.meta.url)))
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['x-gv']!=='1'||!['/refresh','/start'].includes(req.url))return res.writeHead(403).end()
  if(busy)return res.writeHead(409).end();busy=true
  try{let body='';for await(const part of req){body+=part;if(body.length>1024)throw Error()}
   const {sha,name}=JSON.parse(body);const result=req.url==='/refresh'?await repo.refresh():{dir:await repo.start(sha,name)}
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result))
  }catch{res.writeHead(400).end()}finally{busy=false}
 }).listen(41376,'127.0.0.1',()=>console.log('http://'+host+'/'))
}
