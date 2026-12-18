import {neon} from '@neondatabase/serverless'
import {readFileSync} from 'node:fs'
const url=process.env.DATABASE_URL_UNPOOLED
if(!url || new URL(url).hostname.includes('-pooler'))throw Error('Set a direct DATABASE_URL_UNPOOLED')
const sql=neon(url)
try {
  const ddl=readFileSync(new URL('./schema.sql',import.meta.url),'utf8')
  const statements=ddl.split(';').filter(s=>s.trim())
  await sql.transaction(statements.map(s=>sql.query(s)))
  const tables=await sql.query("SELECT table_name FROM information_schema.tables WHERE table_schema='portfolio_analytics' ORDER BY 1")
  console.log('Verified tables:',tables.map(t=>t.table_name).join(', '))
} catch(e){console.error('Migration failed',e.code || e.name);process.exitCode=1}
