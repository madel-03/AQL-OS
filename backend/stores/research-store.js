export function researchStore(db) {
  const owned = (userId, columns) => db.from('research_jobs').select(columns).eq('user_id', userId);
  return {
    async save({ userId, report, ...metadata }) {
      const {error} = await db.from('research_jobs').upsert({
        user_id:userId, id:metadata.id, created_at:metadata.created_at, metadata, report:report ?? null
      }, {onConflict:'user_id,id'});
      if (error) throw error;
    },
    async read(userId, id) {
      const {data, error} = await owned(userId,'metadata,report').eq('id',id).maybeSingle();
      if (error) throw error;
      return data && {...data.metadata, userId, id, report:data.report};
    },
    async list(userId) {
      const {data, error} = await owned(userId,'metadata').order('created_at',{ascending:false}).limit(200);
      if (error) throw error;
      return data.map(({metadata}) => ({...metadata, report_available:metadata.status === 'completed'}));
    }
  };
}
