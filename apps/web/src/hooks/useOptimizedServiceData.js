import{useState,useCallback,useEffect,useRef}from'react';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';

const PAGE_SIZE=500;

const getPeriod=(month,year)=>{
 const y=Number(year),m=Number(month);
 if(!Number.isInteger(y)||!Number.isInteger(m)||m<0||m>11)throw new Error('Período inválido.');
 return{start:`${y}-${String(m+1).padStart(2,'0')}-01`,end:`${y}-${String(m+1).padStart(2,'0')}-${String(new Date(Date.UTC(y,m+1,0)).getUTCDate()).padStart(2,'0')}`};
};

const fetchAll=async factory=>{
 const rows=[];let from=0;
 while(true){
  const{data,error}=await factory().range(from,from+PAGE_SIZE-1);
  if(error)throw error;
  const page=data||[];
  rows.push(...page);
  if(page.length<PAGE_SIZE)break;
  from+=PAGE_SIZE;
 }
 return rows;
};

export const useOptimizedServiceData=({month,year})=>{
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const organizationId=activeOrganization?.id||null;
 const[data,setData]=useState([]);
 const[groupedData,setGroupedData]=useState([]);
 const[loading,setLoading]=useState(true);
 const[error,setError]=useState(null);
 const requestRef=useRef(0);

 const fetchForPeriod=useCallback(async(selectedMonth,selectedYear)=>{
  if(!user?.id)throw new Error('Sessão não encontrada.');
  if(organizationLoading)throw new Error('Organização ainda carregando.');
  if(!organizationId)throw new Error('Selecione uma organização.');
  const{start,end}=getPeriod(selectedMonth,selectedYear);
  const base=()=>getAccessibleDataQuery(user.id,isAdmin,'lm_lanc_servicos','id,user_id,organizacao_id,lancamento_id,data,valor,forma_pagamento,status_financeiro,servico_id,cliente_id,cliente,folhas_gastas,lm_servicos!inner(id,servico,usa_folha),lm_clientes(id,nome)',organizationId);
  const groups=()=>getAccessibleDataQuery(user.id,isAdmin,'lm_lancamentos_servicos','id,user_id,organizacao_id,cliente_id,cliente,data,valor_total,status_financeiro,created_at,updated_at',organizationId);
  const[services,grouped]=await Promise.all([
   fetchAll(()=>base().gte('data',start).lte('data',end).order('data',{ascending:false}).order('id',{ascending:false})),
   fetchAll(()=>groups().gte('data',start).lte('data',end).order('data',{ascending:false}).order('id',{ascending:false}))
  ]);
  return{services,grouped};
 },[user?.id,isAdmin,organizationId,organizationLoading]);

 const loadInitial=useCallback(async()=>{
  const requestId=++requestRef.current;
  if(!user?.id){
   setData([]);setGroupedData([]);setError('Sessão não encontrada.');setLoading(false);return;
  }
  if(organizationLoading){setLoading(true);return}
  if(!organizationId){
   setData([]);setGroupedData([]);setError('Selecione uma organização para continuar.');setLoading(false);return;
  }
  setLoading(true);setError(null);
  try{
   const result=await fetchForPeriod(month,year);
   if(requestId===requestRef.current){
    setData(result.services);
    setGroupedData(result.grouped);
   }
  }catch(err){
   if(requestId!==requestRef.current)return;
   console.error('[Serviços] Falha ao carregar:',err);
   setData([]);setGroupedData([]);
   setError(err.message||'Erro ao carregar serviços.');
  }finally{
   if(requestId===requestRef.current)setLoading(false);
  }
 },[user?.id,organizationLoading,organizationId,month,year,fetchForPeriod]);

 const refresh=useCallback(()=>loadInitial(),[loadInitial]);

 useEffect(()=>{
  loadInitial();
  return()=>{requestRef.current++};
 },[loadInitial]);

 return{
  data,
  groupedData,
  loading,
  error,
  refresh,
  fetchForPeriod,
  hasMore:false,
  isEmpty:!loading&&data.length===0&&groupedData.length===0
 };
};

