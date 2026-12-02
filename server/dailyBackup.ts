import path from 'node:path'
import { homedir } from 'node:os'
import { randomBytes, createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, readdir, unlink, stat } from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { activity, insertActivity } from './activity'
import { exportBackup, openBackup, backupSummary } from './backup'
import { getMeta, setMeta, type Db } from './db'

export class BackupGate { busy=false; acquire(){if(this.busy)return false;this.busy=true;return true} release(){this.busy=false} }
const DAY=86400000
type Status={at:string;result:'success'|'failed';detail:string;file?:string;lastSuccess?:string}
const checksum=async(file:string)=>{const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex')}
const run=(exe:string,args:string[],env:NodeJS.ProcessEnv)=>new Promise<void>((resolve,reject)=>{
  const child=spawn(exe,args,{env,windowsHide:true,stdio:['ignore','ignore','ignore']});const timeout=setTimeout(()=>child.kill(),30*60*1000)
  child.once('error',e=>{clearTimeout(timeout);reject(new Error(`PostgreSQL backup tool: ${(e as NodeJS.ErrnoException).code??e.name}`))});child.once('exit',code=>{clearTimeout(timeout);code===0?resolve():reject(new Error('PostgreSQL backup tool failed (exit '+code+').'))})
})
export class DailyBackup {
  readonly dir:string;readonly retention:number;readonly enabled:boolean
  private timer?:ReturnType<typeof setInterval>;private current?:Promise<unknown>;private lastAttempt=0
  private db:Db;private env:NodeJS.ProcessEnv;private gate:BackupGate;private log:(s:string)=>void
  constructor(db:Db,env:NodeJS.ProcessEnv,gate:BackupGate,log:(s:string)=>void,enabled=true){
    this.db=db;this.env=env;this.gate=gate;this.log=log
    this.enabled=enabled&&env.AVAND_BACKUP_SCHEDULE!=='off';const database=new URL(env.DATABASE_URL!).pathname.slice(1).replace(/[^a-zA-Z0-9_-]/g,'_')
    this.dir=path.resolve(env.AVAND_BACKUP_DIR||path.join(homedir(),'Avand-Backups',database));const n=Number(env.AVAND_BACKUP_RETENTION_DAYS??30);this.retention=Number.isFinite(n)?Math.min(365,Math.max(1,Math.floor(n))):30
  }
  async status(){return {enabled:this.enabled,retentionDays:this.retention,...(await getMeta<Status>(this.db,'dailyBackupStatus'))}}
  start(){if(!this.enabled)return;const tick=()=>{if(!this.current)this.current=this.tick().catch(()=>this.log('Daily backup scheduler failed; will retry.')).finally(()=>{this.current=undefined})};tick();this.timer=setInterval(tick,60000);this.timer.unref()}
  async stop(){clearInterval(this.timer);await this.current}
  async tick(now=Date.now()){
    const last=await getMeta<Status>(this.db,'dailyBackupStatus');if(last?.lastSuccess&&now-Date.parse(last.lastSuccess)<DAY-60000||now-this.lastAttempt<300000)return
    if(!this.gate.acquire())return;this.lastAttempt=now;const c=await this.db.connect().catch(e=>{this.gate.release();throw e});let locked=false
    try {locked=!!(await c.query('SELECT pg_try_advisory_lock(20261202,1) AS acquired')).rows[0].acquired;if(!locked)return
      const current=await getMeta<Status>(c,'dailyBackupStatus');if(current?.lastSuccess&&now-Date.parse(current.lastSuccess)<DAY-60000)return
      const stamp=new Date(now).toISOString().replace(/[:.]/g,'-');const prefix='Avand-Daily-'+stamp;await mkdir(this.dir,{recursive:true,mode:0o700})
      const keyFile=path.join(this.dir,'.backup-key');let phrase=this.env.AVAND_BACKUP_PASSPHRASE
      if(!phrase){try{phrase=(await readFile(keyFile,'utf8')).trim()}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;phrase=randomBytes(32).toString('base64url');try{await writeFile(keyFile,phrase,{flag:'wx',mode:0o600})}catch(err){if((err as NodeJS.ErrnoException).code!=='EEXIST')throw err;phrase=(await readFile(keyFile,'utf8')).trim()}}}
      const major=Math.floor(Number((await c.query('SHOW server_version_num')).rows[0].server_version_num)/10000)
      const detected=process.platform==='win32'?path.join(process.env.ProgramFiles||'C:/Program Files','PostgreSQL',String(major),'bin','pg_dump.exe'):`/usr/lib/postgresql/${major}/bin/pg_dump`
      const pgDump=this.env.AVAND_PG_DUMP==='off'?undefined:this.env.AVAND_PG_DUMP||(existsSync(detected)?detected:undefined)
      const archiveFile=path.join(this.dir,prefix+'.avandbackup');const temp=archiveFile+'.partial';let summary:ReturnType<typeof backupSummary>|undefined;let portableError=false
      try{const archive=await exportBackup(this.db,phrase);await writeFile(temp,archive,{flag:'wx',mode:0o600});const saved=await readFile(temp);summary=backupSummary(await openBackup(saved,phrase),saved);await rename(temp,archiveFile)}catch(e){await unlink(temp).catch(()=>{});portableError=true;if(!pgDump)throw e}
      // Optional full native PostgreSQL archive for large installations, including metadata and all tables.
      let nativeOk=false,nativeError=false
      if(pgDump){const dump=path.join(this.dir,prefix+'.dump'),partial=dump+'.partial';const u=new URL(this.env.DATABASE_URL!);const pgEnv={...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:decodeURIComponent(u.pathname.slice(1)),...(u.searchParams.get('sslmode')?{PGSSLMODE:u.searchParams.get('sslmode')!}:{})};try{await run(pgDump,['--format=custom','--no-password','--file',partial],pgEnv);await run(this.env.AVAND_PG_RESTORE||path.join(path.dirname(pgDump),'pg_restore'+(process.platform==='win32'?'.exe':'')),['--file',process.platform==='win32'?'NUL':'/dev/null',partial],pgEnv);const digest=await checksum(partial);await writeFile(dump+'.sha256.partial',digest+'\n',{flag:'wx',mode:0o600});await rename(partial,dump);await rename(dump+'.sha256.partial',dump+'.sha256');nativeOk=true}catch(e){nativeError=true;if(!summary)throw e}finally{await unlink(partial).catch(()=>{});await unlink(dump+'.sha256.partial').catch(()=>{})}}
      const status:Status={at:new Date(now).toISOString(),lastSuccess:new Date(now).toISOString(),result:nativeError?'failed':'success',detail:nativeError?'Verified portable backup; native PostgreSQL backup failed.':portableError?'Verified native PostgreSQL backup; portable archive unavailable.':nativeOk?'Verified portable and native backup':'Verified portable backup; native PostgreSQL tool not configured.',file:prefix}
      await setMeta(c,'dailyBackupStatus',status);await insertActivity(c,[activity('dailyBackup','backup',null,status.result,{file:prefix,portable:!!summary,native:nativeOk,records:summary?.records,files:summary?.files,reason:status.detail})]);this.log(status.detail+': '+prefix)
      // Only remove completed files created by this scheduler, after a newly verified snapshot.
      try{for(const name of await readdir(this.dir)){if(!/^Avand-Daily-\d{4}-\d{2}-\d{2}T[\d-]+Z\.(avandbackup|dump|dump\.sha256)(\.partial)?$/.test(name))continue;const file=path.join(this.dir,name);const info=await stat(file);if(info.isFile()&&now-info.mtimeMs>(name.endsWith('.partial')?DAY:this.retention*DAY))await unlink(file)}}catch{await insertActivity(c,[activity('backupRetention','backup',null,'failed',{reason:'retention_cleanup_failed'})]);this.log('Backup retention cleanup failed; verified backup retained.')}
    }catch(error){const detail=error instanceof Error?error.name+': '+(/^PostgreSQL backup tool/.test(error.message)?error.message:'Backup read, write or verification failed'):'Backup failed';await setMeta(c,'dailyBackupStatus',{at:new Date(now).toISOString(),lastSuccess:last?.lastSuccess,result:'failed',detail});await insertActivity(c,[activity('dailyBackup','backup',null,'failed',{reason:detail})]);this.log(detail)}
    finally{if(locked)await c.query('SELECT pg_advisory_unlock(20261202,1)').catch(()=>{});c.release();this.gate.release()}
  }
}
