import{getAllPendingData,clearOfflineData}from'./offlineStorage';
import{supabase}from'./customSupabaseClient';

export const syncDataType=async(type,data,userId)=>{
 if(!userId)throw new Error('Usuário não autenticado.');
 let table='';
 const payload={...data,user_id:userId};

 switch(type){
  case'lm_servicos':
   table='lm_lanc_servicos';
   if(!payload.organizacao_id)throw new Error('Lançamento offline sem organização. Registro mantido na fila.');
   break;
  case'lm_despesas':
   table='lm_lanc_despesas';
   if(!payload.organizacao_id)throw new Error('Lançamento offline sem organização. Registro mantido na fila.');
   break;
  case'pessoal_receitas':
   table='receitas';
   break;
  case'pessoal_despesas':
   table='despesas';
   break;
  default:
   throw new Error(`Tipo desconhecido: ${type}`);
 }

 const{error}=await supabase.from(table).insert([payload]);
 if(error)throw error;
};

export const handleSyncError=error=>{
 console.error('Sync error:',error);
};

export const syncPendingData=async userId=>{
 if(!userId)return{success:false,count:0};
 try{
  const pendingData=await getAllPendingData();
  if(!pendingData.length)return{success:true,count:0};

  let syncedCount=0,failedCount=0;

  for(const item of pendingData){
   try{
    await syncDataType(item.type,item.data,userId);
    await clearOfflineData(item.id);
    syncedCount++;
   }catch(error){
    failedCount++;
    handleSyncError(error);
   }
  }

  return{success:failedCount===0,count:syncedCount,failed:failedCount};
 }catch(error){
  handleSyncError(error);
  return{success:false,count:0};
 }
};
