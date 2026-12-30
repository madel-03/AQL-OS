import { randomUUID } from 'node:crypto';

const stages = ['queued','running','planning','searching','reading','writing','reviewing'];
const leaseMs = 120_000;
export function researchStore(db, instance = randomUUID()) {
  const owned = (userId, columns) => db.from('research_jobs').select(columns).eq('user_id', userId);
  return {
    instance,
    // Renew only the exact snapshot we read. A late heartbeat must never replace
    // a new stage, a completed report or a recovery decision.
    async renew(userId, id) {
      const {data, error} = await owned(userId,'metadata').eq('id',id).maybeSingle();
      if (error) throw error;
      const m = data?.metadata;
      if (m?.worker !== instance || !stages.includes(m.status)) return;
      const update = await db.from('research_jobs').update({metadata:{...m, lease_until:Date.now()+leaseMs}})
        .eq('user_id',userId).eq('id',id).eq('metadata->>worker',instance)
        .eq('metadata->>revision',m.revision).eq('metadata->>lease_until',m.lease_until);
      if (update.error) throw update.error;
    },
    async recover(dispatch, now = Date.now()) {
      // Legacy jobs have no lease. Allow an overlap window on first deployment.
      const before = new Date(now - 15*60_000).toISOString();
      const {data,error} = await db.from('research_jobs').select('id,user_id,metadata')
        .in('metadata->>status',stages)
        .or(`metadata->>lease_until.lt.${now},and(metadata->>lease_until.is.null,created_at.lt.${before})`)
        .order('created_at').limit(100);
      if (error) throw error;
      for (const {id,user_id,metadata:m} of data) {
        await dispatch(user_id, id, async () => {
          // Compare-and-swap: only the winner of this exact lease may run.
          const metadata = {...m, worker:instance, revision:randomUUID(), lease_until:Date.now()+leaseMs,
            resumed_from:m.status, resume_count:(m.resume_count ?? 0)+1, updated_at:new Date().toISOString()};
          let query = db.from('research_jobs').update({metadata}).eq('user_id',user_id).eq('id',id)
            .eq('metadata->>status',m.status);
          query = m.lease_until == null ? query.is('metadata->>lease_until',null)
            : query.eq('metadata->>lease_until',m.lease_until).eq('metadata->>worker',m.worker)
              .eq('metadata->>revision',m.revision);
          const result = await query.select('id').maybeSingle();
          if (result.error) throw result.error;
          if (!result.data) return null;
          const {worker,revision,lease_until,...job} = metadata;
          return {...job,userId:user_id,id};
        });
      }
    },
    async save({ userId, report, ...metadata }, advancing = false) {
      if (stages.includes(metadata.status)) {
        Object.assign(metadata,{worker:instance, revision:randomUUID(), lease_until:Date.now()+leaseMs});
      }
      // A worker waking after lease recovery cannot resurrect a failed job.
      if (advancing) {
        const {data,error} = await db.from('research_jobs').update({metadata,report:report ?? null})
          .eq('user_id',userId).eq('id',metadata.id).eq('metadata->>worker',instance)
          .in('metadata->>status', stages).select('id').single();
        if (error || !data) throw error ?? new Error('Research lease lost');
        return;
      }
      const {error} = await db.from('research_jobs').upsert({
        user_id:userId, id:metadata.id, created_at:metadata.created_at, metadata, report:report ?? null
      }, {onConflict:'user_id,id'});
      if (error) throw error;
    },
    async read(userId, id) {
      const {data, error} = await owned(userId,'metadata,report').eq('id',id).maybeSingle();
      if (error) throw error;
      return data && {...visible(data.metadata), userId, id, report:data.report};
    },
    async list(userId) {
      const {data, error} = await owned(userId,'metadata').order('created_at',{ascending:false}).limit(200);
      if (error) throw error;
      return data.map(({metadata}) => ({...visible(metadata), report_available:metadata.status === 'completed'}));
    }
  };
}

function visible({worker, revision, lease_until, checkpoint, ...metadata}) { return metadata; }
