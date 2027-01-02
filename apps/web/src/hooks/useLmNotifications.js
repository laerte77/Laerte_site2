import {useCallback,useEffect,useState,useRef} from 'react';
import {supabase} from '@/lib/customSupabaseClient';
import {useAuth} from '@/contexts/SupabaseAuthContext';
import {getAccessibleDataQuery} from '@/lib/dataAccessUtils';
import {useEstoqueCalculation} from '@/hooks/useEstoqueCalculation';

const dateOnly=value=>{if(!value)return null;const[y,m,d]=String(value).slice(0,10).split('-').map(Number);return new Date(y,m-1,d)};
const dateKey=value=>String(value||'').slice(0,10);
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const todaySP=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=type=>parts.find(p=>p.type===type)?.value;return new Date(Number(get('year')),Number(get('month'))-1,Number(get('day')))};
const daysBetween=(date,today)=>{const parsed=dateOnly(date);return parsed?Math.round((parsed-today)/86400000):null};

export function useLmNotifications(){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const organizationId=activeOrganization?.id||null;
 const{stockData,loading:stockLoading}=useEstoqueCalculation();
 const[notifications,setNotifications]=useState([]);
 const[loading,setLoading]=useState(false);
 const requestRef=useRef(0);

 const refresh=useCallback(async()=>{
  const requestId=++requestRef.current;
  if(organizationLoading)return;
  if(!user?.id||!organizationId){setNotifications([]);setLoading(false);return}
  setLoading(true);
  try{
   const[accountsRes,launchesRes,manualDebtsRes,serviceDebtsRes,receiptsRes,ordersRes]=await Promise.all([
    getAccessibleDataQuery(user.id,isAdmin,'lm_despesas_previstas','*',organizationId),
    getAccessibleDataQuery(user.id,isAdmin,'lm_lanc_despesas','data,valor,lm_despesas(despesa)',organizationId),
    getAccessibleDataQuery(user.id,isAdmin,'lm_clientes_debito','id,cliente,servico,data,valor',organizationId),
    getAccessibleDataQuery(user.id,isAdmin,'lm_lanc_servicos','id,data,cliente,cliente_id,valor,status_financeiro,lm_clientes(nome),lm_servicos(servico)',organizationId).in('status_financeiro',['DEVENDO','PARCIAL']),
    getAccessibleDataQuery(user.id,isAdmin,'lm_recebimentos','id,debito_id,lanc_servico_id,valor,data',organizationId),
    getAccessibleDataQuery(user.id,isAdmin,'lm_pedidos','id,status,data_entrega,sem_data_prevista,lm_clientes(nome)',organizationId)
   ]);
   for(const result of[accountsRes,launchesRes,manualDebtsRes,serviceDebtsRes,receiptsRes,ordersRes])if(result.error)throw result.error;
   if(requestId!==requestRef.current)return;
   const accounts=accountsRes.data||[],launches=launchesRes.data||[],manualDebts=manualDebtsRes.data||[],serviceDebts=serviceDebtsRes.data||[],receipts=receiptsRes.data||[],orders=ordersRes.data||[];
   const today=todaySP(),alerts=[];

   accounts.forEach(account=>{
    const installment=account.forma_pagamento==='CARTÃO DE CRÉDITO'&&Number(account.parcelas)>1;
    const items=[];
    if(installment){
     const statuses=account.status&&typeof account.status==='object'?account.status:{};
     for(let i=0;i<Number(account.parcelas);i++){
      const due=dateOnly(account.data_vencimento);if(!due)continue;
      due.setMonth(due.getMonth()+i);
      const y=due.getFullYear(),m=String(due.getMonth()+1).padStart(2,'0'),d=String(due.getDate()).padStart(2,'0');
      items.push({id:`${account.id}-${i+1}`,description:`${account.descricao} (${i+1}/${account.parcelas})`,dueDate:`${y}-${m}-${d}`,value:Number(account.valor||0)/Number(account.parcelas),status:statuses[i+1]||'PENDENTE',checkReal:false});
     }
    }else items.push({id:String(account.id),description:account.descricao||'Conta prevista',dueDate:account.data_vencimento,value:Number(account.valor||0),status:account.status,checkReal:true});

    items.forEach(item=>{
     if(normalize(item.status)==='PAGO')return;
     if(item.checkReal){
      const description=normalize(account.descricao);
      const real=launches.filter(launch=>normalize(launch.lm_despesas?.despesa)===description&&dateKey(launch.data).slice(0,7)===item.dueDate?.slice(0,7)).reduce((sum,launch)=>sum+(Number(launch.valor)||0),0);
      if(item.value>0&&real>=item.value)return;
     }
     const days=daysBetween(item.dueDate,today);if(days===null)return;
     let title='',message='';
     if(days<0){title='Conta atrasada';message=`Vencida há ${Math.abs(days)} dia(s).`}
     else if(days===0){title='Conta vence hoje';message='O vencimento desta conta é hoje.'}
     else if([1,3,7].includes(days)){title='Conta próxima do vencimento';message=`Vence em ${days} dia(s).`}
     if(title)alerts.push({id:`conta-${item.id}`,type:'conta',title,description:item.description,message,value:item.value,dueDate:item.dueDate,priority:days<=0?'alta':'media',route:'/lm-impressoes/dashboard/relatorios/despesas-previstas'});
    });
   });

   const allDebts=[
    ...manualDebts.map(item=>({...item,origin:'manual',clientName:item.cliente,serviceName:item.servico,originId:item.id})),
    ...serviceDebts.map(item=>({...item,origin:'service',clientName:item.lm_clientes?.nome||item.cliente||'Cliente',serviceName:item.lm_servicos?.servico||'Serviço',originId:item.id}))
   ];
   allDebts.forEach(debt=>{
    const received=receipts.filter(receipt=>debt.origin==='service'?receipt.lanc_servico_id===debt.originId:receipt.debito_id===debt.originId).reduce((sum,receipt)=>sum+Number(receipt.valor||0),0);
    const balance=Math.max(0,Number(debt.valor||0)-received);
    if(balance<=0.009)return;
    const days=daysBetween(debt.data,today);
    alerts.push({id:`debito-${debt.origin}-${debt.originId}`,type:'debito',title:received>0?'Cliente com pagamento parcial':'Cliente com débito',description:debt.clientName,message:`${debt.serviceName} • Saldo pendente${days!==null&&days>0?` • ${days} dia(s)`:''}`,value:balance,priority:'media',route:'/lm-impressoes/dashboard/lancamentos/clientes-debito'});
   });

   orders.forEach(order=>{
    const status=normalize(order.status);
    if(status==='ENTREGUE'||order.sem_data_prevista)return;
    const days=daysBetween(order.data_entrega,today);if(days===null)return;
    let title='',message='';
    if(status==='ATRASADO'||days<0){title='Pedido atrasado';message=days<0?`Entrega vencida há ${Math.abs(days)} dia(s).`:'Pedido marcado como atrasado.'}
    else if(days===0){title='Pedido com entrega hoje';message='A entrega está prevista para hoje.'}
    else if(days<=3){title='Pedido próximo da entrega';message=`Entrega prevista em ${days} dia(s).`}
    if(title)alerts.push({id:`pedido-${order.id}`,type:'pedido',title,description:order.lm_clientes?.nome||`Pedido ${String(order.id).slice(0,8)}`,message,priority:days<=0?'alta':'media',route:'/lm-impressoes/dashboard/pedidos/consulta'});
   });

   Object.values(stockData||{}).forEach(item=>{
    const minimum=Number(item.estoque_minimo),current=Number(item.estoqueAtual);
    if(item.estoque_minimo===null||item.estoque_minimo===undefined||!Number.isFinite(minimum)||!Number.isFinite(current)||current>minimum)return;
    const zero=current<=0;
    alerts.push({id:`estoque-${item.insumo_id||item.nomeInsumo}`,type:'estoque',title:zero?'Estoque zerado':'Estoque abaixo do mínimo',description:item.nomeInsumo,message:`Atual: ${current} ${item.unidade||''} • Mínimo: ${minimum}`,value:current,priority:zero?'alta':'media',route:'/lm-impressoes/dashboard/estoques/controle'});
   });

   const priorityOrder={alta:0,media:1,baixa:2};
   alerts.sort((a,b)=>(priorityOrder[a.priority]??2)-(priorityOrder[b.priority]??2));
   if(requestId===requestRef.current)setNotifications(alerts);
  }catch(error){
   if(requestId===requestRef.current)console.error('Erro ao carregar notificações LM:',error);
  }finally{if(requestId===requestRef.current)setLoading(false)}
 },[user?.id,isAdmin,organizationId,organizationLoading,stockData]);

 useEffect(()=>{
  if(organizationLoading)return;
  if(!user?.id||!organizationId){requestRef.current++;setNotifications([]);setLoading(false);return}
  if(!stockLoading)refresh();
 },[user?.id,organizationId,organizationLoading,stockLoading,refresh]);

 useEffect(()=>{
  if(organizationLoading||!user?.id||!organizationId)return;
  const channel=supabase.channel(`lm-notifications-${organizationId}`);
  ['lm_despesas_previstas','lm_lanc_despesas','lm_clientes_debito','lm_lanc_servicos','lm_recebimentos','lm_pedidos'].forEach(table=>{
   channel.on('postgres_changes',{event:'*',schema:'public',table,filter:`organizacao_id=eq.${organizationId}`},refresh);
  });
  channel.subscribe();
  return()=>{requestRef.current++;supabase.removeChannel(channel)};
 },[user?.id,organizationId,organizationLoading,refresh]);

 return{notifications,loading:loading||stockLoading||organizationLoading,count:notifications.length,refresh};
}
