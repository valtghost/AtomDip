// Lectura y escritura de la fila del usuario en Supabase (tabla user_data, ver supabase/schema.sql).
import { checkedRow, MAX_BYTES, SCHEMA, toRow } from './document.js'

const TABLE = 'user_data'

// kind: 'network' | 'auth' | 'setup' | 'size' | 'outdated' | 'server'
export function classify({ error, status }) {
  const code = String(error?.code || '')
  if (/atomdip_schema_downgrade/.test(error?.message || '')) return 'outdated'
  if (status === 401 || /^PGRST30[0-3]$/.test(code)) return 'auth'
  if (['42P01', 'PGRST205', '42501', 'PGRST204', '42703'].includes(code)) return 'setup'
  if (code === '23514' || status === 413) return 'size'
  if (!status || status >= 500 || status === 408 || status === 429) return 'network'
  return 'server'
}
const check = (res) => {
  if (res.error) throw Object.assign(new Error('sync'), { kind: classify(res), code: res.error.code })
  return res.data
}

export function createRemote(client) {
  const table = () => client.from(TABLE)
  return {
    // null = la cuenta no tiene datos.
    head: async (uid) => check(await table().select('version,schema_version').eq('user_id', uid).maybeSingle()),
    fetch: async (uid) => check(await table().select('data,version,schema_version,updated_at').eq('user_id', uid).maybeSingle()),
    // Escribe solo si la nube sigue en la versión `prev` (null = sin fila). -> false si ya cambió.
    async write(uid, doc, version, prev) {
      const row = { data: toRow(doc), schema_version: SCHEMA, version }
      if (new TextEncoder().encode(JSON.stringify(row)).length > MAX_BYTES) throw Object.assign(new Error('sync'), { kind: 'size' })
      try { checkedRow(doc) } catch { throw Object.assign(new Error('sync'), { kind: 'local' }) }
      if (prev !== null) return check(await table().update(row).eq('user_id', uid).eq('version', prev).select('version')).length > 0
      const res = await table().insert({ user_id: uid, ...row }).select('version')
      if (res.error?.code === '23505') return false
      return check(res).length > 0
    },
    remove: async (uid) => { check(await table().delete().eq('user_id', uid)) },
  }
}
